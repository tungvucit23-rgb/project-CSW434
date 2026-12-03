import { randomUUID } from "node:crypto";
import { FieldPath, Timestamp, type DocumentData, type Query } from "firebase-admin/firestore";
import { firestore } from "../../firebase/admin.js";
import { placeView } from "../../places.js";
import { assert, HttpError } from "../../utils.js";
import { placeDocToRow } from "../catalogue/mapping.js";
import { col, queueEvent, SCHEMA_VERSION, toIso, writeActivity } from "../firestore/common.js";
import { activeMember, firestoreGroups } from "../groups/firestore.js";
import { actorOf, usersByIds } from "../users/firestore.js";
import { decodeCursor, encodeCursor, pageLimit } from "../paging.js";
import { snippet } from "./sql.js";
import { PAGE, type ActivityDto, type CollaborationRepository, type CommentDto, type CommentTarget, type NotificationDto, type Paged, type PageRequest, type WishlistItemDto } from "./types.js";

/**
 * Firestore implementation of collaboration (Backend plan stage 5).
 * Paths: groups/{gid}/wishlist/{placeId}, comments/{cid}, groups/{gid}/activity/{aid},
 * users/{uid}/notifications/{nid}. Every mutation queues its Socket.io event in the outbox
 * inside the same transaction; the publisher (realtime/outbox.ts) emits after commit.
 */
const TX = { maxAttempts: 10 };
const wishRef = (gid: string, placeId: string) => col(`groups/${gid}/wishlist`).doc(placeId);
const placeRef = (id: string) => col("places").doc(id);
const commentRef = (id: string) => col("comments").doc(id);
const notifRef = (uid: string, id: string) => col(`users/${uid}/notifications`).doc(id);

async function wishlistEntries(gid: string) {
  const wishes = (await col(`groups/${gid}/wishlist`).orderBy("createdAt").orderBy(FieldPath.documentId()).get()).docs;
  const places = wishes.length ? await firestore().getAll(...wishes.map((w) => placeRef(w.id))) : [];
  return wishes.flatMap((w, i) => (places[i].exists ? [{ row: placeDocToRow(places[i].id, places[i].data()!), note: String(w.get("note") ?? "") }] : []));
}
async function wishlistView(gid: string): Promise<WishlistItemDto[]> {
  return (await wishlistEntries(gid)).map((e) => ({ ...placeView(e.row), note: e.note }));
}

