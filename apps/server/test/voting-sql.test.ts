import test, { after, before } from "node:test";
import assert from "node:assert/strict";
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
process.env.AUTH_PROVIDER = "legacy";
const { db, one } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { vote } = await import("../src/services.js");
const { sqlPlans: plans } = await import("../src/repositories/plans/sql.js");
const { planConstraints } = await import("../src/repositories/plans/constraints.js");
const { HttpError } = await import("../src/utils.js");

before(async () => {
  await db.migrate();
  await seed();
});
after(async () => db.close());

const G = "demo-group";
async function propose(over: Record<string, unknown> = {}) {
  const group = await one<any>("SELECT * FROM groups WHERE id=$1", [G]);
  const id = `vote-${Math.random().toString(36).slice(2)}`;
  await plans.commitProposal({
    id, groupId: G, createdBy: "demo-leader", basePlanId: group.current_plan_id, constraints: planConstraints(group),
    kind: "INITIAL", engine: "RULE_BASED", demo: group.mode === "DEMO", summary: "Phương án thử", llmRunId: null, weatherCheckId: null,
    demoRunId: null, deadline: new Date(Date.now() + 1800_000).toISOString(), items: [], activityMessage: (v) => `v${v}`, ...over,
  });
  return id;
}
const status = async (id: string) => (await one<any>("SELECT status FROM plans WHERE id=$1", [id])).status;
const rejectsWith = (p: Promise<unknown>, http: number, code: string) =>
  assert.rejects(p, (e: any) => e instanceof HttpError && e.status === http && e.code === code);

test("same choice twice counts once; switching moves one vote; ballots show the choice", async () => {
  const id = await propose();
  await vote(id, "demo-leader", "YES");
  let plan = await vote(id, "demo-leader", "YES");
  assert.deepEqual([plan.yesVotes, plan.noVotes, plan.status], [1, 0, "VOTING"]);
  plan = await vote(id, "demo-leader", "NO");
  assert.deepEqual([plan.yesVotes, plan.noVotes, plan.myVote], [0, 1, "NO"]);
  assert.equal(plan.ballots.find((b) => b.userId === "demo-leader")?.choice, "NO");
});

test("concurrent YES votes apply the plan exactly once and stale competing proposals", async () => {
  const id = await propose(), rival = await propose();
  await db.query("INSERT INTO weather_checks(id,group_id,target_from,target_to,rule_version,decision) VALUES('chk-v',$1,now(),now(),'r','WARN')", [G]);
  await db.query("INSERT INTO alerts(id,group_id,weather_check_id,dedupe_key,message,proposal_plan_id) VALUES('al-v',$1,'chk-v','k-v','m',$2)", [G, id]);
  const revision = (await one<any>("SELECT revision FROM groups WHERE id=$1", [G])).revision;
  const results = await Promise.allSettled(["demo-leader", "demo-member", "demo-third"].map((u) => vote(id, u, "YES")));
  assert.ok(results.filter((r) => r.status === "fulfilled").length >= 2);
  for (const r of results) if (r.status === "rejected") assert.equal(r.reason.code, "VOTE_CLOSED", "a vote after approval is closed, never counted twice");
  assert.equal(await status(id), "APPROVED");
  assert.equal(await status(rival), "STALE");
  const g = await one<any>("SELECT current_plan_id,revision FROM groups WHERE id=$1", [G]);
  assert.deepEqual([g.current_plan_id, g.revision], [id, revision + 1]);
  assert.equal((await one<any>("SELECT count(*)::int AS n FROM activity_logs WHERE action='PLAN_APPLIED' AND after_data->>'planId'=$1", [id])).n, 1);
  assert.equal((await one<any>("SELECT status FROM alerts WHERE id='al-v'")).status, "RESOLVED");
});

test("two NO votes of three make the majority unreachable: REJECTED, current plan unchanged", async () => {
  const before = (await one<any>("SELECT current_plan_id FROM groups WHERE id=$1", [G])).current_plan_id;
  const id = await propose();
  await vote(id, "demo-member", "NO");
  assert.equal((await vote(id, "demo-third", "NO")).status, "REJECTED");
  assert.equal((await one<any>("SELECT current_plan_id FROM groups WHERE id=$1", [G])).current_plan_id, before);
  await rejectsWith(vote(id, "demo-leader", "YES"), 409, "VOTE_CLOSED");
});

test("late joiner is not in the electorate (403); outsider 404", async () => {
  const id = await propose();
  await db.query("INSERT INTO users(id,name,email,password_hash,avatar_color) VALUES('late','Late','late@x.vn','x','#000') ON CONFLICT DO NOTHING");
  await db.query("INSERT INTO group_members(group_id,user_id,role) VALUES($1,'late','MEMBER')", [G]);
  await rejectsWith(vote(id, "late", "YES"), 403, "NOT_ELIGIBLE");
  await db.query("DELETE FROM group_members WHERE group_id=$1 AND user_id='late'", [G]);
  await assert.rejects(vote(id, "late", "YES"), (e: any) => e instanceof HttpError && e.status === 404);
});

test("expired, stale base and changed constraints persist their status and answer 409", async () => {
  const expired = await propose();
  await db.query("UPDATE plans SET vote_deadline=now()-interval '1 minute' WHERE id=$1", [expired]);
  await rejectsWith(vote(expired, "demo-leader", "YES"), 409, "VOTE_EXPIRED");
  assert.equal(await status(expired), "EXPIRED", "status survives the 409");

  const stale = await propose();
  await db.query("UPDATE plans SET base_plan_id=NULL WHERE id=$1", [stale]);
  await rejectsWith(vote(stale, "demo-leader", "YES"), 409, "STALE_BASE");
  assert.equal(await status(stale), "STALE");

  const changed = await propose();
  await db.query("UPDATE groups SET budget_per_person_vnd=budget_per_person_vnd+1 WHERE id=$1", [G]);
  await rejectsWith(vote(changed, "demo-leader", "YES"), 409, "CONSTRAINTS_CHANGED");
  assert.equal(await status(changed), "STALE");
  await db.query("UPDATE groups SET budget_per_person_vnd=budget_per_person_vnd-1 WHERE id=$1", [G]);
});

test("worker expiry: only overdue VOTING plans", async () => {
  const due = await propose(), open = await propose();
  await db.query("UPDATE plans SET vote_deadline=now()-interval '1 minute' WHERE id=$1", [due]);
  const expired = await plans.expireDue();
  assert.ok(expired.some((p) => p.id === due && p.groupId === G));
  assert.ok(!expired.some((p) => p.id === open));
  assert.equal(await status(open), "VOTING");
});
