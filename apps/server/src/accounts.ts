import { getAuth } from "firebase-admin/auth";
import { config } from "./config.js";
import { db, one } from "./db.js";
import { signToken, userView, verifyToken } from "./auth.js";
import { firebaseApp } from "./firebase/admin.js";
import { identity } from "./firebase/identity.js";
import { ensureProfile, setProfileName } from "./repositories/users/sql.js";
import { assert, hashPassword, HttpError, id, verifyPassword } from "./utils.js";

/** Response shapes are fixed by the API contract: AuthResult and ActionResult. */
export type AuthResult = { token: string; user: ReturnType<typeof userView> };
export type ActionResult = { ok: true; message: string };
export interface Accounts {
  register(input: { email: string; password: string; name: string }): Promise<AuthResult>;
  login(input: { email: string; password: string }): Promise<AuthResult>;
  demo(persona: "leader" | "member" | "third"): Promise<AuthResult>;
  forgotPassword(email: string): Promise<ActionResult>;
  changePassword(uid: string, input: { currentPassword: string; newPassword: string }): Promise<ActionResult>;
}

const DEMO_DOMAIN = "@dichung.demo";
const RESET_SENT: ActionResult = {
  ok: true,
  message: "Nếu email có tài khoản, hướng dẫn đặt lại mật khẩu sẽ được gửi tới hộp thư.",
};
const PASSWORD_CHANGED: ActionResult = {
  ok: true,
  message: "Đã đổi mật khẩu. Vui lòng đăng nhập lại.",
};
const assertNotDemo = (email: string) =>
  assert(!email.endsWith(DEMO_DOMAIN), 400, "Địa chỉ này dành cho tài khoản DEMO.");
const assertNewPassword = (current: string, next: string) =>
  assert(current !== next, 400, "Mật khẩu mới cần khác mật khẩu hiện tại.", "VALIDATION_ERROR");
async function demoUser(persona: string) {
  assert(config.allowDemo, 403, "Đăng nhập DEMO đã tắt.");
  const user = await one<any>("SELECT * FROM users WHERE id=$1", [`demo-${persona}`]);
  assert(user, 404, "Chưa nạp dữ liệu DEMO.");
  return user;
}

/** Current behaviour: HS256 JWT + scrypt hashes in SQL. */
export const legacyAccounts: Accounts = {
  async register(data) {
    assertNotDemo(data.email);
    assert(!(await one("SELECT id FROM users WHERE email=$1", [data.email])), 409, "Email đã được sử dụng.");
    const user = (
      await db.query("INSERT INTO users(id,name,email,password_hash) VALUES($1,$2,$3,$4) RETURNING *", [
        id(),
        data.name,
        data.email,
        await hashPassword(data.password),
      ])
    ).rows[0];
    return { token: signToken(user.id), user: userView(user) };
  },
  async login(data) {
    const user = await one<any>("SELECT * FROM users WHERE email=$1", [data.email]);
    assert(
      user && !user.email.endsWith(DEMO_DOMAIN) && (await verifyPassword(data.password, user.password_hash)),
      401,
      "Email hoặc mật khẩu không đúng.",
    );
    return { token: signToken(user.id), user: userView(user) };
  },
  async demo(persona) {
    const user = await demoUser(persona);
    return { token: signToken(user.id), user: userView(user) };
  },
  async forgotPassword() {
    // There is no email service for legacy accounts; say so instead of pretending.
    throw new HttpError(501, "Đặt lại mật khẩu qua email cần AUTH_PROVIDER=firebase.", "NOT_IMPLEMENTED");
  },
  async changePassword(uid, input) {
    const user = await one<any>("SELECT * FROM users WHERE id=$1", [uid]);
    assert(user, 401, "Vui lòng đăng nhập lại.", "UNAUTHORIZED");
    assert(!user.email.endsWith(DEMO_DOMAIN), 403, "Không đổi mật khẩu tài khoản DEMO.");
    assert(
      await verifyPassword(input.currentPassword, user.password_hash),
      401,
      "Mật khẩu hiện tại chưa đúng.",
      "INVALID_CREDENTIALS",
    );
    assertNewPassword(input.currentPassword, input.newPassword);
    await db.query("UPDATE users SET password_hash=$1,updated_at=now() WHERE id=$2", [
      await hashPassword(input.newPassword),
      uid,
    ]);
    // Legacy JWTs are stateless: tokens issued before this change stay valid until they expire.
    return PASSWORD_CHANGED;
  },
};

/**
 * Firebase Authentication. Compatibility endpoints keep the AuthResult shape; the token
 * is a Firebase ID token (≈1 hour). No refresh token is added to the contract (C02).
 */
export const firebaseAccounts: Accounts = {
  async register(data) {
    assertNotDemo(data.email);
    // Refuse before creating a Firebase account if a legacy SQL account owns this email (C11).
    assert(!(await one("SELECT id FROM users WHERE email=$1", [data.email])), 409, "Email đã được sử dụng.", "EMAIL_EXISTS");
    const created = await identity.signUp(data.email, data.password);
    await getAuth(firebaseApp()).updateUser(created.localId, { displayName: data.name });
    const token = await verifyToken(created.idToken);
    await ensureProfile({ ...token, name: data.name });
    const user = await setProfileName(token.uid, data.name);
    return { token: created.idToken, user: userView(user) };
  },
  async login(data) {
    assert(!data.email.endsWith(DEMO_DOMAIN), 401, "Email hoặc mật khẩu không đúng.");
    const signed = await identity.signInWithPassword(data.email, data.password);
    const token = await verifyToken(signed.idToken);
    return { token: signed.idToken, user: userView(await ensureProfile(token)) };
  },
  async demo(persona) {
    // Custom tokens need signing credentials; allowed only against the Auth emulator.
    assert(
      !!config.firebase.authEmulatorHost,
      403,
      "Đăng nhập DEMO với Firebase chỉ dùng được trên Auth emulator.",
    );
    const user = await demoUser(persona);
    const custom = await getAuth(firebaseApp()).createCustomToken(user.id);
    const signed = await identity.signInWithCustomToken(custom);
    return { token: signed.idToken, user: userView(user) };
  },
  async forgotPassword(email) {
    if (!email.endsWith(DEMO_DOMAIN)) await identity.sendPasswordReset(email);
    return RESET_SENT;
  },
  async changePassword(uid, input) {
    const auth = getAuth(firebaseApp());
    const account = await auth.getUser(uid);
    assert(account.email, 400, "Tài khoản này không đăng nhập bằng email và mật khẩu.");
    assert(!account.email!.endsWith(DEMO_DOMAIN), 403, "Không đổi mật khẩu tài khoản DEMO.");
    // Re-authenticate with the authoritative email and require the same UID.
    let reauth;
    try {
      reauth = await identity.signInWithPassword(account.email!, input.currentPassword);
    } catch (error) {
      if (error instanceof HttpError && error.code === "INVALID_CREDENTIALS")
        throw new HttpError(401, "Mật khẩu hiện tại chưa đúng.", "INVALID_CREDENTIALS");
      throw error;
    }
    assert(reauth.localId === uid, 401, "Mật khẩu hiện tại chưa đúng.", "INVALID_CREDENTIALS");
    assertNewPassword(input.currentPassword, input.newPassword);
    await auth.updateUser(uid, { password: input.newPassword });
    // Existing sessions (HTTP and sockets) stop working; the app signs in again.
    await auth.revokeRefreshTokens(uid);
    return PASSWORD_CHANGED;
  },
};

export const accounts = (): Accounts =>
  config.authProvider === "firebase" ? firebaseAccounts : legacyAccounts;
