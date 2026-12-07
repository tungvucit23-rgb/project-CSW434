/**
 * Group management on Firestore (Backend plan stage 4). Runs only against the emulator:
 *   firebase emulators:exec --only firestore --project demo-di-chung "npm run test:firestore -w @di-chung/server"
 */
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const project = (process.env.GOOGLE_CLOUD_PROJECT ||= process.env.GCLOUD_PROJECT || "demo-di-chung");
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
process.env.SEED_DEMO = "false";
const skip = emulator ? false : "FIRESTORE_EMULATOR_HOST not set (run inside the Firestore emulator)";

const { db } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { firestore } = await import("../src/firebase/admin.js");
const { seedCatalogue } = await import("../src/firebase/seed-catalogue.js");
const { firestoreGroups: repo } = await import("../src/repositories/groups/firestore.js");
const { ensureProfileFs } = await import("../src/repositories/users/firestore.js");
const { HttpError } = await import("../src/utils.js");

const fs = () => firestore();
const input = (name: string) => ({ name, cityId: "dalat", tripDate: "2026-12-20", startHour: 8, endHour: 18, budgetPerPersonVnd: 500000 });
const user = (n: string) => ensureProfileFs({ uid: `u-${n}`, email: `${n}@example.com`, name: `User ${n}` });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function rejects(promise: Promise<unknown>, status: number, code?: string) {
  await assert.rejects(promise, (e: any) => e instanceof HttpError && e.status === status && (!code || e.code === code));
}
const count = async (path: string) => (await fs().collection(path).count().get()).data().count;

