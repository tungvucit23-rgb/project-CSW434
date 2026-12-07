import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { config } from "./config.js";
import { getAuth } from "firebase-admin/auth";
import { one } from "./db.js";
import { HttpError } from "./utils.js";
import { firebaseApp } from "./firebase/admin.js";
import { catalogue, groups, profiles, usesFirestoreCore } from "./repositories/index.js";
declare global {
  namespace Express {
    interface Request {
      userId: string;
    }
  }
}
export const userView = (u: any) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  avatarColor: u.avatar_color,
});
export function signToken(userId: string) {
  return jwt.sign({ sub: userId }, config.jwtSecret, {
    algorithm: "HS256",
    expiresIn: "7d",
    issuer: "di-chung",
    audience: "di-chung-app",
  });
}
export type VerifiedToken = { uid: string; email?: string; name?: string; expiresAt: number };

/**
 * Verify a Bearer token with the configured provider. Used by HTTP and Socket.io alike.
 * Firebase: signature, project, expiry, disabled account and revocation are all checked.
 * The caller's identity always comes from the verified token, never from the request body.
 */
export async function verifyToken(token: string): Promise<VerifiedToken> {
  if (!token) throw new HttpError(401, "Vui lòng đăng nhập lại.", "UNAUTHORIZED");
  if (config.authProvider === "legacy") {
    const payload = jwt.verify(token, config.jwtSecret, {
      algorithms: ["HS256"],
      issuer: "di-chung",
      audience: "di-chung-app",
    });
    if (typeof payload === "string" || typeof payload.sub !== "string")
      throw new HttpError(401, "Phiên đăng nhập không hợp lệ.");
    return { uid: payload.sub, expiresAt: (payload.exp ?? 0) * 1000 };
  }
  const decoded = await getAuth(firebaseApp()).verifyIdToken(token, true);
  return {
    uid: decoded.uid,
    email: decoded.email,
    name: typeof decoded.name === "string" ? decoded.name : undefined,
    expiresAt: decoded.exp * 1000,
  };
}

// UIDs whose profile row is known to exist; avoids a write on every request.
const knownProfiles = new Set<string>();
export async function ensureKnownProfile(token: VerifiedToken) {
  if (config.authProvider === "legacy" || knownProfiles.has(token.uid)) return;
  await profiles().ensure(token);
  if (knownProfiles.size > 10_000) knownProfiles.clear();
  knownProfiles.add(token.uid);
}

export async function auth(req: Request, _res: Response, next: NextFunction) {
  let token: VerifiedToken;
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new Error();
    token = await verifyToken(header.slice(7));
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (config.authProvider === 'firebase' && code && !['auth/argument-error','auth/invalid-id-token','auth/id-token-expired','auth/id-token-revoked','auth/user-disabled','auth/user-not-found'].includes(code))
      return next(new HttpError(503, 'Dịch vụ xác thực tạm thời không khả dụng.', 'AUTH_UNAVAILABLE'));
    return next(new HttpError(401, "Vui lòng đăng nhập lại.", "UNAUTHORIZED"));
  }
  try {
    // A Firebase user signed up through the client SDK gets a profile on first request.
    await ensureKnownProfile(token);
    req.userId = token.uid;
    next();
  } catch (error) {
    next(error);
  }
}
/**
 * Group row of an ACTIVE member (404 otherwise; 403 LEADER_REQUIRED when `leader`).
 * Returns the SQL row shape the planner, weather and discovery code consume; under `core`
 * the Firestore group is mapped to the same shape.
 */
export async function membership(
  groupId: string,
  userId: string,
  leader = false,
) {
  if (usesFirestoreCore()) {
    const g = await groups().getForMember(groupId, userId, leader);
    const city = (await catalogue().listCities()).find((c) => c.id === g.cityId);
    return {
      id: g.id,
      name: g.name,
      city_id: g.cityId,
      city_name: g.cityName,
      latitude: city?.latitude,
      longitude: city?.longitude,
      trip_date: g.tripDate,
      start_hour: g.startHour,
      end_hour: g.endHour,
      budget_per_person_vnd: g.budgetPerPersonVnd,
      invite_code: g.inviteCode,
      current_plan_id: g.currentPlanId,
      mode: g.mode,
      revision: g.revision,
      member_count: g.memberCount,
      role: g.role,
    } as any;
  }
  const row = await one<any>(
    `SELECT g.*,c.name AS city_name,c.latitude,c.longitude,m.role FROM groups g
 JOIN cities c ON c.id=g.city_id JOIN group_members m ON m.group_id=g.id AND m.status='ACTIVE'
 WHERE g.id=$1 AND m.user_id=$2`,
    [groupId, userId],
  );
  if (!row)
    throw new HttpError(404, "Không tìm thấy nhóm hoặc bạn không thuộc nhóm.");
  if (leader && row.role !== "LEADER")
    throw new HttpError(
      403,
      "Chỉ trưởng nhóm được thực hiện thao tác này.",
      "LEADER_REQUIRED",
    );
  return row;
}
