/**
 * SQL → Firestore migration (Backend plan stage 9, DB plan §6). Runs only against the emulator:
 *   firebase emulators:exec --only firestore --project demo-di-chung "npm run test:firestore -w @di-chung/server"
 * After migrating realistic data, every Firestore repository must answer exactly like SQL.
 */
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const project = (process.env.GOOGLE_CLOUD_PROJECT ||= process.env.GCLOUD_PROJECT || "demo-di-chung");
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
process.env.OPENAI_API_KEY = "";
process.env.GEMINI_API_KEY = "";
process.env.AI_PROVIDER = "RULE_BASED";
process.env.ALLOW_DEMO = "true";
const skip = emulator ? false : "FIRESTORE_EMULATOR_HOST not set (run inside the Firestore emulator)";

const { db } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { firestore } = await import("../src/firebase/admin.js");
const { migrateCore } = await import("../src/firebase/migrate-core.js");
const { buildRichSqlData } = await import("./fixtures/rich-sql.js");
const { sqlGroups } = await import("../src/repositories/groups/sql.js");
const { firestoreGroups } = await import("../src/repositories/groups/firestore.js");
const { sqlCollaboration } = await import("../src/repositories/collaboration/sql.js");
const { firestoreCollaboration } = await import("../src/repositories/collaboration/firestore.js");
const { sqlPlans } = await import("../src/repositories/plans/sql.js");
const { firestorePlans } = await import("../src/repositories/plans/firestore.js");
const { sqlWeather } = await import("../src/repositories/weather/sql.js");
const { firestoreWeather } = await import("../src/repositories/weather/firestore.js");
const { sqlProfiles, firestoreProfiles } = await import("../src/repositories/users/profiles.js");

