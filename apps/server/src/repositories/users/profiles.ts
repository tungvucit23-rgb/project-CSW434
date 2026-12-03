import { Timestamp } from "firebase-admin/firestore";
import { db, one } from "../../db.js";
import { col } from "../firestore/common.js";
import { ensureProfile, type ProfileClaims } from "./sql.js";
import { ensureProfileFs, type UserDto } from "./firestore.js";

/**
 * User profiles (the `User` DTO). Credentials are not here: legacy passwords stay in
 * accounts.ts, Firebase credentials in Firebase Authentication. Under the `core` domain the
 * profile lives in Firestore users/{uid}, because group, plan and comment views read names
 * from there.
 */
export interface ProfilesRepository {
  readonly kind: "sql" | "firestore";
  /** Idempotent bootstrap for a verified identity. */
  ensure(claims: ProfileClaims): Promise<UserDto>;
  get(uid: string): Promise<UserDto | null>;
  update(uid: string, patch: { name: string; avatarColor?: string }): Promise<UserDto | null>;
  /** Email already belongs to a profile (registration refuses it, C11). */
  emailTaken(email: string): Promise<boolean>;
}

const fromRow = (u: any): UserDto => ({ id: u.id, name: u.name, email: u.email, avatarColor: u.avatar_color });

export const sqlProfiles: ProfilesRepository = {
  kind: "sql",
  async ensure(claims) {
    return fromRow(await ensureProfile(claims));
  },
  async get(uid) {
    const u = await one<any>("SELECT * FROM users WHERE id=$1", [uid]);
    return u ? fromRow(u) : null;
  },
  async update(uid, patch) {
    const row = (
      await db.query("UPDATE users SET name=$1,avatar_color=COALESCE($2,avatar_color),updated_at=now() WHERE id=$3 RETURNING *", [patch.name, patch.avatarColor || null, uid])
    ).rows[0];
    return row ? fromRow(row) : null;
  },
  async emailTaken(email) {
    return !!(await one("SELECT id FROM users WHERE email=$1", [email]));
  },
};

export const firestoreProfiles: ProfilesRepository = {
  kind: "firestore",
  ensure: ensureProfileFs,
  async get(uid) {
    const snap = await col("users").doc(uid).get();
    if (!snap.exists) return null;
    const u = snap.data()!;
    return { id: snap.id, name: u.name, email: u.email, avatarColor: u.avatarColor };
  },
  async update(uid, patch) {
    const ref = col("users").doc(uid);
    if (!(await ref.get()).exists) return null;
    await ref.update({ name: patch.name, ...(patch.avatarColor ? { avatarColor: patch.avatarColor } : {}), updatedAt: Timestamp.now() });
    return this.get(uid);
  },
  async emailTaken(email) {
    return !(await col("users").where("email", "==", email.toLowerCase().trim()).limit(1).get()).empty;
  },
};
