import { db, one } from "../../db.js";
import { membership } from "../../auth.js";
import { activitySelect, activityView, commentSelect, commentView, notificationView, placeView, recordActivity, wishlistRows } from "../../store.js";
import { assert, id } from "../../utils.js";
import { decodeCursor, encodeCursor, ms, pageLimit } from "../paging.js";
import { PAGE, type CollaborationRepository, type CommentTarget } from "./types.js";

const actorName = async (userId: string) =>
  (await one<any>("SELECT name FROM users WHERE id=$1", [userId]))?.name ?? "Một thành viên";
/** Short quote for the activity feed; the full comment stays in the comment thread. */
export const snippet = (text: string, max = 80) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};
async function commentSubject(target: CommentTarget) {
  if (target.placeId) {
    const place = await one<any>("SELECT name FROM places WHERE id=$1", [target.placeId]);
    return `về ${place?.name ?? "một địa điểm"}`;
  }
  const plan = await one<any>("SELECT version_no FROM plans WHERE id=$1", [target.planId]);
  return plan ? `về phương án ${plan.version_no}` : "về một phương án";
}
async function wishlistView(gid: string) {
  return (
    await db.query(
      "SELECT p.*,w.note AS wishlist_note FROM places p JOIN wishlist_items w ON w.place_id=p.id WHERE w.group_id=$1 ORDER BY date_trunc('milliseconds', w.created_at),w.place_id",
      [gid],
    )
  ).rows.map((p) => ({ ...placeView(p), note: p.wishlist_note ?? "" }));
}
/** Keyset paging over (created_at, id); `desc` lists newest first. */
function keyset(cursor: string | undefined, desc: boolean) {
  const after = decodeCursor(cursor);
  return { t: after?.t ?? null, id: after?.g ?? null, op: desc ? "<" : ">", dir: desc ? "DESC" : "ASC" };
}
function paged<T extends { id: string; createdAt: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null };
}

