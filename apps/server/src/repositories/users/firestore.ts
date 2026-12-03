import { Timestamp } from "firebase-admin/firestore";
import { firestore } from "../../firebase/admin.js";
import { HttpError } from "../../utils.js";
import { col, SCHEMA_VERSION, type Actor } from "../firestore/common.js";
import type { ProfileClaims } from "./sql.js";

/** users/{uid}: profile only — credentials live in Firebase Authentication. */
export const DEFAULT_AVATAR = "#437A68";
export type UserDto = { id: string; name: string; email: string; avatarColor: string };
const view = (id: string, d: FirebaseFirestore.DocumentData): UserDto => ({
  id,
  name: d.name,
  email: d.email,
  avatarColor: d.avatarColor,
});
const displayName = (claims: ProfileClaims) => {
  const candidate = (claims.name || claims.email?.split("@")[0] || "").trim().slice(0, 80);
  return candidate.length >= 2 ? candidate : "Người dùng";
};

/** Idempotent bootstrap from a verified token (C23); a transaction makes concurrent first requests safe. */
export async function ensureProfileFs(claims: ProfileClaims): Promise<UserDto> {
  const ref = col("users").doc(claims.uid);
  return firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return view(snap.id, snap.data()!);
    if (!claims.email)
      throw new HttpError(401, "Tài khoản cần có email để dùng ứng dụng.", "UNAUTHORIZED");
    const now = Timestamp.now();
    const doc = {
      name: displayName(claims),
      email: claims.email.toLowerCase().trim(),
      avatarColor: DEFAULT_AVATAR,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
      schemaVersion: SCHEMA_VERSION,
    };
    tx.create(ref, doc);
    return view(claims.uid, doc);
  });
}

/** Batch profile lookup; a missing profile gets a neutral placeholder instead of failing the list. */
export async function usersByIds(uids: string[]): Promise<Map<string, UserDto>> {
  const unique = [...new Set(uids)];
  const out = new Map<string, UserDto>();
  for (let i = 0; i < unique.length; i += 300) {
    const refs = unique.slice(i, i + 300).map((u) => col("users").doc(u));
    for (const snap of refs.length ? await firestore().getAll(...refs) : [])
      out.set(snap.id, snap.exists ? view(snap.id, snap.data()!) : { id: snap.id, name: "Người dùng", email: "", avatarColor: DEFAULT_AVATAR });
  }
  return out;
}

export const actorOf = (u: UserDto | undefined): Actor =>
  u ? { id: u.id, name: u.name, avatarColor: u.avatarColor } : null;
