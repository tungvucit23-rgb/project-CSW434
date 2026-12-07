import test, { after, before } from "node:test";
import assert from "node:assert/strict";
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
process.env.AUTH_PROVIDER = "legacy";
process.env.OPENAI_API_KEY = "";
process.env.GEMINI_API_KEY = "";
process.env.AI_PROVIDER = "RULE_BASED";
process.env.ALLOW_DEMO = "true";
const { db } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { migrateCore } = await import("../src/firebase/migrate-core.js");
const { buildRichSqlData, TABLE_COUNTS } = await import("./fixtures/rich-sql.js");

before(async () => {
  await db.migrate();
  await seed();
  await buildRichSqlData();
});
after(async () => db.close());

test("fixture covers every migrated table with real feature data", async () => {
  const counts = await TABLE_COUNTS();
  for (const [table, n] of Object.entries(counts)) assert.ok((n as number) > 0, `${table} has rows`);
});

test("dry run: no problems, one document per source row, nothing written", async () => {
  const r = await migrateCore(db, null as any, { dryRun: true });
  assert.deepEqual(r.problems, []);
  assert.equal(r.verification, undefined, "a dry run never touches Firestore");
  const d = r.documents;
  assert.equal(d["groups/*/placeRatings"], 1);
  assert.equal(d["groups/*/placeRatings/*/votes"], 2);
  assert.equal(d.users, r.source.users);
  assert.equal(d.plans, r.source.plans);
  assert.equal(d["plans/*/votes"], r.source.plan_ballots, "every ballot, including unanswered ones");
  assert.equal(d.comments, r.source.comments, "soft-deleted comments are kept");
  assert.equal(d.forecastVerifications, r.source.forecast_verifications);
  assert.equal(d["groups/*/alerts"], r.source.alerts);
  assert.equal(d.uniqueKeys, r.source.groups + r.source.alerts, "invite + alert dedupe keys");
  assert.equal(d.providerRequestLog, r.source.provider_request_log, "identical rows keep distinct IDs");
  assert.equal(Object.keys(r.manifest.forecastVerifications).length, r.source.forecast_verifications);
});

test("invalid source data is reported and blocks the write (never silently dropped)", async () => {
  await db.query("DROP INDEX IF EXISTS one_active_leader");
  await db.query("UPDATE group_members SET role='LEADER' WHERE group_id='demo-group' AND user_id='demo-member'");
  const r = await migrateCore(db, null as any, { dryRun: false });
  assert.ok(r.problems.some((p) => p.includes("2 active leaders")));
  assert.equal(r.verification, undefined, "nothing was written");
});
