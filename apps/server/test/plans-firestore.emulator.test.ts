/**
 * Plans + AI audit on Firestore (Backend plan stage 6). Runs only against the emulator:
 *   firebase emulators:exec --only firestore --project demo-di-chung "npm run test:firestore -w @di-chung/server"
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
const skip = emulator ? false : "FIRESTORE_EMULATOR_HOST not set (run inside the Firestore emulator)";

const { db, one } = await import("../src/db.js");
const { dateOnly } = await import("../src/utils.js");
const { seed } = await import("../src/seed.js");
const { firestore } = await import("../src/firebase/admin.js");
const { seedCatalogue } = await import("../src/firebase/seed-catalogue.js");
const { generatePlan } = await import("../src/services.js");
const { sqlPlans } = await import("../src/repositories/plans/sql.js");
const { firestorePlans: plans } = await import("../src/repositories/plans/firestore.js");
const { planConstraintsFs } = await import("../src/repositories/plans/constraints.js");
const { firestoreGroups: groups } = await import("../src/repositories/groups/firestore.js");
const { firestoreCollaboration } = await import("../src/repositories/collaboration/firestore.js");
const { firestoreAiExecutions, AI_PAYLOAD_BUDGET } = await import("../src/repositories/ai/executions.js");
const { HttpError } = await import("../src/utils.js");

const fs = () => firestore();
const rejectsWith = (p: Promise<unknown>, status: number, code: string) =>
  assert.rejects(p, (e: any) => e instanceof HttpError && e.status === status && e.code === code);

let gid = "";
let sqlPlan: Awaited<ReturnType<typeof generatePlan>>;
before(async () => {
  if (skip) return;
  await fetch(`http://${emulator}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
  await db.migrate();
  await seed();
  await seedCatalogue(fs(), (await db.query("SELECT * FROM cities ORDER BY id")).rows, (await db.query("SELECT * FROM places ORDER BY id")).rows);
  // The same people as the SQL demo group, so ballots can be compared field by field.
  for (const u of (await db.query("SELECT * FROM users WHERE id LIKE 'demo-%'")).rows)
    await fs().doc(`users/${u.id}`).set({ name: u.name, email: u.email, avatarColor: u.avatar_color, status: "ACTIVE", schemaVersion: 1 });
  const g = await one<any>("SELECT * FROM groups WHERE id='demo-group'");
  const { group } = await groups.create("demo-leader", {
    name: g.name,
    cityId: g.city_id,
    tripDate: dateOnly(g.trip_date),
    startHour: g.start_hour,
    endHour: g.end_hour,
    budgetPerPersonVnd: g.budget_per_person_vnd,
    mode: g.mode,
  });
  gid = group.id;
  await groups.joinByCode("demo-member", group.inviteCode);
  await groups.joinByCode("demo-third", group.inviteCode);
  sqlPlan = await generatePlan("demo-group", "demo-leader", "demo", "INITIAL", undefined, { skipNotify: true });
});
after(async () => {
  if (!skip) await db.close();
});

const constraintsOf = async () => planConstraintsFs((await fs().doc(`groups/${gid}`).get()).data()!);
const proposal = async (over: Record<string, unknown> = {}) => ({
  id: `fs-${Math.random().toString(36).slice(2)}`,
  groupId: gid,
  createdBy: "demo-leader",
  basePlanId: null,
  constraints: { ...await constraintsOf(), ...(sqlPlan.ai ? {ai:sqlPlan.ai} : {}) },
  kind: sqlPlan.kind as "INITIAL",
  engine: sqlPlan.engine as "RULE_BASED",
  demo: sqlPlan.demo,
  summary: sqlPlan.summary,
  llmRunId: null,
  weatherCheckId: null,
  demoRunId: "demo:x",
  deadline: sqlPlan.deadline,
  items: sqlPlan.items.map((i) => ({ placeId: i.placeId, startsAt: i.startTime, endsAt: i.endTime, travelMin: i.travelMin, costVnd: i.costVnd, reason: i.reason, factIds: i.factIds })),
  activityMessage: (v: number) => `DEMO — Đã mở biểu quyết phương án ${v}, tạo bằng ${sqlPlan.engine}.`,
  ...over,
});
/** Fields that legitimately differ between the two databases (IDs, clocks, version numbering). */
const comparable = (p: any) => ({
  ...p,
  id: "x",
  groupId: "x",
  version: 0,
  basePlanId: null,
  createdAt: "x",
  deadline: "x",
  items: p.items.map((i: any) => ({ ...i, id: "x" })),
});

