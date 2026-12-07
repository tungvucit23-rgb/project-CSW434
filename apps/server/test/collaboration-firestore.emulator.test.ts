/**
 * Collaboration on Firestore (Backend plan stage 5): wishlist + notes, comments, activity,
 * notifications and the outbox publisher. Runs only against the emulator:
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
const { Timestamp } = await import("firebase-admin/firestore");
const { seedCatalogue } = await import("../src/firebase/seed-catalogue.js");
const { firestoreGroups: groups } = await import("../src/repositories/groups/firestore.js");
const { firestoreCollaboration: repo, notifyGroupFs } = await import("../src/repositories/collaboration/firestore.js");
const { ensureProfileFs } = await import("../src/repositories/users/firestore.js");
const { publishOutboxOnce, OUTBOX } = await import("../src/realtime/outbox.js");
const { HttpError } = await import("../src/utils.js");

const fs = () => firestore();
const user = (n: string) => ensureProfileFs({ uid: `u-${n}`, email: `${n}@example.com`, name: `User ${n}` });
async function rejects(promise: Promise<unknown>, status: number) {
  await assert.rejects(promise, (e: any) => e instanceof HttpError && e.status === status);
}
const events = async (gid: string, name: string) =>
  (await fs().collection("outbox").where("groupId", "==", gid).where("eventName", "==", name).get()).size;
type Sent = { to: string; event: string; payload: Record<string, unknown> };
const recorder = () => {
  const sent: Sent[] = [];
  return { sent, emitter: { group: (to: string, event: string, payload: any) => void sent.push({ to, event, payload }), user: (to: string, event: string, payload: any) => void sent.push({ to: `user:${to}`, event, payload }) } };
};
const drain = async () => {
  while ((await publishOutboxOnce(recorder().emitter)).published > 0);
};

let gid = "";
let places: string[] = [];
before(async () => {
  if (skip) return;
  await fetch(`http://${emulator}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
  await db.migrate();
  await seed();
  const cityRows = (await db.query("SELECT * FROM cities ORDER BY id")).rows;
  const placeRows = (await db.query("SELECT * FROM places ORDER BY id")).rows;
  await seedCatalogue(fs(), cityRows, placeRows);
  places = placeRows.filter((p: any) => p.city_id === "dalat").map((p: any) => p.id);
  for (const n of ["leader", "a", "b", "outsider"]) await user(n);
  const { group } = await groups.create("u-leader", { name: "Nhóm cộng tác", cityId: "dalat", tripDate: "2026-12-20", startHour: 8, endHour: 18, budgetPerPersonVnd: 500000 });
  gid = group.id;
  await groups.joinByCode("u-a", group.inviteCode);
  await groups.joinByCode("u-b", group.inviteCode);
});
after(async () => {
  if (!skip) await db.close();
});

test("wishlist add is idempotent, city-checked, logged once and queues its events", { skip }, async () => {
  const first = await repo.addToWishlist(gid, "u-a", places[0]);
  assert.deepEqual(first.wishlist.map((p) => p.id), [places[0]]);
  assert.equal(first.wishlist[0].note, "");
  assert.equal(first.activity?.action, "WISHLIST_ADDED");
  assert.equal((first.activity as any)?.actor?.name, "User a");
  const again = await repo.addToWishlist(gid, "u-b", places[0]);
  assert.equal(again.activity, null, "second add changes nothing");
  assert.equal(again.wishlist.length, 1);
  await rejects(repo.addToWishlist(gid, "u-a", "no-such-place"), 400);
  await rejects(repo.addToWishlist(gid, "u-outsider", places[1]), 404);
  await repo.addToWishlist(gid, "u-b", places[1]);
  assert.deepEqual((await repo.wishlist(gid, "u-leader")).map((p) => p.id), [places[0], places[1]], "oldest first");
  assert.equal(await events(gid, "wishlist:updated"), 2);
  const added = (await fs().collection(`groups/${gid}/activity`).where("action", "==", "WISHLIST_ADDED").get()).size;
  assert.equal(added, 2);
});

test("wishlist note (B4): any member sets it, empty clears it, missing place is 404", { skip }, async () => {
  const list = await repo.setWishlistNote(gid, "u-b", places[0], "Đi buổi sáng cho mát");
  assert.equal(list.find((p) => p.id === places[0])?.note, "Đi buổi sáng cho mát");
  const doc = (await fs().doc(`groups/${gid}/wishlist/${places[0]}`).get()).data()!;
  assert.deepEqual(Object.keys(doc).sort(), ["addedBy", "createdAt", "note", "placeId", "schemaVersion"], "schema of plan §7");
  assert.equal(await events(gid, "wishlist:updated"), 3);
  assert.equal((await repo.setWishlistNote(gid, "u-a", places[0], "")).find((p) => p.id === places[0])?.note, "");
  await rejects(repo.setWishlistNote(gid, "u-a", places[3], "x"), 404);
  await rejects(repo.setWishlistNote(gid, "u-outsider", places[0], "x"), 404);
});

test("wishlist remove is idempotent and logged once", { skip }, async () => {
  const removed = await repo.removeFromWishlist(gid, "u-a", places[1]);
  assert.equal(removed.activity?.action, "WISHLIST_REMOVED");
  assert.deepEqual(removed.wishlist.map((p) => p.id), [places[0]]);
  assert.equal((await repo.removeFromWishlist(gid, "u-a", places[1])).activity, null);
});

test("comment targets: exactly one of place/plan, any place in the group city; unrelated cities and plans are rejected", { skip }, async () => {
  await rejects(repo.validateCommentTarget(gid, "u-a", {}), 400);
  await rejects(repo.validateCommentTarget(gid, "u-a", { placeId: places[0], planId: "p" }), 400);
  await repo.validateCommentTarget(gid, "u-a", { placeId: places[2] });
  await rejects(repo.validateCommentTarget(gid, "u-a", { placeId: "vungtau-01" }), 404);
  await rejects(repo.validateCommentTarget(gid, "u-outsider", { placeId: places[0] }), 404);
  // Plans move to Firestore in stage 8; a minimal plan document is enough for the target rules.
  await fs().doc("plans/plan-1").set({ groupId: gid, version: 1, items: [{ placeId: places[2] }] });
  await fs().doc("plans/plan-other").set({ groupId: "another-group", version: 1, items: [] });
  await repo.validateCommentTarget(gid, "u-a", { placeId: places[2] });
  await repo.validateCommentTarget(gid, "u-a", { planId: "plan-1" });
  await rejects(repo.validateCommentTarget(gid, "u-a", { planId: "plan-other" }), 404);
});

test("comments: author-only edit/delete, soft delete hides, activity + events written", { skip }, async () => {
  const { comment, activity } = await repo.createComment(gid, "u-a", { placeId: places[0] }, "Chỗ này đẹp");
  assert.equal(comment.userName, "User a");
  assert.equal(comment.editedAt, null);
  assert.equal(activity.action, "COMMENT_CREATED");
  assert.match(activity.message, /Chỗ này đẹp/);
  await rejects(repo.updateComment(comment.id, "u-b", "sửa trộm"), 403);
  const edited = await repo.updateComment(comment.id, "u-a", "Chỗ này rất đẹp");
  assert.equal(edited.content, "Chỗ này rất đẹp");
  assert.ok(edited.editedAt);
  await rejects(repo.deleteComment(comment.id, "u-b"), 403);
  assert.deepEqual(await repo.deleteComment(comment.id, "u-a"), { id: comment.id, groupId: gid });
  assert.equal((await fs().doc(`comments/${comment.id}`).get()).get("content"), "Chỗ này rất đẹp", "soft delete keeps the document");
  await rejects(repo.updateComment(comment.id, "u-a", "x"), 404);
  await rejects(repo.deleteComment(comment.id, "u-a"), 404);
  const visible = await repo.listComments(gid, "u-b", { placeId: places[0] }, {});
  assert.ok(!visible.items.some((c) => c.id === comment.id));
  for (const name of ["comment:created", "comment:updated", "comment:deleted"]) assert.equal(await events(gid, name), 1, name);
});

test("comments page oldest first per target with a cursor (indexes I6a/I6b)", { skip }, async () => {
  for (let i = 0; i < 7; i++) await repo.createComment(gid, i % 2 ? "u-a" : "u-b", { placeId: places[0] }, `Bình luận ${i}`);
  await repo.createComment(gid, "u-a", { planId: "plan-1" }, "Về phương án");
  const seen: { content: string; createdAt: string }[] = [];
  let cursor: string | undefined;
  do {
    const page = await repo.listComments(gid, "u-leader", { placeId: places[0] }, { limit: 3, cursor });
    assert.ok(page.items.length <= 3);
    seen.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  assert.deepEqual(seen.map((c) => c.content).sort(), Array.from({ length: 7 }, (_, i) => `Bình luận ${i}`));
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i - 1].createdAt <= seen[i].createdAt, "oldest first");
  const all = await repo.listComments(gid, "u-leader", { placeId: places[0] }, {});
  assert.deepEqual(seen.map((c) => c.content), all.items.map((c) => c.content), "pages join to the full list");
  const plan = await repo.listComments(gid, "u-leader", { planId: "plan-1" }, {});
  assert.deepEqual(plan.items.map((c) => c.content), ["Về phương án"]);
  assert.equal(plan.nextCursor, null);
  await assert.rejects(repo.listComments(gid, "u-leader", { placeId: places[0] }, { cursor: "not-a-cursor" }), (e: any) => e instanceof HttpError && e.status === 400);
});

test("activity pages newest first with actors; no row repeats or goes missing", { skip }, async () => {
  const all = await repo.listActivity(gid, "u-b", {});
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await repo.listActivity(gid, "u-b", { limit: 4, cursor });
    seen.push(...page.items.map((a) => a.id));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  assert.deepEqual(seen, all.items.map((a) => a.id));
  for (let i = 1; i < all.items.length; i++) assert.ok(all.items[i - 1].createdAt >= all.items[i].createdAt);
  assert.ok(all.items.some((a) => a.action === "COMMENT_CREATED" && a.actor?.name));
  await rejects(repo.listActivity(gid, "u-outsider", {}), 404);
});

test("notifyGroupFs fans out to active members; paging handles identical timestamps; read is idempotent", { skip }, async () => {
  const sent = await notifyGroupFs(gid, { title: "Trời sắp mưa", message: "Mang áo mưa", type: "WEATHER_ALERT" });
  assert.deepEqual(sent.map((n) => n.userId).sort(), ["u-a", "u-b", "u-leader"]);
  assert.equal((await fs().collection("outbox").where("eventName", "==", "notification:created").get()).size, 3);
  // Same createdAt for 6 rows: the document ID breaks the tie, so paging stays exact.
  const at = Timestamp.fromMillis(Date.parse("2026-12-01T10:00:00.123Z"));
  for (let i = 0; i < 6; i++) await fs().doc(`users/u-a/notifications/same-${i}`).set({ groupId: gid, title: "t", message: "m", type: "TEST", readAt: null, createdAt: at });
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await repo.listNotifications("u-a", { limit: 4, cursor });
    ids.push(...page.items.map((n) => n.id));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  assert.equal(ids.length, 7);
  assert.equal(new Set(ids).size, 7);
  const mine = sent.find((n) => n.userId === "u-a")!;
  const read = await repo.markNotificationRead("u-a", mine.id);
  assert.ok(read.readAt);
  assert.equal((await repo.markNotificationRead("u-a", mine.id)).readAt, read.readAt, "second read keeps the first time");
  await rejects(repo.markNotificationRead("u-b", mine.id), 404);
});

test("outbox publisher: emits each event once, honours leases, backs off and dead-letters", { skip }, async () => {
  const first = recorder();
  const r1 = await publishOutboxOnce(first.emitter);
  assert.ok(r1.published > 0);
  assert.ok(first.sent.some((s) => s.to === `user:u-a` && s.event === "notification:created" && s.payload.groupId === gid));
  assert.ok(first.sent.some((s) => s.to === gid && s.event === "wishlist:updated" && s.payload.groupId === gid), "group events carry groupId (the app routes by it)");
  await drain();
  assert.equal((await fs().collection("outbox").where("status", "in", ["PENDING", "PROCESSING"]).get()).size, 0);
  assert.equal((await publishOutboxOnce(recorder().emitter)).published, 0, "nothing is emitted twice");

  // A live lease held by another publisher is skipped; an expired one is taken over.
  const now = Timestamp.now();
  const base = { eventName: "group:updated", groupId: gid, userId: null, entityId: null, payload: {}, attempts: 0, availableAt: now, createdAt: now, updatedAt: now };
  await fs().doc("outbox/leased").set({ ...base, status: "PROCESSING", leaseOwner: "other", leaseUntil: Timestamp.fromMillis(now.toMillis() + 60_000) });
  await fs().doc("outbox/expired").set({ ...base, status: "PROCESSING", leaseOwner: "crashed", leaseUntil: Timestamp.fromMillis(now.toMillis() - 1) });
  const r2 = await publishOutboxOnce(recorder().emitter, "me", now);
  assert.deepEqual(r2, { published: 1, failed: 0, skipped: 1 });
  assert.equal((await fs().doc("outbox/expired").get()).get("status"), "DONE");
  assert.equal((await fs().doc("outbox/leased").get()).get("leaseOwner"), "other");
  await fs().doc("outbox/leased").delete();

  // Emit failure: retried later with backoff; the last allowed attempt becomes DEAD.
  await fs().doc("outbox/flaky").set({ ...base, status: "PENDING", leaseOwner: null, leaseUntil: null });
  await fs().doc("outbox/doomed").set({ ...base, status: "PENDING", attempts: OUTBOX.maxAttempts - 1, leaseOwner: null, leaseUntil: null });
  const boom = Object.assign(new Error("socket down"), { code: "EMIT_FAILED" });
  const failing = { group: () => { throw boom; }, user: () => { throw boom; } };
  assert.deepEqual(await publishOutboxOnce(failing, "me", Timestamp.now()), { published: 0, failed: 2, skipped: 0 });
  const flaky = (await fs().doc("outbox/flaky").get()).data()!;
  assert.equal(flaky.status, "PENDING");
  assert.equal(flaky.attempts, 1);
  assert.equal(flaky.lastError, "EMIT_FAILED");
  assert.ok(flaky.availableAt.toMillis() > Date.now(), "not retried immediately");
  assert.equal((await fs().doc("outbox/doomed").get()).get("status"), "DEAD");
  assert.equal((await publishOutboxOnce(recorder().emitter)).published, 0, "backed-off event waits");
});
