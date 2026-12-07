import test, { before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
const { db } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { sqlCatalogue } = await import("../src/repositories/catalogue/sql.js");
const { filterPlaces } = await import("../src/repositories/catalogue/rules.js");
const { cityDocToRow, cityRowToDoc, placeDocToRow, placeRowToDoc } = await import(
  "../src/repositories/catalogue/mapping.js"
);
const { placeView } = await import("../src/places.js");
const { vungtauCatalog } = await import("../src/vungtau-catalog.js");
const { validateFirebaseSettings } = await import("../src/firebase/admin.js");

let cities: any[] = [];
let places: any[] = [];
before(async () => {
  await db.migrate();
  await seed();
  cities = (await db.query("SELECT * FROM cities ORDER BY id")).rows;
  places = (await db.query("SELECT * FROM places ORDER BY id")).rows;
});

test("every city and place survives the Firestore document round-trip unchanged", () => {
  for (const c of cities) assert.deepEqual(cityDocToRow(c.id, cityRowToDoc(c)), c);
  for (const p of places) {
    const back = placeDocToRow(p.id, placeRowToDoc(p));
    assert.deepEqual(back, p, p.id);
    assert.deepEqual(placeView(back), placeView(p), p.id);
  }
});

test("Firestore documents keep provenance and visibility (95+40 rows, 80 visible Đà Lạt)", () => {
  const docs = places.map((p) => ({ id: p.id, ...placeRowToDoc(p) }));
  const count = (city: string, visible?: boolean) =>
    docs.filter((d) => d.cityId === city && (visible === undefined || d.catalogVisible === visible)).length;
  assert.equal(count("dalat"), 95);
  assert.equal(count("dalat", true), 80);
  assert.equal(count("vungtau"), 40);
  assert.equal(count("vungtau", true), 40);
  const lake = docs.find((d) => d.id === "dalat-01")!;
  assert.equal(lake.geographyVerified, true);
  assert.equal(lake.sourceId, "relation/2390139");
  assert.equal(lake.visitorInfo.entranceFeeVnd, null);
  const verifiedVungtau = new Set(vungtauCatalog.map((p) => p.id));
  assert.equal(verifiedVungtau.size, 23);
  for (const d of docs.filter((d) => d.cityId === "vungtau")) {
    assert.equal(d.geographyVerified, verifiedVungtau.has(d.id), d.id);
    if (verifiedVungtau.has(d.id)) {
      assert.ok(d.sourceId && d.sourceUrl, d.id);
      assert.equal(d.visitorInfo.entranceFeeVnd, null);
    }
  }
  for (const d of docs) for (const [k, v] of Object.entries(d)) assert.notEqual(v, undefined, `${d.id}.${k}`);
});

const filters = [
  {},
  { cityId: "dalat" },
  { cityId: "vungtau" },
  { cityId: "dalat", q: "hồ" },
  { cityId: "dalat", q: "HỒ XUÂN" },
  { q: "Đà Lạt" },
  { q: "vũng tàu" },
  { q: "văn hóa" },
  { cityId: "dalat", environment: "INDOOR" as const },
  { cityId: "vungtau", environment: "OUTDOOR" as const },
  { cityId: "dalat", category: "Thiên nhiên" },
  { cityId: "dalat", category: "Thiên nhiên", environment: "OUTDOOR" as const, q: "thác" },
  { cityId: "dalat", q: "không-có-điểm-nào" },
  { cityId: "nowhere" },
];
test("in-memory Firestore filtering returns exactly what the SQL query returns", async () => {
  for (const f of filters) {
    const sql = await sqlCatalogue.listPlaces(f);
    const mem = filterPlaces(places, cities, f);
    assert.deepEqual(mem.map((p) => p.id), sql.map((p) => p.id), JSON.stringify(f));
    assert.deepEqual(mem.map(placeView), sql.map(placeView), JSON.stringify(f));
  }
});

test("retired places are hidden from listings but still readable by ID", async () => {
  assert.ok(!(await sqlCatalogue.listPlaces({ cityId: "dalat" })).some((p) => p.id === "dalat-02"));
  assert.ok(!filterPlaces(places, cities, { cityId: "dalat" }).some((p) => p.id === "dalat-02"));
  assert.equal((await sqlCatalogue.getPlace("dalat-02"))?.id, "dalat-02");
});

test("Firebase settings are validated before any network call", () => {
  assert.throws(() => validateFirebaseSettings({}), /GOOGLE_CLOUD_PROJECT is required/);
  assert.throws(
    () => validateFirebaseSettings({ projectId: "demo-di-chung" }),
    /only exist in the emulator/,
  );
  assert.throws(
    () => validateFirebaseSettings({ projectId: "demo-di-chung", firestoreEmulatorHost: "http://127.0.0.1:8080" }),
    /without a scheme/,
  );
  assert.throws(
    () => validateFirebaseSettings({ nodeEnv: "production", projectId: "di-chung-prod", firestoreEmulatorHost: "127.0.0.1:8080" }),
    /must not be set when NODE_ENV=production/,
  );
  assert.throws(
    () => validateFirebaseSettings({ nodeEnv: "production", projectId: "demo-di-chung" }),
    /demo-\* project cannot be used/,
  );
  assert.deepEqual(
    validateFirebaseSettings({ projectId: "demo-di-chung", firestoreEmulatorHost: "127.0.0.1:8080", authEmulatorHost: "127.0.0.1:9099" }),
    { emulator: true },
  );
  assert.deepEqual(validateFirebaseSettings({ nodeEnv: "production", projectId: "di-chung-prod" }), { emulator: false });
});

test("an unknown FIRESTORE_DOMAINS value stops the server at startup", () => {
  const run = (domains: string) =>
    execFileSync(process.execPath, ["--import", "tsx", "-e", "await import('./src/config.ts')"], {
      env: { ...process.env, FIRESTORE_DOMAINS: domains, PGLITE_DATA_DIR: ":memory:" },
      stdio: "pipe",
    });
  assert.doesNotThrow(() => run("catalogue"));
  assert.throws(() => run("catalogue,groups"), /unsupported value\(s\): groups/);
});

test("Firebase Auth settings: emulator or web API key required, unknown provider stops startup", () => {
  assert.throws(
    () => validateFirebaseSettings({ projectId: "demo-di-chung", services: { auth: true } }),
    /FIREBASE_AUTH_EMULATOR_HOST/,
  );
  assert.throws(
    () => validateFirebaseSettings({ projectId: "di-chung-dev", services: { auth: true } }),
    /needs FIREBASE_WEB_API_KEY/,
  );
  assert.deepEqual(
    validateFirebaseSettings({ projectId: "di-chung-dev", services: { auth: true }, webApiKey: "public-web-key" }),
    { emulator: false },
  );
  assert.deepEqual(
    validateFirebaseSettings({ projectId: "demo-di-chung", services: { auth: true }, authEmulatorHost: "127.0.0.1:9099" }),
    { emulator: true },
  );
  const run = (provider: string) =>
    execFileSync(process.execPath, ["--import", "tsx", "-e", "await import('./src/config.ts')"], {
      env: { ...process.env, AUTH_PROVIDER: provider, PGLITE_DATA_DIR: ":memory:" },
      stdio: "pipe",
    });
  assert.doesNotThrow(() => run("firebase"));
  assert.throws(() => run("google"), /AUTH_PROVIDER must be one of: legacy, firebase/);
});
