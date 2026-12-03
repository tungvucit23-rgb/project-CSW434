import { db, one } from "../../db.js";
import { HttpError } from "../../utils.js";

/**
 * Marks a profile whose credentials live in Firebase Authentication. It is not a valid
 * `salt:hex` scrypt value, so the legacy password login can never match it.
 */
export const FIREBASE_MANAGED = "!firebase";

export type ProfileClaims = { uid: string; email?: string; name?: string };

const displayName = (claims: ProfileClaims) => {
  const candidate = (claims.name || claims.email?.split("@")[0] || "").trim().slice(0, 80);
  return candidate.length >= 2 ? candidate : "Người dùng";
};

/**
 * Idempotent profile bootstrap for a verified Firebase identity (C23). Auth account and
 * profile cannot be written in one transaction, so this is safe to call on every login.
 * Never merges with a different legacy account that owns the same email (C11).
 */
export async function ensureProfile(claims: ProfileClaims) {
  const existing = await one<any>("SELECT * FROM users WHERE id=$1", [claims.uid]);
  if (existing) return existing;
  if (!claims.email)
    throw new HttpError(401, "Tài khoản cần có email để dùng ứng dụng.", "UNAUTHORIZED");
  const email = claims.email.toLowerCase().trim();
  try {
    const inserted = (
      await db.query(
        "INSERT INTO users(id,name,email,password_hash) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING RETURNING *",
        [claims.uid, displayName(claims), email, FIREBASE_MANAGED],
      )
    ).rows[0];
    return inserted || (await one<any>("SELECT * FROM users WHERE id=$1", [claims.uid]));
  } catch (error: any) {
    if (error?.code === "23505")
      throw new HttpError(
        409,
        "Email này thuộc một tài khoản cũ chưa được chuyển sang Firebase; cần đối soát trước khi đăng nhập.",
        "ACCOUNT_CONFLICT",
      );
    throw error;
  }
}

export async function setProfileName(uid: string, name: string) {
  return (
    await db.query("UPDATE users SET name=$1,updated_at=now() WHERE id=$2 RETURNING *", [name, uid])
  ).rows[0];
}