const G = "demo-group";
const USERS = ["demo-leader", "demo-member", "demo-third"];
let first: Awaited<ReturnType<typeof migrateCore>>;
before(async () => {
  if (skip) return;
  await fetch(`http://${emulator}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
  await db.migrate();
  await seed();
  await buildRichSqlData();
  first = await migrateCore(db, firestore(), { dryRun: false });
});
after(async () => {
  if (!skip) await db.close();
});

test("migration writes every document and verifies counts and links", { skip }, async () => {
  assert.deepEqual(first.problems, []);
  assert.deepEqual(first.verification, { missing: [], mismatches: [] });
  assert.equal((await firestore().collection("outbox").count().get()).data().count, 0, "no historical events are re-sent");
});

test("a second run is idempotent: same documents, no new versions, votes or notifications", { skip }, async () => {
  const again = await migrateCore(db, firestore(), { dryRun: false });
  assert.deepEqual(again.documents, first.documents);
  assert.deepEqual(again.verification, { missing: [], mismatches: [] });
  for (const uid of USERS) {
    const n = (await firestore().collection(`users/${uid}/notifications`).count().get()).data().count;
    assert.equal(n, (await db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id=$1", [uid])).rows[0].n);
  }
});

test("parity: profiles, groups, members and preferences", { skip }, async () => {
  for (const uid of USERS) {
    assert.deepEqual(await firestoreProfiles.get(uid), await sqlProfiles.get(uid));
    assert.deepEqual(await firestoreGroups.listForUser(uid), await sqlGroups.listForUser(uid));
    assert.deepEqual(await firestoreGroups.getPreferences(G, uid), await sqlGroups.getPreferences(G, uid));
  }
  assert.deepEqual(await firestoreGroups.members(G), await sqlGroups.members(G));
  assert.deepEqual(await firestoreGroups.activePreferences(G), await sqlGroups.activePreferences(G));
});

test("parity: wishlist with notes, comments (deleted hidden), activity, notifications", { skip }, async () => {
  assert.deepEqual(await firestoreCollaboration.wishlist(G, "demo-member"), await sqlCollaboration.wishlist(G, "demo-member"));
  const plansSql = await sqlPlans.listForGroup(G, "demo-member");
  for (const p of plansSql)
    assert.deepEqual(await firestoreCollaboration.listComments(G, "demo-member", { planId: p.id }, {}), await sqlCollaboration.listComments(G, "demo-member", { planId: p.id }, {}));
  const place = (await sqlCollaboration.wishlist(G, "demo-member"))[0].id;
  assert.deepEqual(await firestoreCollaboration.listComments(G, "demo-member", { placeId: place }, {}), await sqlCollaboration.listComments(G, "demo-member", { placeId: place }, {}));
  assert.deepEqual(await firestoreCollaboration.listActivity(G, "demo-member", {}), await sqlCollaboration.listActivity(G, "demo-member", {}));
  for (const uid of USERS) assert.deepEqual(await firestoreCollaboration.listNotifications(uid, {}), await sqlCollaboration.listNotifications(uid, {}));
});

test("parity: every plan DTO (items, ballots, votes, trip context) and the current plan's items", { skip }, async () => {
  const plansSql = await sqlPlans.listForGroup(G, "demo-member");
  assert.ok(plansSql.length >= 3, "seed plan, applied plan and rain-change proposal");
  assert.deepEqual(await firestorePlans.listForGroup(G, "demo-member"), plansSql);
  const current = (await firestoreGroups.getForMember(G, "demo-member")).currentPlanId!;
  const shape = (rows: any[]) => rows.map((r) => ({ ...r, starts_at: new Date(r.starts_at).toISOString(), ends_at: new Date(r.ends_at).toISOString() }));
  assert.deepEqual(shape(await firestorePlans.items(current)), shape(await sqlPlans.items(current)));
});

test("parity: alerts, verification counts and the weather cache", { skip }, async () => {
  assert.deepEqual(await firestoreWeather.listAlerts(G), await sqlWeather.listAlerts(G));
  assert.deepEqual(await firestoreWeather.verificationCounts(G), await sqlWeather.verificationCounts(G));
  const sqlSnap = await sqlWeather.latestSnapshot("Open-Meteo", 11.94, 108.458);
  const fsSnap = await firestoreWeather.latestSnapshot("Open-Meteo", 11.94, 108.458);
  assert.deepEqual(fsSnap, sqlSnap);
});

test("after migration the Firestore backend keeps working: a new proposal gets the next version", { skip }, async () => {
  const g = (await firestore().doc(`groups/${G}`).get()).data()!;
  const maxSql = (await db.query("SELECT max(version_no)::int AS v FROM plans WHERE group_id=$1", [G])).rows[0].v;
  assert.equal(g.nextPlanVersion, maxSql + 1);
  const { planConstraintsFs } = await import("../src/repositories/plans/constraints.js");
  const { version } = await firestorePlans.commitProposal({
    id: "after-migration", groupId: G, createdBy: "demo-leader", basePlanId: g.currentPlanId, constraints: planConstraintsFs(g),
    kind: "INITIAL", engine: "RULE_BASED", demo: g.mode === "DEMO", summary: "Sau chuyển dữ liệu", llmRunId: null, weatherCheckId: null,
    demoRunId: null, deadline: new Date(Date.now() + 1800_000).toISOString(), items: [], activityMessage: (v) => `v${v}`,
  });
  assert.equal(version, maxSql + 1);
  const outcome = await firestorePlans.castVote("after-migration", "demo-member", "YES");
  assert.ok("applied" in outcome && !outcome.applied);
});

test("migrated place scores retain individual votes and aggregate", { skip }, async () => {
  const personal=await firestore().collection('users/demo-member/personalItineraries').get();
  assert.equal(personal.size,1); assert.equal(personal.docs[0].get('name'),'QA riêng');
  const summaries = await firestore().collection(`groups/${G}/placeRatings`).get();
  assert.equal(summaries.size, 1);
  assert.equal(summaries.docs[0].get("sum"), 8);
  assert.equal(summaries.docs[0].get("count"), 2);
  assert.equal((await summaries.docs[0].ref.collection("votes").doc("demo-member").get()).get("stars"), 5);
});
