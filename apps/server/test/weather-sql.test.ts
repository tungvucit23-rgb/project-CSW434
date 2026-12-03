import test, { after, before } from "node:test";
import assert from "node:assert/strict";
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
process.env.AUTH_PROVIDER = "legacy";
const { db } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { sqlWeather } = await import("../src/repositories/weather/sql.js");
const { QUOTA } = await import("../src/repositories/weather/types.js");
const { corroborating } = await import("../src/repositories/weather/rules.js");

before(async () => {
  await db.migrate();
  await seed();
});
after(async () => db.close());

const t0 = new Date("2026-12-10T05:00:00.000Z");
const plus = (ms: number) => new Date(t0.getTime() + ms);
async function logRequests(provider: string, count: number, at: Date) {
  await db.query("INSERT INTO provider_request_log(provider,requested_at) SELECT $1,$2::timestamptz FROM generate_series(1,$3)", [provider, at.toISOString(), count]);
}
const clear = () => db.query("DELETE FROM provider_request_log");

test("quota hour window: the budget frees exactly when the oldest request leaves the rolling hour", async () => {
  await clear();
  const limit = QUOTA["Tomorrow.io"].hour;
  await logRequests("Tomorrow.io", limit - 1, plus(-3599_000));
  assert.equal(await sqlWeather.reserveQuota("Tomorrow.io", t0), true, "last request of the hour");
  assert.equal(await sqlWeather.reserveQuota("Tomorrow.io", t0), false, "hour budget used up");
  assert.equal(await sqlWeather.reserveQuota("Tomorrow.io", plus(999)), false, "older requests still inside the hour");
  assert.equal(await sqlWeather.reserveQuota("Tomorrow.io", plus(1000)), true, "requests exactly one hour old no longer count");
  assert.equal(await sqlWeather.reserveQuota("WeatherAPI", t0), true, "budgets are per provider");
});

test("quota day and 31-day windows are rolling, not calendar windows", async () => {
  await clear();
  const { day, month } = QUOTA["Tomorrow.io"];
  await logRequests("Tomorrow.io", day, plus(-2 * 3600_000));
  assert.equal(await sqlWeather.reserveQuota("Tomorrow.io", t0), false, "day budget used up");
  assert.equal(await sqlWeather.reserveQuota("Tomorrow.io", plus(22 * 3600_000)), true, "24 h later the day window is free again");
  await clear();
  await logRequests("Tomorrow.io", month, plus(-30 * 86400_000));
  assert.equal(await sqlWeather.reserveQuota("Tomorrow.io", t0), false, "31-day budget used up");
  assert.equal(await sqlWeather.reserveQuota("Tomorrow.io", plus(86400_000 + 1000)), true, "older than 31 days no longer counts");
});

test("concurrent reservations never exceed the remaining budget", async () => {
  await clear();
  await logRequests("Tomorrow.io", QUOTA["Tomorrow.io"].hour - 2, plus(-60_000));
  const results = await Promise.all(Array.from({ length: 6 }, () => sqlWeather.reserveQuota("Tomorrow.io", t0)));
  assert.equal(results.filter(Boolean).length, 2);
  const row = (await db.query("SELECT count(*)::int AS n FROM provider_request_log WHERE provider='Tomorrow.io'")).rows[0];
  assert.equal(row.n, QUOTA["Tomorrow.io"].hour);
});

test("corroboration rule: other member, same condition and mode, accurate, within 500 m", () => {
  const base = { id: "new", groupId: "g", userId: "u1", latitude: 11.94, longitude: 108.44, accuracyM: 50, observedAt: t0.toISOString(), condition: "RAIN" as const, demo: false, trustedGps: false };
  const other = { id: "r", userId: "u2", latitude: 11.9402, longitude: 108.4401, accuracyM: 80, condition: "RAIN" as const, demo: false };
  assert.deepEqual(corroborating(base, [other]).map((r) => r.id), ["r"]);
  assert.equal(corroborating(base, [{ ...other, userId: "u1" }]).length, 0, "own earlier report");
  assert.equal(corroborating(base, [{ ...other, condition: "DRY" }]).length, 0, "different condition");
  assert.equal(corroborating(base, [{ ...other, demo: true }]).length, 0, "demo never meets live");
  assert.equal(corroborating(base, [{ ...other, accuracyM: 250 }]).length, 0, "inaccurate candidate");
  assert.equal(corroborating({ ...base, accuracyM: 250 }, [other]).length, 0, "inaccurate new report");
  assert.equal(corroborating(base, [{ ...other, latitude: 11.95 }]).length, 0, "more than 500 m away");
});

test("alerts: one per dedupe key, concurrent callers all receive the same alert", async () => {
  const check = "chk-alert";
  await db.query("INSERT INTO weather_checks(id,group_id,target_from,target_to,rule_version,decision) VALUES($1,'demo-group',now(),now()+interval '1 hour','r','WARN')", [check]);
  const make = (n: number) => sqlWeather.createAlertOnce({ id: `alert-${n}`, groupId: "demo-group", weatherCheckId: check, dedupeKey: "demo-group:k1", message: "Mưa", demoRunId: null });
  const results = await Promise.all([1, 2, 3].map(make));
  assert.equal(results.filter((r) => r.created).length, 1);
  assert.equal(new Set(results.map((r) => r.alert.id)).size, 1);
  assert.deepEqual((await sqlWeather.listAlerts("demo-group")).map((a) => a.id), [results[0].alert.id]);
});