let first = "";
test("commit: version 1, VOTING, items with positions, one empty ballot per member, event + activity", { skip }, async () => {
  const p = await proposal();
  const { version, activity } = await plans.commitProposal(p);
  first = p.id;
  assert.equal(version, 1);
  assert.equal(activity.action, "PLAN_PROPOSED");
  assert.equal((activity as any).actor?.name, "Minh Anh");
  const doc = (await fs().doc(`plans/${p.id}`).get()).data()!;
  assert.equal(doc.status, "VOTING");
  assert.deepEqual([doc.eligibleCount, doc.requiredYesVotes, doc.yesVotes, doc.noVotes], [3, 2, 0, 0]);
  assert.deepEqual(doc.items.map((i: any) => i.position), p.items.map((_, i) => i));
  assert.equal(new Set(doc.items.map((i: any) => i.id)).size, p.items.length, "item IDs are unique");
  const votes = await fs().collection(`plans/${p.id}/votes`).get();
  assert.deepEqual(votes.docs.map((v) => v.id).sort(), ["demo-leader", "demo-member", "demo-third"]);
  assert.ok(votes.docs.every((v) => v.get("choice") === null && v.get("votedAt") === null));
  assert.equal((await fs().doc(`groups/${gid}`).get()).get("nextPlanVersion"), 2);
  assert.equal((await fs().collection("outbox").where("eventName", "==", "plan:created").get()).size, 1);
});

test("parity: the Firestore plan DTO equals the SQL DTO for the same plan", { skip }, async () => {
  const fsDto = await plans.get(first, "demo-member");
  const sqlDto = await sqlPlans.get(sqlPlan.id, "demo-member");
  assert.deepEqual(comparable(fsDto), comparable(sqlDto));
  assert.deepEqual(comparable((await plans.listForGroup(gid, "demo-member"))[0]), comparable(fsDto));
  assert.equal(await plans.groupIdOf(first), gid);
  assert.equal(await plans.get("missing", "demo-member"), null);
});

test("items(): planner row shape with coordinates, in position order", { skip }, async () => {
  const fsItems = await plans.items(first);
  const sqlItems = await sqlPlans.items(sqlPlan.id);
  const shape = (rows: any[]) => rows.map((r) => ({ place_id: r.place_id, position: r.position, starts_at: new Date(r.starts_at).toISOString(), ends_at: new Date(r.ends_at).toISOString(), travel_from_prev_min: r.travel_from_prev_min, estimated_cost_vnd: r.estimated_cost_vnd, reason: r.reason, fact_refs: r.fact_refs, latitude: r.latitude, longitude: r.longitude }));
  assert.deepEqual(shape(fsItems), shape(sqlItems));
  assert.deepEqual(await plans.items("missing"), []);
});

test("commit re-checks base and constraints; concurrent commits get distinct versions", { skip }, async () => {
  await rejectsWith(plans.commitProposal(await proposal({ basePlanId: first })), 409, "STALE_BASE");
  await rejectsWith(plans.commitProposal(await proposal({ constraints: { ...(await constraintsOf()), budgetPerPersonVnd: 1 } })), 409, "CONSTRAINTS_CHANGED");
  const results = await Promise.all([1, 2, 3].map(async () => plans.commitProposal(await proposal())));
  assert.deepEqual(results.map((r) => r.version).sort(), [2, 3, 4]);
  assert.equal((await fs().doc(`groups/${gid}`).get()).get("nextPlanVersion"), 5);
  assert.deepEqual((await plans.listForGroup(gid, "demo-leader")).map((p) => p.version), [4, 3, 2, 1], "newest first (index I3)");
});