before(async () => {
  if (skip) return;
  await fetch(`http://${emulator}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
  await db.migrate();
  await seed();
  const cities = (await db.query("SELECT * FROM cities ORDER BY id")).rows;
  const places = (await db.query("SELECT * FROM places ORDER BY id")).rows;
  await seedCatalogue(fs(), cities, places);
  for (const n of ["leader", "a", "b", "c", "d", "e", "outsider"]) await user(n);
});
after(async () => {
  if (!skip) await db.close();
});

test("create writes group, leader, preferences, invite key, activity and outbox in one commit", { skip }, async () => {
  const { group, activity } = await repo.create("u-leader", input("Đà Lạt cuối tuần"));
  assert.deepEqual(
    { ...group, id: "x", inviteCode: "x" },
    { id: "x", name: "Đà Lạt cuối tuần", cityId: "dalat", cityName: "Đà Lạt", tripDate: "2026-12-20", startHour: 8, endHour: 18, budgetPerPersonVnd: 500000, inviteCode: "x", currentPlanId: null, memberCount: 1, role: "LEADER", mode: "LIVE", revision: 1 },
  );
  assert.match(group.inviteCode, /^[0-9A-F]{8}$/);
  const g = (await fs().doc(`groups/${group.id}`).get()).data()!;
  assert.equal(g.leaderId, "u-leader");
  assert.equal(g.schemaVersion, 1);
  assert.equal((await fs().doc(`groups/${group.id}/members/u-leader`).get()).get("role"), "LEADER");
  assert.deepEqual((await fs().doc(`groups/${group.id}/preferences/u-leader`).get()).get("categories"), []);
  assert.equal(await count(`groups/${group.id}/activity`), 1);
  assert.equal(activity?.action, "GROUP_CREATED");
  assert.equal((activity as any)?.actor?.name, "User leader");
  const outbox = (await fs().collection("outbox").where("groupId", "==", group.id).get()).docs.map((d) => d.get("eventName")).sort();
  assert.deepEqual(outbox, ["activity:created", "group:updated"]);
});

test("join: new member counted once, re-join is a no-op, bad or expired code is 404", { skip }, async () => {
  const { group } = await repo.create("u-leader", input("Nhóm tham gia"));
  const first = await repo.joinByCode("u-a", group.inviteCode);
  assert.equal(first.joined, true);
  assert.equal(first.group.role, "MEMBER");
  assert.equal(first.group.memberCount, 2);
  const again = await repo.joinByCode("u-a", group.inviteCode);
  assert.equal(again.joined, false);
  assert.equal(again.activity, null);
  assert.equal((await fs().doc(`groups/${group.id}`).get()).get("memberCount"), 2);
  await rejects(repo.joinByCode("u-b", "ZZZZZZZZ"), 404);
  await fs().doc(`groups/${group.id}`).update({ inviteExpiresAt: new Date(Date.now() - 1000) });
  await rejects(repo.joinByCode("u-b", group.inviteCode), 404);
});

test("concurrent joins keep memberCount exact and never create a second leader", { skip }, async () => {
  const { group } = await repo.create("u-leader", input("Nhóm đông"));
  const results = await Promise.all(["a", "b", "c", "d", "e", "a", "b"].map((n) => repo.joinByCode(`u-${n}`, group.inviteCode)));
  assert.equal(results.filter((r) => r.joined).length, 5);
  const g = (await fs().doc(`groups/${group.id}`).get()).data()!;
  assert.equal(g.memberCount, 6);
  const members = await repo.members(group.id);
  assert.equal(members.length, 6);
  assert.equal(members.filter((m) => m.role === "LEADER").length, 1);
  assert.equal(members[0].id, "u-leader", "ordered by join time");
  assert.equal(members[0].name, "User leader");
});

test("membership checks: outsider 404, member blocked from leader actions with LEADER_REQUIRED", { skip }, async () => {
  const { group } = await repo.create("u-leader", input("Nhóm quyền"));
  await repo.joinByCode("u-a", group.inviteCode);
  await rejects(repo.getForMember(group.id, "u-outsider"), 404);
  await rejects(repo.getForMember("no-such-group", "u-leader"), 404);
  await rejects(repo.getForMember(group.id, "u-a", true), 403, "LEADER_REQUIRED");
  await rejects(repo.update(group.id, "u-a", { name: "Đổi tên" }), 403, "LEADER_REQUIRED");
  await rejects(repo.getPreferences(group.id, "u-outsider"), 404);
  assert.equal((await repo.getForMember(group.id, "u-a")).role, "MEMBER");
});

test("listForUser pages newest membership first with a cursor (index I1)", { skip }, async () => {
  const ids: string[] = [];
  for (const n of ["P1", "P2", "P3"]) {
    const { group } = await repo.create("u-c", input(n));
    ids.unshift(group.id);
    await sleep(20);
  }
  const all = await repo.listForUser("u-c", { limit: 100 });
  const mine = all.groups.filter((g) => ids.includes(g.id)).map((g) => g.id);
  assert.deepEqual(mine, ids);
  const p1 = await repo.listForUser("u-c", { limit: 2 });
  assert.equal(p1.groups.length, 2);
  assert.ok(p1.nextCursor);
  const rest = [];
  let cursor: string | null = p1.nextCursor;
  while (cursor) {
    const p = await repo.listForUser("u-c", { limit: 2, cursor });
    rest.push(...p.groups);
    cursor = p.nextCursor;
  }
  assert.deepEqual([...p1.groups, ...rest].map((g) => g.id), all.groups.map((g) => g.id));
  assert.deepEqual((await repo.listForUser("u-outsider")).groups, []);
});

test("update: last write wins with audit, constraints stale VOTING plans, mode clears current plan", { skip }, async () => {
  const { group } = await repo.create("u-leader", input("Nhóm sửa"));
  const voting = fs().doc("plans/p-voting"), approved = fs().doc("plans/p-approved");
  await voting.set({ groupId: group.id, status: "VOTING" });
  await approved.set({ groupId: group.id, status: "APPROVED" });
  await fs().doc(`groups/${group.id}`).update({ currentPlanId: "p-approved" });

  await rejects(repo.update(group.id, "u-leader", { startHour: 18 }), 422);
  const renamed = await repo.update(group.id, "u-leader", { name: "Tên mới", expectedRevision: 1 });
  assert.equal(renamed.group.revision, 2);
  assert.equal(renamed.activity.message, "Thông tin nhóm đã được cập nhật.");
  assert.equal((await voting.get()).get("status"), "VOTING", "rename does not stale proposals");

  const late = await repo.update(group.id, "u-leader", { budgetPerPersonVnd: 700000, expectedRevision: 1 });
  assert.equal(late.group.revision, 3);
  assert.equal(late.activity.message, "Dữ liệu nhóm đã được ghi đè bởi chỉnh sửa đến sau.");
  assert.equal((await voting.get()).get("status"), "STALE");
  assert.equal((await approved.get()).get("status"), "APPROVED");
  assert.equal(late.group.currentPlanId, "p-approved", "budget change keeps the official plan");

  const demo = await repo.update(group.id, "u-leader", { mode: "DEMO" });
  assert.equal(demo.group.mode, "DEMO");
  assert.equal(demo.group.currentPlanId, null, "mode change clears the official plan (C21)");
  const audit = (await fs().collection(`groups/${group.id}/activity`).where("action", "==", "GROUP_EDITED").get()).docs;
  assert.equal(audit.length, 3);
  assert.ok(audit.every((a) => a.get("beforeData") && a.get("afterData") && a.get("beforeData").inviteCode === undefined));
});

test("preferences: only real city categories, per member, revision bumped", { skip }, async () => {
  const { group } = await repo.create("u-leader", input("Nhóm sở thích"));
  await repo.joinByCode("u-a", group.inviteCode);
  assert.deepEqual(await repo.getPreferences(group.id, "u-a"), { categories: [], environmentPreference: "ANY", travelStyles: [] });
  await rejects(repo.setPreferences(group.id, "u-a", { categories: ["Không tồn tại"] }), 400);
  const set = await repo.setPreferences(group.id, "u-a", { categories: ["Thiên nhiên", "Thiên nhiên"], environmentPreference: "OUTDOOR" });
  assert.deepEqual(set.preferences, { categories: ["Thiên nhiên"], environmentPreference: "OUTDOOR", travelStyles: [] });
  const merged = await repo.setPreferences(group.id, "u-a", { categories: ["Văn hóa"] });
  assert.equal(merged.preferences.environmentPreference, "OUTDOOR", "omitted fields are kept");
  assert.deepEqual((await repo.getPreferences(group.id, "u-leader")).categories, [], "other members unaffected");
  assert.equal((await fs().doc(`groups/${group.id}`).get()).get("preferencesRevision"), 2);
});
