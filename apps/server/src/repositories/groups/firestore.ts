import { randomBytes } from "node:crypto";
import { FieldValue, Timestamp, type DocumentData, type Transaction } from "firebase-admin/firestore";
import { firestore } from "../../firebase/admin.js";
import { todayVN, assert, HttpError, id } from "../../utils.js";
import { col, queueEvent, SCHEMA_VERSION, toIso, uniqueKeyId, writeActivity } from "../firestore/common.js";
import { actorOf, usersByIds } from "../users/firestore.js";
import { decodeCursor, encodeCursor, pageLimit } from "../paging.js";
import type { GroupDto, GroupsRepository, MemberDto, PreferencesDto } from "./types.js";

/**
 * Firestore implementation of group management (Backend plan stage 4, Database plan §5).
 * Paths: groups/{gid}, groups/{gid}/members/{uid}, groups/{gid}/preferences/{uid},
 * uniqueKeys/INVITE_{sha256}, groups/{gid}/activity/{aid}, outbox/{eventId}.
 * Rule: every read happens before the first write; no network calls or socket emits
 * inside a transaction callback (it may be retried).
 */
const INVITE_DAYS = 30;
// Several people may join or edit one group at once; give contended transactions room to retry.
const TX = { maxAttempts: 10 };
const NOT_MEMBER = "Không tìm thấy nhóm hoặc bạn không thuộc nhóm.";
const groupRef = (gid: string) => col("groups").doc(gid);
const memberRef = (gid: string, uid: string) => col(`groups/${gid}/members`).doc(uid);
const prefsRef = (gid: string, uid: string) => col(`groups/${gid}/preferences`).doc(uid);
const inviteRef = (code: string) => col("uniqueKeys").doc(uniqueKeyId("INVITE", code));

const cityNames = new Map<string, string>();
async function cityName(cityId: string) {
  if (!cityNames.has(cityId)) {
    const snap = await col("cities").doc(cityId).get();
    cityNames.set(cityId, snap.exists ? String(snap.get("name")) : "");
  }
  return cityNames.get(cityId)!;
}

function toDto(gid: string, g: DocumentData, role: "LEADER" | "MEMBER", city: string): GroupDto {
  return {
    id: gid,
    name: g.name,
    cityId: g.cityId,
    cityName: city,
    tripDate: g.tripDate,
    startHour: g.startHour,
    endHour: g.endHour,
    budgetPerPersonVnd: g.budgetPerPersonVnd,
    inviteCode: g.inviteCode,
    currentPlanId: g.currentPlanId ?? null,
    memberCount: g.memberCount,
    role,
    mode: g.mode,
    revision: g.revision,
  };
}
const dto = async (gid: string, g: DocumentData, role: "LEADER" | "MEMBER") =>
  toDto(gid, g, role, await cityName(g.cityId));

const prefsView = (p: DocumentData | undefined): PreferencesDto => ({
  categories: Array.isArray(p?.categories) ? p!.categories : [],
  environmentPreference: p?.environmentPreference || "ANY",
  travelStyles: Array.isArray(p?.travelStyles) ? p!.travelStyles : [],
});
const defaultPrefs = (uid: string, now: Timestamp) => ({
  userId: uid,
  categories: [],
  environmentPreference: "ANY",
  travelStyles: [],
  updatedAt: now,
  schemaVersion: SCHEMA_VERSION,
});

/** Constraint fields snapshot into plans; changing them makes VOTING proposals STALE. */
const CONSTRAINTS = ["budgetPerPersonVnd", "mode", "tripDate", "startHour", "endHour"] as const;
const auditFields = (g: DocumentData) => ({
  name: g.name,
  cityId: g.cityId,
  tripDate: g.tripDate,
  startHour: g.startHour,
  endHour: g.endHour,
  budgetPerPersonVnd: g.budgetPerPersonVnd,
  mode: g.mode,
  currentPlanId: g.currentPlanId ?? null,
  revision: g.revision,
});

export async function activeMember(tx: Transaction, gid: string, uid: string, leader: boolean) {
  const [member, group] = await Promise.all([tx.get(memberRef(gid, uid)), tx.get(groupRef(gid))]);
  if (!member.exists || member.get("status") !== "ACTIVE" || !group.exists) throw new HttpError(404, NOT_MEMBER);
  if (leader && member.get("role") !== "LEADER")
    throw new HttpError(403, "Chỉ trưởng nhóm được thực hiện thao tác này.", "LEADER_REQUIRED");
  return { member, group };
}

