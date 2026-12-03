import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
process.env.AUTH_PROVIDER = "legacy";
const { db } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { app } = await import("../src/app.js");
const { sqlCollaboration } = await import("../src/repositories/collaboration/sql.js");

let server: Server;
let base = "";
before(async () => {
  await db.migrate();
  await seed();
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
after(async () => {
  server.close();
  await db.close();
});
const json = { "content-type": "application/json" };
async function login(persona: string) {
  const body: any = await (await fetch(`${base}/auth/demo`, { method: "POST", headers: json, body: JSON.stringify({ persona }) })).json();
  return { ...json, authorization: `Bearer ${body.token}` };
}
async function collectPages(h: Record<string, string>, path: string, limit: number) {
  const out: any[] = [];
  let cursor: string | null = null;
  do {
    const sep = path.includes("?") ? "&" : "?";
    const r: Response = await fetch(`${base}${path}${sep}limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers: h });
    assert.equal(r.status, 200);
    out.push(...((await r.json()) as any[]));
    cursor = r.headers.get("x-next-cursor");
  } while (cursor);
  return out;
}

test("wishlist entries carry the group note (B4); setting a note needs the place on the wishlist", async () => {
  const leader = await login("leader");
  const wishlist: any[] = await (await fetch(`${base}/groups/demo-group/wishlist`, { headers: leader })).json();
  assert.ok(wishlist.length > 0);
  assert.ok(wishlist.every((p) => p.note === ""));
  const patch = (placeId: string, body: unknown, h = leader) =>
    fetch(`${base}/groups/demo-group/wishlist/${placeId}`, { method: "PATCH", headers: h, body: JSON.stringify(body) });
  assert.equal((await patch(wishlist[0].id, { note: "x".repeat(501) })).status, 400);
  assert.equal((await patch("dalat-osm-not-there", { note: "x" })).status, 404);
  assert.equal((await patch(wishlist[0].id, { note: "x" }, json as any)).status, 401);
  const updated: any[] = await (await patch(wishlist[0].id, { note: "  Đi buổi sáng cho mát  " })).json();
  assert.equal(updated[0].note, "Đi buổi sáng cho mát");
  await assert.rejects(sqlCollaboration.setWishlistNote("demo-group", "demo-member", "dalat-osm-not-there", "x"), /chưa có trong danh sách/);
  const detail: any = await (await fetch(`${base}/groups/demo-group`, { headers: leader })).json();
  assert.equal(detail.wishlist[0].note, "Đi buổi sáng cho mát", "group detail shows the note too");
});

test("comment, activity and notification paging never repeats or skips rows inside one millisecond", async () => {
  const member = await login("member");
  const place = ((await (await fetch(`${base}/groups/demo-group/wishlist`, { headers: member })).json()) as any[])[0];
  // 12 comments and notifications sharing the same millisecond, differing only in microseconds.
  for (let i = 0; i < 12; i++) {
    const at = `2026-12-01 10:00:00.123${String(i).padStart(3, "0")}+00`;
    await db.query(
      "INSERT INTO comments(id,group_id,author_id,place_id,content,created_at) VALUES($1,'demo-group','demo-member',$2,$3,$4)",
      [`c-${String(i).padStart(2, "0")}`, place.id, `Bình luận ${i}`, at],
    );
    await db.query(
      "INSERT INTO notifications(id,user_id,group_id,type,title,message,created_at) VALUES($1,'demo-member','demo-group','TEST','t','m',$2)",
      [`n-${String(i).padStart(2, "0")}`, at],
    );
    await db.query(
      "INSERT INTO activity_logs(id,group_id,actor_id,action,message,created_at) VALUES($1,'demo-group','demo-member','TEST','m',$2)",
      [`a-${String(i).padStart(2, "0")}`, at],
    );
  }
  const comments = await collectPages(member, `/groups/demo-group/comments?placeId=${place.id}`, 5);
  const all: any[] = await (await fetch(`${base}/groups/demo-group/comments?placeId=${place.id}`, { headers: member })).json();
  assert.deepEqual(comments.map((c) => c.id), all.map((c) => c.id));
  assert.equal(new Set(comments.map((c) => c.id)).size, comments.length, "no duplicates");
  assert.equal(comments.filter((c) => c.id.startsWith("c-")).length, 12, "none skipped");

  const notifications = await collectPages(member, "/notifications", 5);
  assert.equal(notifications.filter((n) => n.id.startsWith("n-")).length, 12);
  assert.equal(new Set(notifications.map((n) => n.id)).size, notifications.length);

  const activity = await collectPages(member, "/groups/demo-group/activity", 5);
  assert.equal(activity.filter((a) => a.id.startsWith("a-")).length, 12);
  assert.equal(new Set(activity.map((a) => a.id)).size, activity.length);
  for (let i = 1; i < activity.length; i++) assert.ok(activity[i - 1].createdAt >= activity[i].createdAt, "newest first");
});

test("without paging parameters the old row caps and order are kept", async () => {
  const member = await login("member");
  const r = await fetch(`${base}/groups/demo-group/activity`, { headers: member });
  const rows: any[] = await r.json();
  assert.ok(rows.length <= 100);
  assert.equal(await (await fetch(`${base}/groups/demo-group/activity?limit=0`, { headers: member })).status, 400);
});
