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
const { decodeCursor, encodeCursor, pageLimit } = await import("../src/repositories/paging.js");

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

test("cursor helpers: round-trip, bounds and invalid input", () => {
  const c = encodeCursor("2026-12-03T06:00:00.000Z", "g-1");
  assert.deepEqual(decodeCursor(c), { t: "2026-12-03T06:00:00.000Z", g: "g-1" });
  assert.equal(decodeCursor(undefined), null);
  assert.throws(() => decodeCursor("not-a-cursor"), /Cursor/);
  assert.throws(() => decodeCursor(Buffer.from('{"t":"nope","g":"x"}').toString("base64url")), /Cursor/);
  assert.deepEqual([pageLimit(), pageLimit(0), pageLimit(500), pageLimit(7)], [50, 1, 100, 7]);
});

test("GET /groups pages with ?limit and X-Next-Cursor; without limit returns the full array", async () => {
  const reg: any = await (
    await fetch(`${base}/auth/register`, { method: "POST", headers: json, body: JSON.stringify({ email: "pager@example.com", password: "pager-pass-1", name: "Pager" }) })
  ).json();
  const h = { ...json, authorization: `Bearer ${reg.token}` };
  const names = ["Một", "Hai", "Ba"];
  for (const name of names) {
    const r = await fetch(`${base}/groups`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({ name: `Nhóm ${name}`, cityId: "dalat", tripDate: "2026-12-20", startHour: 8, endHour: 18, budgetPerPersonVnd: 500000 }),
    });
    assert.equal(r.status, 201);
    await new Promise((r) => setTimeout(r, 15));
  }
  const all: any[] = await (await fetch(`${base}/groups`, { headers: h })).json();
  assert.deepEqual(all.map((g) => g.name), ["Nhóm Ba", "Nhóm Hai", "Nhóm Một"], "newest membership first");

  const first = await fetch(`${base}/groups?limit=2`, { headers: h });
  const page1: any[] = await first.json();
  const cursor = first.headers.get("x-next-cursor");
  assert.equal(page1.length, 2);
  assert.ok(cursor);
  const second = await fetch(`${base}/groups?limit=2&cursor=${encodeURIComponent(cursor!)}`, { headers: h });
  const page2: any[] = await second.json();
  assert.equal(second.headers.get("x-next-cursor"), null);
  assert.deepEqual([...page1, ...page2].map((g) => g.id), all.map((g) => g.id));

  assert.equal((await fetch(`${base}/groups?limit=0`, { headers: h })).status, 400);
  assert.equal((await fetch(`${base}/groups?cursor=garbage`, { headers: h })).status, 400);
});