/** Keyset page over (timestamp field, document ID). Timestamps are written with millisecond precision. */
async function page<T>(base: Query, field: string, desc: boolean, request: PageRequest, fallback: number, map: (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => Promise<T[]>): Promise<Paged<T>> {
  const limit = pageLimit(request.limit, fallback, fallback);
  const after = decodeCursor(request.cursor);
  const dir = desc ? "desc" : "asc";
  let q = base.orderBy(field, dir).orderBy(FieldPath.documentId(), dir).limit(limit + 1);
  if (after) q = q.startAfter(Timestamp.fromDate(new Date(after.t)), after.g);
  const docs = (await q.get()).docs;
  const pageDocs = docs.slice(0, limit);
  const last = pageDocs.at(-1);
  return {
    items: await map(pageDocs),
    nextCursor: docs.length > limit && last ? encodeCursor(toIso(last.get(field))!, last.id) : null,
  };
}

const commentDto = (id: string, c: DocumentData, user: { name: string; avatarColor: string } | undefined): CommentDto => ({
  id,
  groupId: c.groupId,
  userId: c.userId,
  userName: user?.name ?? "Người dùng",
  avatarColor: user?.avatarColor ?? "#437A68",
  placeId: c.placeId ?? null,
  planId: c.planId ?? null,
  content: c.content,
  createdAt: toIso(c.createdAt)!,
  editedAt: toIso(c.editedAt),
});
async function commentsDto(docs: FirebaseFirestore.DocumentSnapshot[]) {
  const users = await usersByIds(docs.map((d) => d.get("userId")));
  return docs.map((d) => commentDto(d.id, d.data()!, users.get(d.get("userId"))));
}
export const notificationDto = (id: string, n: DocumentData): NotificationDto => ({
  id,
  groupId: n.groupId ?? null,
  title: n.title,
  message: n.message,
  type: n.type,
  readAt: toIso(n.readAt),
  createdAt: toIso(n.createdAt)!,
  planId: n.planId ?? null,
});
/** Plans arrive in stage 8; until then a plan target is checked by document and group only. */
async function placeInGroupPlans(gid: string, placeId: string) {
  const plans = (await col("plans").where("groupId", "==", gid).get()).docs;
  return plans.some((p) => (p.get("items") as any[] | undefined)?.some((i) => i?.placeId === placeId));
}
async function subject(target: CommentTarget) {
  if (target.placeId) return `về ${(await placeRef(target.placeId).get()).get("name") ?? "một địa điểm"}`;
  const plan = await col("plans").doc(target.planId!).get();
  return plan.exists ? `về phương án ${plan.get("version")}` : "về một phương án";
}

export const firestoreCollaboration: CollaborationRepository = {
  kind: "firestore",

  async wishlist(gid, uid) {
    await firestoreGroups.getForMember(gid, uid);
    return wishlistView(gid);
  },

  async wishlistPlaceRows(gid) {
    return (await wishlistEntries(gid)).map((e) => e.row);
  },

  async addToWishlist(gid, uid, placeId) {
    const users = await usersByIds([uid]);
    const activity = await firestore().runTransaction(async (tx) => {
      const { group } = await activeMember(tx, gid, uid, false);
      const [place, wish] = await Promise.all([tx.get(placeRef(placeId)), tx.get(wishRef(gid, placeId))]);
      assert(place.exists && place.get("cityId") === group.get("cityId"), 400, "Địa điểm phải thuộc thành phố của nhóm.");
      if (wish.exists) return null; // idempotent: no change, no log
      const now = Timestamp.now();
      tx.create(wishRef(gid, placeId), { placeId, addedBy: uid, note: "", createdAt: now, schemaVersion: SCHEMA_VERSION });
      const user = users.get(uid);
      const entry = writeActivity(tx, gid, { actor: actorOf(user), action: "WISHLIST_ADDED", message: `${user?.name ?? "Một thành viên"} đã thêm ${place.get("name")} vào danh sách muốn đi.`, entityType: "wishlist", entityId: placeId, after: { placeId } }, now);
      queueEvent(tx, { eventName: "wishlist:updated", groupId: gid, entityId: placeId }, now);
      queueEvent(tx, { eventName: "activity:created", groupId: gid, entityId: entry.id }, now);
      return entry;
    }, TX);
    return { wishlist: await wishlistView(gid), activity };
  },

  async removeFromWishlist(gid, uid, placeId) {
    const users = await usersByIds([uid]);
    const activity = await firestore().runTransaction(async (tx) => {
      await activeMember(tx, gid, uid, false);
      const [wish, place] = await Promise.all([tx.get(wishRef(gid, placeId)), tx.get(placeRef(placeId))]);
      if (!wish.exists) return null; // removing twice changes nothing; plans keep their history
      const now = Timestamp.now();
      tx.delete(wishRef(gid, placeId));
      const user = users.get(uid);
      const entry = writeActivity(tx, gid, { actor: actorOf(user), action: "WISHLIST_REMOVED", message: `${user?.name ?? "Một thành viên"} đã bỏ ${place.get("name") ?? placeId} khỏi danh sách muốn đi.`, entityType: "wishlist", entityId: placeId, before: { placeId } }, now);
      queueEvent(tx, { eventName: "wishlist:updated", groupId: gid, entityId: placeId }, now);
      queueEvent(tx, { eventName: "activity:created", groupId: gid, entityId: entry.id }, now);
      return entry;
    }, TX);
    return { wishlist: await wishlistView(gid), activity };
  },

  async setWishlistNote(gid, uid, placeId, note) {
    await firestore().runTransaction(async (tx) => {
      await activeMember(tx, gid, uid, false);
      const wish = await tx.get(wishRef(gid, placeId));
      assert(wish.exists, 404, "Địa điểm chưa có trong danh sách muốn đi của nhóm.");
      const now = Timestamp.now();
      tx.update(wish.ref, { note });
      queueEvent(tx, { eventName: "wishlist:updated", groupId: gid, entityId: placeId }, now);
    }, TX);
    return wishlistView(gid);
  },

  async validateCommentTarget(gid, uid, target) {
    const group = await firestoreGroups.getForMember(gid, uid);
    assert(Number(!!target.placeId) + Number(!!target.planId) === 1, 400, "Bình luận phải gắn với đúng một địa điểm hoặc phương án.");
    if (target.placeId) {
      const place = await placeRef(target.placeId).get();
      const inGroup =
        place.exists &&
        place.get("cityId") === group.cityId &&
        ((await wishRef(gid, target.placeId).get()).exists || (await placeInGroupPlans(gid, target.placeId)));
      assert(inGroup, 404, "Địa điểm chưa thuộc danh sách hoặc lịch của nhóm.");
    }
    if (target.planId) {
      const plan = await col("plans").doc(target.planId).get();
      assert(plan.exists && plan.get("groupId") === gid, 404, "Phương án không thuộc nhóm.");
    }
  },

  async listComments(gid, uid, target, request = {}) {
    await this.validateCommentTarget(gid, uid, target);
    // Indexes I6a / I6b: groupId, placeId|planId, deletedAt, createdAt (+ document ID).
    const base = col("comments")
      .where("groupId", "==", gid)
      .where(target.placeId ? "placeId" : "planId", "==", target.placeId ?? target.planId)
      .where("deletedAt", "==", null);
    return page(base, "createdAt", false, request, PAGE.comments, commentsDto);
  },

  async createComment(gid, uid, target, content) {
    await this.validateCommentTarget(gid, uid, target);
    const [users, about] = await Promise.all([usersByIds([uid]), subject(target)]);
    const cid = randomUUID();
    const result = await firestore().runTransaction(async (tx) => {
      await activeMember(tx, gid, uid, false);
      const now = Timestamp.now();
      const doc = { groupId: gid, userId: uid, placeId: target.placeId ?? null, planId: target.planId ?? null, content, createdAt: now, editedAt: null, deletedAt: null, schemaVersion: SCHEMA_VERSION };
      tx.create(commentRef(cid), doc);
      const user = users.get(uid);
      const entry = writeActivity(tx, gid, { actor: actorOf(user), action: "COMMENT_CREATED", message: `${user?.name ?? "Một thành viên"} đã bình luận ${about}: “${snippet(content)}”`, entityType: "comment", entityId: cid, after: { commentId: cid, placeId: doc.placeId, planId: doc.planId } }, now);
      queueEvent(tx, { eventName: "comment:created", groupId: gid, entityId: cid, payload: { id: cid, placeId: doc.placeId, planId: doc.planId } }, now);
      queueEvent(tx, { eventName: "activity:created", groupId: gid, entityId: entry.id }, now);
      return { comment: commentDto(cid, doc, user), activity: entry };
    }, TX);
    return result;
  },

  async updateComment(cid, uid, content) {
    const snap = await firestore().runTransaction(async (tx) => {
      const c = await tx.get(commentRef(cid));
      if (!c.exists || c.get("deletedAt") !== null) throw new HttpError(404, "Bình luận không tồn tại.");
      await activeMember(tx, c.get("groupId"), uid, false);
      assert(c.get("userId") === uid, 403, "Chỉ tác giả được sửa bình luận.");
      const now = Timestamp.now();
      tx.update(c.ref, { content, editedAt: now });
      queueEvent(tx, { eventName: "comment:updated", groupId: c.get("groupId"), entityId: cid, payload: { id: cid } }, now);
      return { ...c.data()!, content, editedAt: now } as DocumentData;
    }, TX);
    const users = await usersByIds([snap.userId]);
    return commentDto(cid, snap, users.get(snap.userId));
  },

  async deleteComment(cid, uid) {
    return firestore().runTransaction(async (tx) => {
      const c = await tx.get(commentRef(cid));
      if (!c.exists || c.get("deletedAt") !== null) throw new HttpError(404, "Bình luận không tồn tại.");
      const gid = c.get("groupId");
      await activeMember(tx, gid, uid, false);
      assert(c.get("userId") === uid, 403, "Chỉ tác giả được xóa bình luận.");
      const now = Timestamp.now();
      tx.update(c.ref, { deletedAt: now }); // soft delete keeps the thread history
      queueEvent(tx, { eventName: "comment:deleted", groupId: gid, entityId: cid, payload: { id: cid } }, now);
      return { id: cid, groupId: gid };
    }, TX);
  },

  async listActivity(gid, uid, request = {}) {
    await firestoreGroups.getForMember(gid, uid);
    return page(col(`groups/${gid}/activity`), "createdAt", true, request, PAGE.activity, async (docs) => {
      const users = await usersByIds(docs.map((d) => d.get("actorId")).filter(Boolean));
      return docs.map((d): ActivityDto => ({
        id: d.id,
        action: d.get("action"),
        message: d.get("message"),
        createdAt: toIso(d.get("createdAt"))!,
        actor: d.get("actorId") ? actorOf(users.get(d.get("actorId"))) : null,
      }));
    });
  },

  async listNotifications(uid, request = {}) {
    return page(col(`users/${uid}/notifications`), "createdAt", true, request, PAGE.notifications, async (docs) =>
      docs.map((d) => notificationDto(d.id, d.data())),
    );
  },

  async markNotificationRead(uid, nid) {
    return firestore().runTransaction(async (tx) => {
      const n = await tx.get(notifRef(uid, nid));
      if (!n.exists) throw new HttpError(404, "Không tìm thấy thông báo.");
      if (n.get("readAt")) return notificationDto(n.id, n.data()!); // idempotent
      const readAt = Timestamp.now();
      tx.update(n.ref, { readAt });
      return notificationDto(n.id, { ...n.data()!, readAt });
    }, TX);
  },
};

/**
 * Fan-out of a group notification (used by weather alerts and voting once they move to
 * Firestore). One notification per ACTIVE member plus one personal outbox event each;
 * the notification exists before its event is published.
 */
export async function notifyGroupFs(gid: string, n: { title: string; message: string; type: string; planId?: string | null; alertId?: string | null }) {
  return firestore().runTransaction(async (tx) => {
    const members = (await tx.get(col(`groups/${gid}/members`).where("status", "==", "ACTIVE"))).docs;
    const now = Timestamp.now();
    return members.map((m) => {
      const id = randomUUID();
      const doc = { userId: m.id, groupId: gid, title: n.title, message: n.message, type: n.type, planId: n.planId ?? null, alertId: n.alertId ?? null, payload: {}, readAt: null, createdAt: now, schemaVersion: SCHEMA_VERSION };
      tx.create(notifRef(m.id, id), doc);
      queueEvent(tx, { eventName: "notification:created", userId: m.id, groupId: gid, entityId: id, payload: { id } }, now);
      return { userId: m.id, ...notificationDto(id, doc) };
    });
  }, TX);
}

/** A standalone activity entry with its event (e.g. "proposal unavailable" after a rain alert). */
export async function recordActivityFs(gid: string, actorId: string | null, action: string, message: string) {
  const users = actorId ? await usersByIds([actorId]) : new Map();
  return firestore().runTransaction(async (tx) => {
    const now = Timestamp.now();
    const activity = writeActivity(tx, gid, { actor: actorOf(actorId ? users.get(actorId) : undefined), action, message }, now);
    queueEvent(tx, { eventName: "activity:created", groupId: gid, entityId: activity.id }, now);
    return activity;
  });
}
