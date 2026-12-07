/**
 * Weather storage on Firestore (Backend plan stage 7). Runs only against the emulator:
 *   firebase emulators:exec --only firestore --project demo-di-chung "npm run test:firestore -w @di-chung/server"
 */
import test, { before } from "node:test";
import assert from "node:assert/strict";
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const project = (process.env.GOOGLE_CLOUD_PROJECT ||= process.env.GCLOUD_PROJECT || "demo-di-chung");
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
const skip = emulator ? false : "FIRESTORE_EMULATOR_HOST not set (run inside the Firestore emulator)";

const { firestore } = await import("../src/firebase/admin.js");
const { Timestamp } = await import("firebase-admin/firestore");
const { firestoreWeather: repo, verificationId, RAW_PAYLOAD_BUDGET } = await import("../src/repositories/weather/firestore.js");
const { QUOTA } = await import("../src/repositories/weather/types.js");
const { uniqueKeyId } = await import("../src/repositories/firestore/common.js");

const fs = () => firestore();
const t0 = new Date("2026-12-10T05:00:00.000Z");
const plus = (ms: number) => new Date(t0.getTime() + ms);
const isoAt = (ms: number) => plus(ms).toISOString();
const DALAT = { latitude: 11.9404, longitude: 108.4583 };

before(async () => {
  if (skip) return;
  await fetch(`http://${emulator}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
  await fs().doc("groups/g1").set({ name: "Nhóm thời tiết", mode: "LIVE", schemaVersion: 1 });
  await fs().doc("places/p-out").set({ name: "Đồi chè", cityId: "dalat", latitude: DALAT.latitude, longitude: DALAT.longitude });
  await fs().doc("plans/plan-1").set({ groupId: "g1", version: 1, items: [{ id: "item-1", placeId: "p-out" }] });
});

test("snapshots: live cache by rounded location; nulls stay null; oversized raw keeps only its checksum", { skip }, async () => {
  assert.equal(await repo.latestSnapshot("Open-Meteo", DALAT.latitude, DALAT.longitude), null);
  const hours = [{ time: isoAt(0), rainMmH: null, probabilityPct: 40, temperatureC: undefined as any }];
  const first = await repo.saveSnapshot({ provider: "Open-Meteo", modelName: null, ...DALAT, raw: { ok: true }, hours });
  await new Promise((r) => setTimeout(r, 5)); // distinct fetchedAt
  const second = await repo.saveSnapshot({ provider: "Open-Meteo", modelName: null, latitude: 11.94041, longitude: 108.45829, raw: { big: "x".repeat(RAW_PAYLOAD_BUDGET + 10) }, hours });
  const latest = await repo.latestSnapshot("Open-Meteo", 11.9404, 108.4583);
  assert.equal(latest?.id, second.id, "same 3-decimal location key, newest first (index I8)");
  assert.equal(latest?.hours[0].rainMmH, null, "unknown rain is not zero");
  assert.equal(latest?.hours[0].temperatureC, null, "undefined becomes null");
  const big = (await fs().doc(`weatherSnapshots/${second.id}`).get()).data()!;
  assert.equal(big.rawPayload, undefined);
  assert.match(big.payloadSha256, /^[0-9a-f]{64}$/);
  assert.deepEqual((await fs().doc(`weatherSnapshots/${first.id}`).get()).get("rawPayload"), { ok: true });
  assert.equal(await repo.latestSnapshot("WeatherAPI", DALAT.latitude, DALAT.longitude), null, "per provider");
  await fs().collection("weatherSnapshots").add({ provider: "Tomorrow.io", locationKey: "11.94:108.458", demoRunId: "demo:x", fetchedAt: Timestamp.now(), normalizedForecast: [] });
  assert.equal(await repo.latestSnapshot("Tomorrow.io", DALAT.latitude, DALAT.longitude), null, "demo snapshots never serve the live cache");
});

test("quota: rolling hour boundary, per-provider budgets, lock revision (index I12)", { skip }, async () => {
  const limit = QUOTA["Tomorrow.io"].hour;
  const old = Timestamp.fromDate(plus(-3599_000));
  const batch = fs().batch();
  for (let i = 0; i < limit - 1; i++) batch.create(fs().collection("providerRequestLog").doc(), { provider: "Tomorrow.io", requestedAt: old, schemaVersion: 1 });
  await batch.commit();
  assert.equal(await repo.reserveQuota("Tomorrow.io", t0), true);
  assert.equal(await repo.reserveQuota("Tomorrow.io", t0), false);
  assert.equal(await repo.reserveQuota("Tomorrow.io", plus(999)), false);
  assert.equal(await repo.reserveQuota("Tomorrow.io", plus(1000)), true, "one hour old no longer counts");
  assert.equal(await repo.reserveQuota("WeatherAPI", t0), true);
  assert.equal((await fs().doc("quotaLocks/Tomorrow.io").get()).get("revision"), 2);
  // Newest entry = the reservation at t0+1 s (the 19 planted entries are older and carry no expiresAt).
  const log = (await fs().collection("providerRequestLog").where("provider", "==", "Tomorrow.io").orderBy("requestedAt", "desc").limit(1).get()).docs[0].data();
  assert.equal(log.requestedAt.toMillis(), plus(1000).getTime());
  assert.ok(log.expiresAt.toMillis() > log.requestedAt.toMillis() + 31 * 86400_000, "kept past the 31-day window");
});

test("quota: concurrent reservations never exceed the remaining budget", { skip }, async () => {
  const at = plus(10 * 3600_000); // fresh hour window
  const batch = fs().batch();
  for (let i = 0; i < QUOTA["Tomorrow.io"].hour - 2; i++)
    batch.create(fs().collection("providerRequestLog").doc(), { provider: "Tomorrow.io", requestedAt: Timestamp.fromDate(new Date(at.getTime() - 60_000)), schemaVersion: 1 });
  await batch.commit();
  const results = await Promise.all(Array.from({ length: 6 }, () => repo.reserveQuota("Tomorrow.io", at)));
  assert.equal(results.filter(Boolean).length, 2);
});

const facts = { provider: "Tomorrow.io", rainMmH: 3.2, probabilityPct: 85, risk: true, usable: true, temperatureC: undefined };
const check = (id: string, demoRunId: string | null = null, sampleAt = plus(30 * 60_000)) => ({
  id,
  groupId: "g1",
  planItemId: "item-1",
  targetFrom: isoAt(3600_000),
  targetTo: isoAt(7200_000),
  ruleVersion: "rain-v1",
  decision: "WARN",
  demoRunId,
  sources: [
    { provider: "Open-Meteo", snapshotId: null, selectedFacts: {}, isUsable: false, isRainRisk: false, unusableReason: "MISSING" },
    { provider: "Tomorrow.io", snapshotId: "s1", selectedFacts: facts, isUsable: true, isRainRisk: true, unusableReason: null },
  ],
  verifications: ["Open-Meteo", "Tomorrow.io", "CONSENSUS"].map((provider) => ({
    provider,
    targetFrom: new Date(sampleAt.getTime() - 5 * 60_000).toISOString(),
    targetTo: new Date(sampleAt.getTime() + 5 * 60_000).toISOString(),
    dueAt: sampleAt.toISOString(),
    predictedRain: provider === "Open-Meteo" ? null : true,
  })),
});

test("checks: one atomic write with a provider map and natural-key samples", { skip }, async () => {
  await repo.recordCheck(check("chk-1"));
  const doc = (await fs().doc("weatherChecks/chk-1").get()).data()!;
  assert.deepEqual(Object.keys(doc.sources).sort(), ["Open-Meteo", "Tomorrow.io"], "provider names with dots are map keys");
  assert.equal(doc.sources["Tomorrow.io"].selectedFacts.temperatureC, null);
  assert.equal(doc.sources["Open-Meteo"].unusableReason, "MISSING");
  const v = (await fs().doc(`forecastVerifications/${verificationId("chk-1", "CONSENSUS")}`).get()).data()!;
  assert.equal(v.outcome, "UNKNOWN");
  assert.equal(v.verifiedAt, null);
  await assert.rejects(repo.recordCheck(check("chk-1")), "a check is written once");
  assert.equal((await fs().collection("forecastVerifications").where("checkId", "==", "chk-1").get()).size, 3);
});

test("alerts: concurrent checks create one alert, one unique key and one event", { skip }, async () => {
  const make = (n: number) => repo.createAlertOnce({ id: `alert-${n}`, groupId: "g1", weatherCheckId: "chk-1", dedupeKey: "g1:plan-1:p-out:slot:live", message: "Có nguy cơ mưa", demoRunId: null });
  const results = await Promise.all([1, 2, 3, 4].map(make));
  assert.equal(results.filter((r) => r.created).length, 1);
  const id = results.find((r) => r.created)!.alert.id;
  assert.ok(results.every((r) => r.alert.id === id));
  assert.equal((await fs().doc(`uniqueKeys/${uniqueKeyId("ALERT_DEDUPE", "g1:plan-1:p-out:slot:live")}`).get()).get("targetPath"), `groups/g1/alerts/${id}`);
  assert.equal((await fs().collection("outbox").where("eventName", "==", "alert:created").get()).size, 1);
  await repo.setAlertProposal("g1", id, "plan-2");
  await repo.createAlertOnce({ id: "alert-demo", groupId: "g1", weatherCheckId: "chk-1", dedupeKey: "g1:other:demo", message: "DEMO", demoRunId: "demo:x" });
  const list = await repo.listAlerts("g1");
  assert.deepEqual(list.map((a) => a.id), ["alert-demo", id], "newest first");
  assert.deepEqual({ ...list[1], createdAt: "x" }, { id, groupId: "g1", message: "Có nguy cơ mưa", demo: false, planId: "plan-2", createdAt: "x", status: "OPEN" });
  assert.equal(list[0].demo, true);
});

const report = (id: string, userId: string, extra: Record<string, unknown> = {}) => ({
  id,
  groupId: "g1",
  userId,
  latitude: DALAT.latitude,
  longitude: DALAT.longitude,
  accuracyM: 50,
  observedAt: isoAt(0),
  condition: "RAIN" as const,
  demo: false,
  trustedGps: false,
  ...extra,
});
test("rain reports: GPS near a place verifies alone; two simultaneous members corroborate each other", { skip }, async () => {
  assert.deepEqual(await repo.submitRainReport(report("r-gps", "u1", { trustedGps: true }), t0), { verified: true, method: "GPS_NEAR_PLACE" });
  const later = plus(20 * 60_000); // outside the 10-minute window of r-gps
  const [a, b] = await Promise.all([
    repo.submitRainReport(report("r-a", "u2", { observedAt: later.toISOString() }), later),
    repo.submitRainReport(report("r-b", "u3", { observedAt: later.toISOString() }), later),
  ]);
  assert.ok(a.verified || b.verified, "the second of two simultaneous reports always sees the first");
  const status = async (id: string) => (await fs().doc(`rainReports/${id}`).get()).get("validationStatus");
  assert.equal(await status("r-a"), "VERIFIED");
  assert.equal(await status("r-b"), "VERIFIED");
  const evenLater = plus(40 * 60_000);
  assert.equal((await repo.submitRainReport(report("r-demo", "u4", { observedAt: evenLater.toISOString(), demo: true }), evenLater)).verified, false);
  assert.equal((await repo.submitRainReport(report("r-live", "u5", { observedAt: evenLater.toISOString() }), evenLater)).verified, false, "a demo report never corroborates a live one");
  assert.equal((await fs().doc("rainReports/r-demo").get()).get("demoRunId"), "demo-report:r-demo");
  assert.equal((await fs().collection("outbox").where("eventName", "==", "weather:updated").get()).size, 5);
});

test("verification: due live samples only, plan item resolved, finalized once, counted per group", { skip }, async () => {
  // chk-1's samples are due at t0+30 min; also a demo check and a check that is not due yet.
  await repo.recordCheck(check("chk-demo", "demo:chk-demo"));
  await repo.recordCheck(check("chk-late", null, plus(10 * 3600_000)));
  const now = plus(45 * 60_000);
  const due = await repo.dueVerifications(now, 200);
  assert.deepEqual(due.map((v) => v.id).sort(), ["CONSENSUS", "Open-Meteo", "Tomorrow.io"].map((p) => verificationId("chk-1", p)).sort());
  const consensus = due.find((v) => v.provider === "CONSENSUS")!;
  assert.equal(consensus.groupId, "g1");
  assert.equal(consensus.predictedRain, true);
  assert.deepEqual(await repo.targetLocation(consensus), DALAT);
  assert.equal(await repo.targetLocation({ ...consensus, planItemId: "missing" }), null);
  // Only verified live reports observed inside the sample window [t0+25, t0+35] count as evidence.
  await repo.submitRainReport(report("r-window", "u6", { observedAt: isoAt(30 * 60_000), trustedGps: true }), plus(30 * 60_000));
  const evidence = await repo.verifiedReports("g1", consensus.targetFrom, consensus.targetTo);
  assert.deepEqual(evidence.map((r) => r.id), ["r-window"]);
  await repo.finishVerification(consensus.id, { observedRain: true, outcome: "TP", evidence: { reportIds: ["r-window"] } });
  await repo.finishVerification(consensus.id, { observedRain: false, outcome: "FP", evidence: {} });
  assert.equal((await fs().doc(`forecastVerifications/${consensus.id}`).get()).get("outcome"), "TP", "first result wins");
  for (const v of due.filter((x) => x.id !== consensus.id)) await repo.finishVerification(v.id, { observedRain: null, outcome: "UNKNOWN", evidence: { finalized: true } });
  assert.deepEqual(await repo.dueVerifications(now, 200), [], "finalized UNKNOWN samples do not come back (no starvation)");
  assert.deepEqual(await repo.verificationCounts("g1"), { total: 2, correct: 1, incorrect: 0, unknown: 1 }, "live checks only: chk-1 TP + chk-late pending");
});

test("worker lease: one owner at a time, higher fencing token after takeover", { skip }, async () => {
  assert.equal(await repo.acquireLease("weather-worker", "A", 60_000, t0), 1);
  assert.equal(await repo.acquireLease("weather-worker", "B", 60_000, plus(30_000)), null, "held by A");
  assert.equal(await repo.acquireLease("weather-worker", "A", 60_000, plus(30_000)), 1, "A renews and keeps its token");
  assert.equal(await repo.acquireLease("weather-worker", "B", 60_000, plus(91_000)), 2, "expired: B takes over");
  assert.equal(await repo.acquireLease("weather-worker", "A", 60_000, plus(100_000)), null, "A is fenced out");
});