test("electorate is frozen at proposal time: inactive members get no ballot", { skip }, async () => {
  await fs().doc(`groups/${gid}/members/demo-third`).update({ status: "LEFT" });
  const p = await proposal();
  await plans.commitProposal(p);
  const dto = (await plans.get(p.id, "demo-leader"))!;
  assert.deepEqual(dto.ballots.map((b) => b.userId).sort(), ["demo-leader", "demo-member"]);
  assert.equal(dto.requiredYesVotes, 2);
  await fs().doc(`groups/${gid}/members/demo-third`).update({ status: "ACTIVE" });
  assert.equal((await plans.get(p.id, "demo-third"))!.eligibleCount, 2, "re-joining does not add a ballot");
});

test("planner inputs: active preferences by user ID; wishlist as catalogue rows", { skip }, async () => {
  const cats = (await db.query("SELECT DISTINCT category FROM places WHERE city_id='dalat' ORDER BY category LIMIT 2")).rows.map((r) => r.category);
  await groups.setPreferences(gid, "demo-member", { categories: cats });
  const prefs = await groups.activePreferences(gid);
  assert.equal(prefs.length, 3);
  assert.deepEqual(prefs[1].categories, cats, "sorted: demo-leader, demo-member, demo-third");
  await fs().doc(`groups/${gid}/members/demo-third`).update({ status: "LEFT" });
  assert.equal((await groups.activePreferences(gid)).length, 2);
  await fs().doc(`groups/${gid}/members/demo-third`).update({ status: "ACTIVE" });
  const placeIds = sqlPlan.items.slice(0, 2).map((i) => i.placeId);
  for (const pid of placeIds) await firestoreCollaboration.addToWishlist(gid, "demo-member", pid);
  const rows = await firestoreCollaboration.wishlistPlaceRows(gid);
  assert.deepEqual(rows.map((r) => r.id), placeIds);
  assert.ok(rows.every((r) => r.city_id === "dalat" && typeof r.price_vnd === "number"), "SQL-shaped catalogue rows");
});

test("AI audit: personal discovery has no group; large input keeps its checksum; reason codes only", { skip }, async () => {
  await firestoreAiExecutions.record({ id: "run-disc", groupId: null, userId: "demo-member", task: "DISCOVERY", model: "m", promptVersion: "discovery-v1", inputFacts: { a: 1, skip: undefined }, output: null, validationErrors: ["INVALID_PLACE_OR_RANK"], attemptNo: 2, status: "INVALID", engine: "LLM", demoRunId: null });
  const run = (await fs().doc("aiExecutions/run-disc").get()).data()!;
  assert.equal(run.groupId, null);
  assert.deepEqual(run.inputFacts, { a: 1 });
  assert.equal(run.output, null);
  assert.deepEqual(run.validationErrors, ["INVALID_PLACE_OR_RANK"]);
  await firestoreAiExecutions.record({ id: "run-big", groupId: gid, userId: null, task: "INITIAL", model: "m", promptVersion: "planner-v1", inputFacts: { big: "x".repeat(AI_PAYLOAD_BUDGET) }, output: { ok: true }, validationErrors: [], attemptNo: 1, status: "VALID", engine: "LLM", demoRunId: null });
  const big = (await fs().doc("aiExecutions/run-big").get()).data()!;
  assert.equal(big.inputFacts.omitted, true);
  assert.match(big.inputFacts.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(big.output, { ok: true });
  await assert.rejects(
    firestoreAiExecutions.record({ id: "run-big", groupId: gid, userId: null, task: "INITIAL", model: "m", promptVersion: "planner-v1", inputFacts: {}, output: null, validationErrors: [], attemptNo: 1, status: "VALID", engine: "LLM", demoRunId: null }),
    "a run is written once, never overwritten",
  );
});
