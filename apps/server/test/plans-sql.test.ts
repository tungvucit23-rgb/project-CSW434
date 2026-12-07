import test, { after, before } from "node:test";
import assert from "node:assert/strict";
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
process.env.AUTH_PROVIDER = "legacy";
process.env.OPENAI_API_KEY = "";
process.env.GEMINI_API_KEY = "";
process.env.AI_PROVIDER = "RULE_BASED";
const { db, one } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { generatePlan } = await import("../src/services.js");
const { sqlPlans } = await import("../src/repositories/plans/sql.js");
const { planConstraints } = await import("../src/repositories/plans/constraints.js");
const { sqlAiExecutions } = await import("../src/repositories/ai/executions.js");
const { HttpError } = await import("../src/utils.js");

before(async () => {
  await db.migrate();
  await seed();
});
after(async () => db.close());

const rejectsWith = (p: Promise<unknown>, status: number, code: string) =>
  assert.rejects(p, (e: any) => e instanceof HttpError && e.status === status && e.code === code);

test("generated plan: next version, VOTING, one empty ballot per active member, RULE_BASED without a key", async () => {
  const before = (await one<any>("SELECT max(version_no) AS v FROM plans WHERE group_id='demo-group'")).v;
  const plan = await generatePlan("demo-group", "demo-leader", "demo", "INITIAL", undefined, { skipNotify: true });
  assert.equal(plan.version, before + 1);
  assert.equal(plan.status, "VOTING");
  assert.equal(plan.engine, "RULE_BASED");
  assert.equal(plan.eligibleCount, 3);
  assert.equal(plan.requiredYesVotes, 2);
  assert.ok(plan.ballots.every((b) => b.choice === null), "nobody is counted as YES automatically");
  assert.deepEqual(plan.items.map((i) => i.position), plan.items.map((_, i) => i));
  const viaList = (await sqlPlans.listForGroup("demo-group", "demo-leader"))[0];
  assert.deepEqual(viaList, plan, "history and detail build the same DTO");
  assert.equal(await sqlPlans.groupIdOf(plan.id), "demo-group");
  assert.equal(await sqlPlans.groupIdOf("missing"), null);
  const items = await sqlPlans.items(plan.id);
  assert.equal(items.length, plan.items.length);
  assert.ok(items.every((i) => typeof i.latitude === "number" && i.place_id));
});

test("commit re-checks base plan and constraints after generation", async () => {
  const group = await one<any>("SELECT * FROM groups WHERE id='demo-group'");
  const proposal = (over: Record<string, unknown>) => ({
    id: `p-${Math.random()}`,
    groupId: "demo-group",
    createdBy: "demo-leader",
    basePlanId: group.current_plan_id,
    constraints: planConstraints(group),
    kind: "INITIAL" as const,
    engine: "RULE_BASED" as const,
    demo: true,
    summary: "x",
    llmRunId: null,
    weatherCheckId: null,
    demoRunId: null,
    deadline: new Date(Date.now() + 1800_000).toISOString(),
    items: [],
    activityMessage: (v: number) => `v${v}`,
    ...over,
  });
  await rejectsWith(sqlPlans.commitProposal(proposal({ basePlanId: "another-plan" })), 409, "STALE_BASE");
  await rejectsWith(sqlPlans.commitProposal(proposal({ constraints: { ...planConstraints(group), budgetPerPersonVnd: 1 } })), 409, "CONSTRAINTS_CHANGED");
  const ok = await sqlPlans.commitProposal(proposal({}));
  assert.equal(ok.activity.action, "PLAN_PROPOSED");
  assert.equal(ok.activity.message, `v${ok.version}`);
});

test("electorate is frozen at proposal time: inactive members get no ballot, re-joining adds none", async () => {
  await db.query("UPDATE group_members SET status='LEFT' WHERE group_id='demo-group' AND user_id='demo-third'");
  const plan = await generatePlan("demo-group", "demo-leader", "demo", "INITIAL", undefined, { skipNotify: true });
  assert.deepEqual(plan.ballots.map((b) => b.userId).sort(), ["demo-leader", "demo-member"]);
  assert.equal(plan.requiredYesVotes, 2);
  await db.query("UPDATE group_members SET status='ACTIVE' WHERE group_id='demo-group' AND user_id='demo-third'");
  assert.equal((await sqlPlans.get(plan.id, "demo-third"))!.eligibleCount, 2, "re-joining does not add a ballot");
});

test("AI audit on SQL: planner attempts stored, personal discovery only in the new schema", async () => {
  const base = { userId: "demo-leader", model: "m", promptVersion: "planner-v1", inputFacts: { a: 1 }, output: { b: 2 }, validationErrors: [], attemptNo: 1, status: "VALID" as const, engine: "LLM" as const, demoRunId: null };
  await sqlAiExecutions.record({ ...base, id: "run-plan", groupId: "demo-group", task: "INITIAL" });
  await sqlAiExecutions.record({ ...base, id: "run-disc", groupId: null, task: "DISCOVERY" });
  await sqlAiExecutions.record({ ...base, id: "run-disc-g", groupId: "demo-group", task: "DISCOVERY" });
  const rows = (await db.query("SELECT id,status,validation_errors FROM llm_runs WHERE id LIKE 'run-%' ORDER BY id")).rows;
  assert.deepEqual(rows.map((r) => r.id), ["run-plan"]);
  assert.deepEqual(rows[0].validation_errors, []);
});
