/**
 * Runs only against the Firebase Auth emulator; skipped otherwise.
 *   firebase emulators:exec --only auth --project demo-di-chung "npm run test:auth-firebase -w @di-chung/server"
 */
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const skip = emulator ? false : "FIREBASE_AUTH_EMULATOR_HOST not set (run inside the Auth emulator)";
const project = (process.env.GOOGLE_CLOUD_PROJECT ||= process.env.GCLOUD_PROJECT || "demo-di-chung");
process.env.AUTH_PROVIDER = emulator ? "firebase" : "legacy";
process.env.PGLITE_DATA_DIR = ":memory:";
process.env.ENABLE_WORKER = "false";
delete process.env.FIRESTORE_EMULATOR_HOST;

const { db } = await import("../src/db.js");
const { seed } = await import("../src/seed.js");
const { app } = await import("../src/app.js");
const { signToken, verifyToken } = await import("../src/auth.js");

let server: Server;
let base = "";
const json = { "content-type": "application/json" };
const post = (path: string, body: unknown, token?: string) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: token ? { ...json, authorization: `Bearer ${token}` } : json,
    body: JSON.stringify(body),
  });
const me = (token: string) => fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${token}` } });
const emu = (path: string, init?: RequestInit) => fetch(`http://${emulator}${path}`, init);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  if (skip) return;
  await emu(`/emulator/v1/projects/${project}/accounts`, { method: "DELETE" });
  await db.migrate();
  await seed();
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
after(async () => {
  if (skip) return;
  server.close();
  await db.close();
});

test("register returns {token,user} with a Firebase ID token and creates the profile", { skip }, async () => {
  const r = await post("/auth/register", { email: "Anh@Example.com", password: "first-pass-1", name: "Nguyễn Anh" });
  assert.equal(r.status, 201);
  const body: any = await r.json();
  assert.deepEqual(Object.keys(body).sort(), ["token", "user"]);
  assert.equal(body.user.email, "anh@example.com");
  assert.equal(body.user.name, "Nguyễn Anh");
  const verified = await verifyToken(body.token);
  assert.equal(verified.uid, body.user.id);
  assert.equal(((await (await me(body.token)).json()) as any).id, body.user.id);
  const row = (await db.query("SELECT password_hash FROM users WHERE id=$1", [body.user.id])).rows[0];
  assert.equal(row.password_hash, "!firebase");
  const dup = await post("/auth/register", { email: "anh@example.com", password: "other-pass-1", name: "Khác" });
  assert.equal(dup.status, 409);
});

test("login: wrong password and unknown email give the same 401; correct password works", { skip }, async () => {
  const wrong = await post("/auth/login", { email: "anh@example.com", password: "wrong-pass-1" });
  const unknown = await post("/auth/login", { email: "nobody@example.com", password: "wrong-pass-1" });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(await wrong.json(), await unknown.json());
  const ok = await post("/auth/login", { email: "anh@example.com", password: "first-pass-1" });
  assert.equal(ok.status, 200);
  assert.equal((await me(((await ok.json()) as any).token)).status, 200);
});

test("forged, legacy and missing tokens are rejected", { skip }, async () => {
  const fakePayload = Buffer.from(JSON.stringify({ sub: "demo-leader", aud: project })).toString("base64url");
  for (const token of [`eyJhbGciOiJub25lIn0.${fakePayload}.`, signToken("demo-leader"), "not-a-token", ""])
    assert.equal((await me(token)).status, 401, token.slice(0, 20));
});

test("a user created by the client SDK gets a profile on first request", { skip }, async () => {
  const created: any = await (
    await emu(`/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ email: "sdk.user@example.com", password: "sdk-pass-12", returnSecureToken: true }),
    })
  ).json();
  const r = await me(created.idToken);
  assert.equal(r.status, 200);
  const user: any = await r.json();
  assert.equal(user.id, created.localId);
  assert.equal(user.email, "sdk.user@example.com");
  assert.equal(user.name, "sdk.user");
  // The new user can use protected routes that write foreign keys to users.
  const group = await post("/groups/join", { code: "DICHUNG" }, created.idToken);
  assert.equal(group.status, 200);
});

test("forgot-password answers the same for known and unknown emails; only the real one gets a code", { skip }, async () => {
  const known = await post("/auth/forgot-password", { email: "anh@example.com" });
  const unknown = await post("/auth/forgot-password", { email: "ghost@example.com" });
  assert.equal(known.status, 200);
  assert.equal(unknown.status, 200);
  assert.deepEqual(await known.json(), await unknown.json());
  const codes: any = await (await emu(`/emulator/v1/projects/${project}/oobCodes`)).json();
  const resets = codes.oobCodes.filter((c: any) => c.requestType === "PASSWORD_RESET").map((c: any) => c.email);
  assert.deepEqual(resets, ["anh@example.com"]);
});

test("change-password re-authenticates, revokes old sessions, and swaps the password", { skip }, async () => {
  const login: any = await (await post("/auth/login", { email: "anh@example.com", password: "first-pass-1" })).json();
  let r = await post("/auth/change-password", { currentPassword: "wrong-pass-1", newPassword: "second-pass-2" }, login.token);
  assert.equal(r.status, 401);
  r = await post("/auth/change-password", { currentPassword: "first-pass-1", newPassword: "first-pass-1" }, login.token);
  assert.equal(r.status, 400);
  // Revocation compares whole seconds; make sure the old token was issued in an earlier second.
  await sleep(1100);
  r = await post("/auth/change-password", { currentPassword: "first-pass-1", newPassword: "second-pass-2" }, login.token);
  assert.equal(r.status, 200);
  assert.equal(((await r.json()) as any).ok, true);
  assert.equal((await me(login.token)).status, 401, "old session must be revoked");
  assert.equal((await post("/auth/login", { email: "anh@example.com", password: "first-pass-1" })).status, 401);
  const fresh: any = await (await post("/auth/login", { email: "anh@example.com", password: "second-pass-2" })).json();
  assert.equal((await me(fresh.token)).status, 200);
});

test('Firebase client SDK renews credentials and reaches a protected route', { skip }, async () => {
  const { initializeApp, deleteApp } = await import('firebase/app');
  const { initializeAuth, inMemoryPersistence, connectAuthEmulator, signInWithEmailAndPassword, signOut } = await import('firebase/auth');
  const app = initializeApp({ projectId: project, apiKey: 'emulator' }, 'renewal-test');
  try {
    const auth = initializeAuth(app, { persistence: inMemoryPersistence });
    connectAuthEmulator(auth, 'http://' + emulator, { disableWarnings: true });
    const { user } = await signInWithEmailAndPassword(auth, 'anh@example.com', 'second-pass-2');
    await sleep(1100);
    const renewed = await user.getIdToken(true);
    assert.equal((await verifyToken(renewed)).uid, user.uid);
    assert.equal((await me(renewed)).status, 200);
    await signOut(auth);
    assert.equal(auth.currentUser, null);
  } finally { await deleteApp(app); }
});

test("DEMO personas sign in through the Auth emulator with their seeded profiles", { skip }, async () => {
  const r = await post("/auth/demo", { persona: "member" });
  assert.equal(r.status, 200);
  const body: any = await r.json();
  assert.equal(body.user.id, "demo-member");
  const groups: any = await (await fetch(`${base}/groups`, { headers: { authorization: `Bearer ${body.token}` } })).json();
  assert.ok(groups.some((g: any) => g.id === "demo-group"));
  assert.equal((await post("/auth/login", { email: "member@dichung.demo", password: "anything-1" })).status, 401);
});
