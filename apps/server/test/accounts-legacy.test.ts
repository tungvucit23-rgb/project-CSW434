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
const post = (path: string, body: unknown, token?: string) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: token ? { ...json, authorization: `Bearer ${token}` } : json,
    body: JSON.stringify(body),
  });

test("legacy change-password: wrong current 401, same password 400, success then old password fails", async () => {
  const reg: any = await (await post("/auth/register", { email: "legacy@example.com", password: "first-pass-1", name: "Legacy" })).json();
  let r = await post("/auth/change-password", { currentPassword: "wrong-pass-1", newPassword: "second-pass-2" }, reg.token);
  assert.equal(r.status, 401);
  assert.equal(((await r.json()) as any).code, "INVALID_CREDENTIALS");
  r = await post("/auth/change-password", { currentPassword: "first-pass-1", newPassword: "first-pass-1" }, reg.token);
  assert.equal(r.status, 400);
  r = await post("/auth/change-password", { currentPassword: "first-pass-1", newPassword: "short" }, reg.token);
  assert.equal(r.status, 400);
  r = await post("/auth/change-password", { currentPassword: "first-pass-1", newPassword: "second-pass-2" }, reg.token);
  assert.equal(r.status, 200);
  assert.equal(((await r.json()) as any).ok, true);
  assert.equal((await post("/auth/login", { email: "legacy@example.com", password: "first-pass-1" })).status, 401);
  assert.equal((await post("/auth/login", { email: "legacy@example.com", password: "second-pass-2" })).status, 200);
});

test("legacy change-password requires a session and refuses DEMO accounts", async () => {
  assert.equal((await post("/auth/change-password", { currentPassword: "x", newPassword: "long-enough-1" })).status, 401);
  const demo: any = await (await post("/auth/demo", { persona: "leader" })).json();
  const r = await post("/auth/change-password", { currentPassword: "x", newPassword: "long-enough-1" }, demo.token);
  assert.equal(r.status, 403);
});

test("legacy forgot-password is public, validated, and honestly reports 501 (no email service)", async () => {
  assert.equal((await post("/auth/forgot-password", { email: "not-an-email" })).status, 400);
  const r = await post("/auth/forgot-password", { email: "someone@example.com" });
  assert.equal(r.status, 501);
  assert.equal(((await r.json()) as any).code, "NOT_IMPLEMENTED");
});

test("register/login/me responses keep the AuthResult and User shapes", async () => {
  const r = await post("/auth/register", { email: "shape@example.com", password: "shape-pass-1", name: "Shape" });
  assert.equal(r.status, 201);
  const body: any = await r.json();
  assert.deepEqual(Object.keys(body).sort(), ["token", "user"]);
  assert.deepEqual(Object.keys(body.user).sort(), ["avatarColor", "email", "id", "name"]);
  const me: any = await (await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${body.token}` } })).json();
  assert.equal(me.id, body.user.id);
});