export const firestoreGroups: GroupsRepository = {
  kind: "firestore",

  async listForUser(uid, page = {}) {
    const limit = pageLimit(page.limit);
    const after = decodeCursor(page.cursor);
    // Index I1 (collection group members): userId, status, joinedAt DESC, groupId DESC.
    let query = firestore()
      .collectionGroup("members")
      .where("userId", "==", uid)
      .where("status", "==", "ACTIVE")
      .orderBy("joinedAt", "desc")
      .orderBy("groupId", "desc")
      .limit(limit + 1);
    if (after) query = query.startAfter(Timestamp.fromDate(new Date(after.t)), after.g);
    const members = (await query.get()).docs;
    const pageDocs = members.slice(0, limit);
    const groups = pageDocs.length ? await firestore().getAll(...pageDocs.map((m) => groupRef(m.get("groupId")))) : [];
    const out: GroupDto[] = [];
    for (let i = 0; i < pageDocs.length; i++)
      if (groups[i].exists) out.push(await dto(groups[i].id, groups[i].data()!, pageDocs[i].get("role")));
    const last = pageDocs.at(-1);
    return {
      groups: out,
      nextCursor: members.length > limit && last ? encodeCursor(toIso(last.get("joinedAt"))!, last.get("groupId")) : null,
    };
  },

  async create(uid, input) {
    const users = await usersByIds([uid]);
    for (let attempt = 0; attempt < 5; attempt++) {
      const gid = id();
      const code = randomBytes(4).toString("hex").toUpperCase();
      try {
        return await firestore().runTransaction(async (tx) => {
          const [key, city] = await Promise.all([tx.get(inviteRef(code)), tx.get(col("cities").doc(input.cityId))]);
          if (key.exists) throw new InviteCollision();
          assert(city.exists, 400, "Thành phố không tồn tại.");
          const now = Timestamp.now();
          const group = {
            name: input.name,
            cityId: input.cityId,
            tripDate: input.tripDate,
            startHour: input.startHour,
            endHour: input.endHour,
            budgetPerPersonVnd: input.budgetPerPersonVnd,
            inviteCode: code,
            inviteExpiresAt: Timestamp.fromMillis(now.toMillis() + INVITE_DAYS * 86400000),
            currentPlanId: null,
            mode: input.mode || "LIVE",
            revision: 1,
            leaderId: uid,
            memberCount: 1,
            membershipRevision: 1,
            preferencesRevision: 0,
            nextPlanVersion: 1,
            createdAt: now,
            updatedAt: now,
            schemaVersion: SCHEMA_VERSION,
          };
          tx.create(groupRef(gid), group);
          tx.create(memberRef(gid, uid), { groupId: gid, userId: uid, role: "LEADER", status: "ACTIVE", joinedAt: now, updatedAt: now, schemaVersion: SCHEMA_VERSION });
          tx.create(prefsRef(gid, uid), defaultPrefs(uid, now));
          tx.create(inviteRef(code), { kind: "INVITE", targetPath: `groups/${gid}`, groupId: gid, expiresAt: group.inviteExpiresAt, createdAt: now, schemaVersion: SCHEMA_VERSION });
          const activity = writeActivity(tx, gid, { actor: actorOf(users.get(uid)), action: "GROUP_CREATED", message: `${users.get(uid)?.name ?? "Một thành viên"} đã tạo nhóm.`, entityType: "group", entityId: gid }, now);
          queueEvent(tx, { eventName: "group:updated", groupId: gid, entityId: gid }, now);
          queueEvent(tx, { eventName: "activity:created", groupId: gid, entityId: activity.id }, now);
          return { group: toDto(gid, group, "LEADER", String(city.get("name"))), activity };
        }, TX);
      } catch (error) {
        if (!(error instanceof InviteCollision)) throw error;
      }
    }
    throw new HttpError(503, "Không tạo được mã mời, vui lòng thử lại.");
  },

  async joinByCode(uid, code) {
    const users = await usersByIds([uid]);
    const result = await firestore().runTransaction(async (tx) => {
      const key = await tx.get(inviteRef(code));
      const now = Timestamp.now();
      const expired = !key.exists || (key.get("expiresAt") as Timestamp | null)?.toMillis()! <= now.toMillis();
      if (expired) throw new HttpError(404, "Mã mời không đúng hoặc đã hết hạn.");
      const gid = String(key.get("groupId"));
      const [group, member, prefs] = await Promise.all([tx.get(groupRef(gid)), tx.get(memberRef(gid, uid)), tx.get(prefsRef(gid, uid))]);
      // A rotated or expired code on the group itself is also refused (service check, not TTL).
      if (!group.exists || group.get("inviteCode") !== code || (group.get("inviteExpiresAt") as Timestamp).toMillis() <= now.toMillis())
        throw new HttpError(404, "Mã mời không đúng hoặc đã hết hạn.");
      assert(!member.exists || member.get('status') !== 'LEFT',403,'Cần lời mời cá nhân mới để tham gia lại.');
      if (member.exists && member.get("status") === "ACTIVE")
        return { gid, group: group.data()!, role: member.get("role"), joined: false, activity: null };
      // Rejoin keeps history; only the recorded leader may come back as LEADER (one leader invariant).
      const role = member.exists && member.get("role") === "LEADER" && group.get("leaderId") === uid ? "LEADER" : "MEMBER";
      if (member.exists) tx.update(memberRef(gid, uid), { status: "ACTIVE", role, joinedAt: now, updatedAt: now });
      else tx.create(memberRef(gid, uid), { groupId: gid, userId: uid, role, status: "ACTIVE", joinedAt: now, updatedAt: now, schemaVersion: SCHEMA_VERSION });
      tx.delete(groupRef(gid).collection('invitations').doc(uid));
      if (!prefs.exists) tx.create(prefsRef(gid, uid), defaultPrefs(uid, now));
      tx.update(groupRef(gid), { memberCount: FieldValue.increment(1), membershipRevision: FieldValue.increment(1), updatedAt: now });
      const activity = writeActivity(tx, gid, { actor: actorOf(users.get(uid)), action: "MEMBER_JOINED", message: `${users.get(uid)?.name ?? "Một thành viên"} đã tham gia nhóm.`, entityType: "member", entityId: uid }, now);
      queueEvent(tx, { eventName: "group:updated", groupId: gid, entityId: gid }, now);
      queueEvent(tx, { eventName: "activity:created", groupId: gid, entityId: activity.id }, now);
      const data = group.data()!;
      return { gid, group: { ...data, memberCount: data.memberCount + 1 }, role, joined: true, activity };
    }, TX);
    return { group: await dto(result.gid, result.group, result.role), joined: result.joined, activity: result.activity };
  },

  async getForMember(gid, uid, leader = false) {
    const [member, group] = await Promise.all([memberRef(gid, uid).get(), groupRef(gid).get()]);
    if (!member.exists || member.get("status") !== "ACTIVE" || !group.exists) throw new HttpError(404, NOT_MEMBER);
    if (leader && member.get("role") !== "LEADER")
      throw new HttpError(403, "Chỉ trưởng nhóm được thực hiện thao tác này.", "LEADER_REQUIRED");
    return dto(gid, group.data()!, member.get("role"));
  },

  async members(gid) {
    // A group has few members: read the subcollection once and sort in memory (no extra index).
    const docs = (await col(`groups/${gid}/members`).get()).docs
      .filter((m) => m.get("status") === "ACTIVE")
      .sort((a, b) => (a.get("joinedAt") as Timestamp).toMillis() - (b.get("joinedAt") as Timestamp).toMillis() || (a.id < b.id ? -1 : 1));
    const users = await usersByIds(docs.map((m) => m.id));
    return docs.map((m): MemberDto => ({ ...users.get(m.id)!, role: m.get("role") }));
  },

  async update(gid, uid, patch) {
    const users = await usersByIds([uid]);
    const result = await firestore().runTransaction(async (tx) => {
      const { member, group } = await activeMember(tx, gid, uid, true);
      const before = group.data()!;
      const after = { ...before };
      for (const k of ["name", ...CONSTRAINTS] as const) if (patch[k] !== undefined) (after as any)[k] = patch[k];
      assert(after.startHour < after.endHour, 422, "Giờ kết thúc phải sau giờ bắt đầu.");
      const constraintsChanged = CONSTRAINTS.some((k) => after[k] !== before[k]);
      // Reads before writes: competing proposals to mark STALE.
      const voting = constraintsChanged
        ? (await tx.get(col("plans").where("groupId", "==", gid).where("status", "==", "VOTING"))).docs
        : [];
      const now = Timestamp.now();
      // Mode change clears the official pointer so a DEMO plan never becomes the LIVE base (C21).
      if (after.mode !== before.mode) after.currentPlanId = null;
      after.revision = before.revision + 1;
      after.updatedAt = now;
      const { createdAt: _c, schemaVersion: _s, ...changes } = after;
      tx.update(group.ref, changes);
      for (const plan of voting) tx.update(plan.ref, { status: "STALE", updatedAt: now });
      const overwrite = patch.expectedRevision !== undefined && patch.expectedRevision !== before.revision;
      const activity = writeActivity(tx, gid, {
        actor: actorOf(users.get(uid)),
        action: "GROUP_EDITED",
        message: overwrite ? "Dữ liệu nhóm đã được ghi đè bởi chỉnh sửa đến sau." : "Thông tin nhóm đã được cập nhật.",
        entityType: "group",
        entityId: gid,
        before: auditFields(before),
        after: auditFields(after),
      }, now);
      queueEvent(tx, { eventName: "group:updated", groupId: gid, entityId: gid }, now);
      queueEvent(tx, { eventName: "activity:created", groupId: gid, entityId: activity.id }, now);
      for (const plan of voting) queueEvent(tx, { eventName: "plan:updated", groupId: gid, entityId: plan.id, payload: { planId: plan.id } }, now);
      return { group: after, role: member.get("role"), activity };
    }, TX);
    return { group: await dto(gid, result.group, result.role), activity: result.activity };
  },

  async getPreferences(gid, uid) {
    await this.getForMember(gid, uid);
    return prefsView((await prefsRef(gid, uid).get()).data());
  },

  async activePreferences(gid) {
    const members = await col(`groups/${gid}/members`).where("status", "==", "ACTIVE").get();
    const uids = members.docs.map((m) => m.id).sort();
    const prefs = uids.length ? await firestore().getAll(...uids.map((uid) => prefsRef(gid, uid))) : [];
    return prefs.map((p) => prefsView(p.data()));
  },

  async liveTripsToday() {
    // Two equality filters: served by single-field indexes, no composite index needed.
    const snap = await col("groups").where("mode", "==", "LIVE").where("tripDate", "==", todayVN()).get();
    return snap.docs
      .filter((g) => g.get("currentPlanId") && g.get("leaderId"))
      .map((g) => ({ id: g.id, trip_date: g.get("tripDate"), start_hour: g.get("startHour"), end_hour: g.get("endHour"), user_id: g.get("leaderId") }));
  },

  async setPreferences(gid, uid, patch) {
    const group = await this.getForMember(gid, uid);
    // Allowed values = real category names of the group's city (all records, as in SQL).
    const allowed = new Set((await col("places").where("cityId", "==", group.cityId).select("category").get()).docs.map((d) => d.get("category")));
    assert(patch.categories.every((c) => allowed.has(c)), 400, "Sở thích phải là loại địa điểm có trong thành phố.");
    const users = await usersByIds([uid]);
    return firestore().runTransaction(async (tx) => {
      await activeMember(tx, gid, uid, false);
      const current = await tx.get(prefsRef(gid, uid));
      const now = Timestamp.now();
      const next = {
        ...defaultPrefs(uid, now),
        ...(current.exists ? current.data() : {}),
        categories: [...new Set(patch.categories)],
        ...(patch.environmentPreference === undefined ? {} : { environmentPreference: patch.environmentPreference }),
        ...(patch.travelStyles === undefined ? {} : { travelStyles: patch.travelStyles }),
        updatedAt: now,
      };
      tx.set(prefsRef(gid, uid), next);
      tx.update(groupRef(gid), { preferencesRevision: FieldValue.increment(1), updatedAt: now });
      const activity = writeActivity(tx, gid, { actor: actorOf(users.get(uid)), action: "PREFERENCES_UPDATED", message: "Một thành viên đã cập nhật sở thích cho chuyến đi.", entityType: "preferences", entityId: uid }, now);
      queueEvent(tx, { eventName: "group:updated", groupId: gid, entityId: gid }, now);
      queueEvent(tx, { eventName: "activity:created", groupId: gid, entityId: activity.id }, now);
      return { preferences: prefsView(next), activity };
    }, TX);
  },
};

class InviteCollision extends Error {}
