/**
 * Voting on Firestore (Backend plan stage 8). Runs only against the emulator:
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
const { firestorePlans: plans } = await import("../src/repositories/plans/firestore.js");
const { planConstraintsFs } = await import("../src/repositories/plans/constraints.js");
const { firestoreGroups: groups } = await import("../src/repositories/groups/firestore.js");
const { HttpError } = await import("../src/utils.js");

const fs = () => firestore();
const VOTERS = ["u-leader", "u-member", "u-third"];
let gid = "",
  code = "";
before(async () => {
  if (skip) return;
  await fetch(`http://${emulator}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
  await fs().doc("cities/dalat").set({ name: "Đà Lạt", latitude: 11.94, longitude: 108.44, schemaVersion: 1 });
  for (const [i, uid] of [...VOTERS, "u-late"].entries())
    await fs().doc(`users/${uid}`).set({ name: `Người ${i}`, email: `${uid}@x.vn`, avatarColor: "#123456", status: "ACTIVE", schemaVersion: 1 });
  const { group } = await groups.create("u-leader", { name: "Nhóm biểu quyết", cityId: "dalat", tripDate: "2026-12-20", startHour: 8, endHour: 18, budgetPerPersonVnd: 500000, mode: "LIVE" });
  gid = group.id;
  code = group.inviteCode;
  await groups.joinByCode("u-member", code);
  await groups.joinByCode("u-third", code);
});

const groupDoc = async () => (await fs().doc(`groups/${gid}`).get()).data()!;
async function propose(over: Record<string, unknown> = {}) {
  const g = await groupDoc();
  const id = `p-${Math.random().toString(36).slice(2)}`;
  await plans.commitProposal({
    id, groupId: gid, createdBy: "u-leader", basePlanId: g.currentPlanId ?? null, constraints: planConstraintsFs(g),
    kind: "INITIAL", engine: "RULE_BASED", demo: g.mode === "DEMO", summary: "Phương án thử", llmRunId: null, weatherCheckId: null,
    demoRunId: null, deadline: new Date(Date.now() + 1800_000).toISOString(), items: [], activityMessage: (v) => `v${v}`, ...over,
  });
  return id;
}
const planDoc = async (id: string) => (await fs().doc(`plans/${id}`).get()).data()!;
const events = async (name: string, planId: string) => (await fs().collection("outbox").where("eventName", "==", name).where("entityId", "==", planId).get()).size;

test("same choice twice counts once; switching moves one vote; counters match the ballots", { skip }, async () => {
  const id = await propose();
  await plans.castVote(id, "u-leader", "YES");
  await plans.castVote(id, "u-leader", "YES");
  let p = await planDoc(id);
  assert.deepEqual([p.yesVotes, p.noVotes, p.status], [1, 0, "VOTING"]);
  await plans.castVote(id, "u-leader", "NO");
  p = await planDoc(id);
  assert.deepEqual([p.yesVotes, p.noVotes, p.eligibleCount], [0, 1, 3], "eligibleCount never changes");
  const dto = (await plans.get(id, "u-leader"))!;
  assert.deepEqual([dto.yesVotes, dto.noVotes, dto.myVote], [0, 1, "NO"], "DTO counts agree with the counters");
  assert.ok((await fs().doc(`plans/${id}/votes/u-leader`).get()).get("votedAt"));
});

test("concurrent YES votes apply exactly once: one PLAN_APPLIED, one revision bump, rivals STALE, alert resolved", { skip }, async () => {
  const id = await propose(), rival = await propose();
  await fs().doc(`groups/${gid}/alerts/al-1`).set({ groupId: gid, planId: id, status: "OPEN", message: "m", createdAt: Timestamp.now(), schemaVersion: 1 });
  const revision = (await groupDoc()).revision;
  const results = await Promise.all(VOTERS.map((u) => plans.castVote(id, u, "YES")));
  const applied = results.filter((r) => "applied" in r && r.applied);
  assert.equal(applied.length, 1, "exactly one vote applies the plan");
  for (const r of results) if ("error" in r) assert.equal(r.code, "VOTE_CLOSED");
  const p = await planDoc(id);
  assert.equal(p.status, "APPROVED");
  assert.ok(p.yesVotes >= 2 && p.yesVotes + p.noVotes <= p.eligibleCount);
  const g = await groupDoc();
  assert.deepEqual([g.currentPlanId, g.revision], [id, revision + 1]);
  assert.equal((await planDoc(rival)).status, "STALE");
  assert.equal((await fs().doc(`groups/${gid}/alerts/al-1`).get()).get("status"), "RESOLVED");
  const appliedLogs = await fs().collection(`groups/${gid}/activity`).where("action", "==", "PLAN_APPLIED").get();
  assert.equal(appliedLogs.size, 1);
  assert.equal(await events("plan:applied", id), 1);
  assert.equal(await events("plan:updated", rival), 1, "the stale rival is announced");
});

test("two NO votes of three: REJECTED, current plan unchanged, later votes closed", { skip }, async () => {
  const before = (await groupDoc()).currentPlanId;
  const id = await propose();
  await plans.castVote(id, "u-member", "NO");
  const last = await plans.castVote(id, "u-third", "NO");
  assert.ok("rejected" in last && last.rejected);
  assert.equal((await planDoc(id)).status, "REJECTED");
  assert.equal((await groupDoc()).currentPlanId, before);
  const closed = await plans.castVote(id, "u-leader", "YES");
  assert.ok("error" in closed && closed.code === "VOTE_CLOSED");
});

test("late joiner 403 NOT_ELIGIBLE; a member who left keeps the ballot but cannot vote (404)", { skip }, async () => {
  const id = await propose();
  await groups.joinByCode("u-late", code);
  await assert.rejects(plans.castVote(id, "u-late", "YES"), (e: any) => e instanceof HttpError && e.status === 403 && e.code === "NOT_ELIGIBLE");
  await fs().doc(`groups/${gid}/members/u-third`).update({ status: "LEFT" });
  await assert.rejects(plans.castVote(id, "u-third", "YES"), (e: any) => e instanceof HttpError && e.status === 404);
  assert.equal((await planDoc(id)).eligibleCount, 3, "electorate is not shrunk");
  await fs().doc(`groups/${gid}/members/u-third`).update({ status: "ACTIVE" });
  await fs().doc(`groups/${gid}/members/u-late`).update({ status: "LEFT" });
});

test("expired, stale base and changed constraints persist their status and return the 409 outcome", { skip }, async () => {
  const expired = await propose();
  await fs().doc(`plans/${expired}`).update({ deadline: Timestamp.fromMillis(Date.now() - 60_000) });
  const e1 = await plans.castVote(expired, "u-leader", "YES");
  assert.ok("error" in e1 && e1.code === "VOTE_EXPIRED");
  assert.equal((await planDoc(expired)).status, "EXPIRED", "written, not rolled back");

  const stale = await propose();
  await fs().doc(`plans/${stale}`).update({ basePlanId: "some-older-plan" });
  const e2 = await plans.castVote(stale, "u-leader", "YES");
  assert.ok("error" in e2 && e2.code === "STALE_BASE");
  assert.equal((await planDoc(stale)).status, "STALE");

  const changed = await propose();
  await fs().doc(`groups/${gid}`).update({ budgetPerPersonVnd: 500001 });
  const e3 = await plans.castVote(changed, "u-leader", "YES");
  assert.ok("error" in e3 && e3.code === "CONSTRAINTS_CHANGED");
  assert.equal((await planDoc(changed)).status, "STALE");
  assert.equal((await planDoc(changed)).yesVotes, 0, "no vote was counted");
  await fs().doc(`groups/${gid}`).update({ budgetPerPersonVnd: 500000 });
});

test("worker expiry: only overdue VOTING plans, each announced once (index I4)", { skip }, async () => {
  const due = await propose(), open = await propose();
  await fs().doc(`plans/${due}`).update({ deadline: Timestamp.fromMillis(Date.now() - 1000) });
  const expired = await plans.expireDue();
  assert.ok(expired.some((p) => p.id === due && p.groupId === gid));
  assert.ok(!expired.some((p) => p.id === open));
  assert.equal((await planDoc(due)).status, "EXPIRED");
  assert.equal((await planDoc(open)).status, "VOTING");
  assert.deepEqual(await plans.expireDue(), [], "second run finds nothing");
  assert.equal(await events("plan:updated", due), 1);
});