/** Legacy PostgreSQL/PGlite implementation (logic moved from routes/collaboration.ts). */
export const sqlCollaboration: CollaborationRepository = {
  kind: "sql",
  async wishlist(gid, uid) {
    await membership(gid, uid);
    return wishlistView(gid);
  },
  async wishlistPlaceRows(gid) {
    return wishlistRows(gid);
  },
  async addToWishlist(gid, uid, placeId) {
    const g = await membership(gid, uid);
    const p = await one<any>("SELECT * FROM places WHERE id=$1", [placeId]);
    assert(p && p.city_id === g.city_id, 400, "Địa điểm phải thuộc thành phố của nhóm.");
    const added = (
      await db.query(
        "INSERT INTO wishlist_items(id,group_id,place_id,added_by) VALUES($1,$2,$3,$4) ON CONFLICT(group_id,place_id) DO NOTHING RETURNING id",
        [id(), gid, placeId, uid],
      )
    ).rows.length > 0;
    // Only a real change is logged; adding an existing place again is idempotent.
    const activity = added
      ? await recordActivity(gid, uid, "WISHLIST_ADDED", `${await actorName(uid)} đã thêm ${p.name} vào danh sách muốn đi.`, null, { placeId })
      : null;
    return { wishlist: await wishlistView(gid), activity };
  },
  async removeFromWishlist(gid, uid, placeId) {
    await membership(gid, uid);
    const removed = (
      await db.query("DELETE FROM wishlist_items WHERE group_id=$1 AND place_id=$2 RETURNING place_id", [gid, placeId])
    ).rows.length > 0;
    let activity = null;
    if (removed) {
      const place = await one<any>("SELECT name FROM places WHERE id=$1", [placeId]);
      activity = await recordActivity(gid, uid, "WISHLIST_REMOVED", `${await actorName(uid)} đã bỏ ${place?.name ?? placeId} khỏi danh sách muốn đi.`, { placeId }, null);
    }
    return { wishlist: await wishlistView(gid), activity };
  },
  async setWishlistNote(gid, uid, placeId, note) {
    await membership(gid, uid);
    const row = await one("UPDATE wishlist_items SET note=$1 WHERE group_id=$2 AND place_id=$3 RETURNING id", [note, gid, placeId]);
    assert(row, 404, "Địa điểm chưa có trong danh sách muốn đi của nhóm.");
    return wishlistView(gid);
  },
  async validateCommentTarget(groupId, userId, target) {
    const g = await membership(groupId, userId);
    assert(Number(!!target.placeId) + Number(!!target.planId) === 1, 400, "Bình luận phải gắn với đúng một địa điểm hoặc phương án.");
    if (target.placeId) {
      const place = await one("SELECT id FROM places WHERE id=$1 AND city_id=$2", [target.placeId, g.city_id]);
      assert(place, 404, "Địa điểm không thuộc thành phố của nhóm.");
    }
    if (target.planId)
      assert(await one("SELECT id FROM plans WHERE id=$1 AND group_id=$2", [target.planId, groupId]), 404, "Phương án không thuộc nhóm.");
  },
  async listComments(gid, uid, target, page = {}) {
    await this.validateCommentTarget(gid, uid, target);
    const limit = pageLimit(page.limit, PAGE.comments, PAGE.comments);
    const k = keyset(page.cursor, false);
    const rows = (
      await db.query(
        `${commentSelect} WHERE c.group_id=$1 AND c.deleted_at IS NULL AND (($2::text IS NOT NULL AND c.place_id=$2) OR ($3::text IS NOT NULL AND c.proposal_plan_id=$3))
         AND ($4::timestamptz IS NULL OR (${ms('c.created_at')},c.id) ${k.op} ($4::timestamptz,$5::text)) ORDER BY ${ms('c.created_at')} ${k.dir},c.id ${k.dir} LIMIT $6`,
        [gid, target.placeId || null, target.planId || null, k.t, k.id, limit + 1],
      )
    ).rows.map(commentView);
    return paged(rows, limit);
  },
  async createComment(gid, uid, target, content) {
    await this.validateCommentTarget(gid, uid, target);
    const cid = id();
    await db.query(
      "INSERT INTO comments(id,group_id,author_id,place_id,proposal_plan_id,content) VALUES($1,$2,$3,$4,$5,$6)",
      [cid, gid, uid, target.placeId || null, target.planId || null, content],
    );
    const comment = commentView(await one(`${commentSelect} WHERE c.id=$1`, [cid]));
    const activity = await recordActivity(
      gid, uid, "COMMENT_CREATED",
      `${comment.userName} đã bình luận ${await commentSubject(target)}: “${snippet(content)}”`,
      null, { commentId: cid, placeId: target.placeId || null, planId: target.planId || null },
    );
    return { comment, activity };
  },
  async updateComment(cid, uid, content) {
    const c = await one<any>("SELECT * FROM comments WHERE id=$1 AND deleted_at IS NULL", [cid]);
    assert(c, 404, "Bình luận không tồn tại.");
    await membership(c.group_id, uid);
    assert(c.author_id === uid, 403, "Chỉ tác giả được sửa bình luận.");
    await db.query("UPDATE comments SET content=$1,edited_at=now() WHERE id=$2", [content, cid]);
    return commentView(await one(`${commentSelect} WHERE c.id=$1`, [cid]));
  },
  async deleteComment(cid, uid) {
    const c = await one<any>("SELECT * FROM comments WHERE id=$1 AND deleted_at IS NULL", [cid]);
    assert(c, 404, "Bình luận không tồn tại.");
    await membership(c.group_id, uid);
    assert(c.author_id === uid, 403, "Chỉ tác giả được xóa bình luận.");
    await db.query("UPDATE comments SET deleted_at=now() WHERE id=$1", [cid]);
    return { id: cid, groupId: c.group_id };
  },
  async listActivity(gid, uid, page = {}) {
    await membership(gid, uid);
    const limit = pageLimit(page.limit, PAGE.activity, PAGE.activity);
    const k = keyset(page.cursor, true);
    const rows = (
      await db.query(
        `${activitySelect} WHERE a.group_id=$1 AND ($2::timestamptz IS NULL OR (${ms('a.created_at')},a.id) ${k.op} ($2::timestamptz,$3::text)) ORDER BY ${ms('a.created_at')} ${k.dir},a.id ${k.dir} LIMIT $4`,
        [gid, k.t, k.id, limit + 1],
      )
    ).rows.map(activityView);
    return paged(rows, limit);
  },
  async listNotifications(uid, page = {}) {
    const limit = pageLimit(page.limit, PAGE.notifications, PAGE.notifications);
    const k = keyset(page.cursor, true);
    const rows = (
      await db.query(
        `SELECT * FROM notifications n WHERE user_id=$1 AND (group_id IS NULL OR EXISTS (SELECT 1 FROM group_members m WHERE m.group_id=n.group_id AND m.user_id=$1 AND m.status='ACTIVE')) AND ($2::timestamptz IS NULL OR (${ms('created_at')},id) ${k.op} ($2::timestamptz,$3::text)) ORDER BY ${ms('created_at')} ${k.dir},id ${k.dir} LIMIT $4`,
        [uid, k.t, k.id, limit + 1],
      )
    ).rows.map(notificationView);
    return paged(rows, limit);
  },
  async markNotificationRead(uid, nid) {
    const row = (
      await db.query("UPDATE notifications n SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2 AND (group_id IS NULL OR EXISTS (SELECT 1 FROM group_members m WHERE m.group_id=n.group_id AND m.user_id=$2 AND m.status='ACTIVE')) RETURNING *", [nid, uid])
    ).rows[0];
    assert(row, 404, "Không tìm thấy thông báo.");
    return notificationView(row);
  },
};
