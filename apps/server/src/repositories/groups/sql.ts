import { randomBytes } from "node:crypto";
import { db, one } from "../../db.js";
import { membership, userView } from "../../auth.js";
import { groupView, recordActivity } from "../../store.js";
import { assert, dateOnly, HttpError, id, iso } from "../../utils.js";
import { decodeCursor, encodeCursor, ms, pageLimit } from "../paging.js";
import type { GroupsRepository, PreferencesDto } from "./types.js";

const INVITE_DAYS = 30;
const prefsView = (p: any): PreferencesDto => ({
  categories: Array.isArray(p?.categories) ? p.categories : [],
  environmentPreference: p?.environmentPreference || "ANY",
  travelStyles: p?.travelStyles || [],
});

/** Legacy PostgreSQL/PGlite implementation (logic moved unchanged from routes/groups.ts). */
export const sqlGroups: GroupsRepository = {
  kind: "sql",
  async listForUser(uid, page = {}) {
    const limit = pageLimit(page.limit);
    const after = decodeCursor(page.cursor);
    const rows = (
      await db.query(
        `SELECT g.*,c.name AS city_name,m.joined_at FROM groups g JOIN cities c ON c.id=g.city_id JOIN group_members m ON m.group_id=g.id
         WHERE m.user_id=$1 AND m.status='ACTIVE' AND ($2::timestamptz IS NULL OR (${ms('m.joined_at')},g.id) < ($2::timestamptz,$3::text))
         ORDER BY ${ms('m.joined_at')} DESC, g.id DESC LIMIT $4`,
        [uid, after?.t ?? null, after?.g ?? null, limit + 1],
      )
    ).rows;
    const pageRows = rows.slice(0, limit);
    const last = pageRows.at(-1);
    return {
      groups: await Promise.all(pageRows.map((g) => groupView(g, uid))),
      nextCursor: rows.length > limit && last ? encodeCursor(iso(last.joined_at), last.id) : null,
    };
  },
  async create(uid, body) {
    const gid = id(),
      code = randomBytes(4).toString("hex").toUpperCase();
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO groups(id,name,city_id,trip_date,start_hour,end_hour,budget_per_person_vnd,invite_code,invite_expires_at,mode) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [gid, body.name, body.cityId, body.tripDate, body.startHour, body.endHour, body.budgetPerPersonVnd, code,
          new Date(Date.now() + INVITE_DAYS * 86400000).toISOString(), body.mode || "LIVE"],
      );
      await tx.query("INSERT INTO group_members(group_id,user_id,role) VALUES($1,$2,'LEADER')", [gid, uid]);
    });
    return { group: await groupView(await one("SELECT * FROM groups WHERE id=$1", [gid]), uid), activity: null };
  },
  async joinByCode(uid, code) {
    const { g, joined } = await db.transaction(async tx => {
      const g = await one<any>("SELECT * FROM groups WHERE invite_code=$1 AND invite_expires_at>now() FOR UPDATE", [code], tx);
      assert(g, 404, "Mã mời không đúng hoặc đã hết hạn.");
      const member = await one("SELECT status FROM group_members WHERE group_id=$1 AND user_id=$2",[g.id,uid],tx);
      assert(member?.status !== 'LEFT',403,'Cần lời mời cá nhân mới để tham gia lại.');
      if (!member) await tx.query("INSERT INTO group_members(group_id,user_id,role) VALUES($1,$2,'MEMBER')",[g.id,uid]);
      await tx.query('DELETE FROM group_invitations WHERE group_id=$1 AND user_id=$2',[g.id,uid]);
      return { g, joined:!member };
    });
    const activity = joined
      ? await recordActivity(g.id, uid, "MEMBER_JOINED", "Một thành viên đã tham gia nhóm.")
      : null;
    return { group: await groupView(g, uid), joined, activity };
  },
  async getForMember(groupId, uid, leader = false) {
    return groupView(await membership(groupId, uid, leader), uid);
  },
  async members(groupId) {
    return (
      await db.query(
        "SELECT u.*,m.role FROM users u JOIN group_members m ON m.user_id=u.id WHERE m.group_id=$1 AND m.status=$2 ORDER BY m.joined_at,u.id",
        [groupId, "ACTIVE"],
      )
    ).rows.map((u) => ({ ...userView(u), role: u.role }));
  },
  async update(gid, uid, body) {
    await membership(gid, uid, true);
    const result = await db.transaction(async (tx) => {
      const before = await one<any>("SELECT * FROM groups WHERE id=$1 FOR UPDATE", [gid], tx);
      assert((body.startHour ?? before.start_hour) < (body.endHour ?? before.end_hour), 422, "Giờ kết thúc phải sau giờ bắt đầu.");
      if (
        (body.mode && body.mode !== before.mode) ||
        (body.budgetPerPersonVnd !== undefined && body.budgetPerPersonVnd !== before.budget_per_person_vnd) ||
        (body.tripDate !== undefined && body.tripDate !== dateOnly(before.trip_date)) ||
        (body.startHour !== undefined && body.startHour !== before.start_hour) ||
        (body.endHour !== undefined && body.endHour !== before.end_hour)
      ) {
        // Do not let a demo-approved plan silently become the basis of a live itinerary.
        await tx.query("UPDATE plans SET status='STALE' WHERE group_id=$1 AND status='VOTING'", [gid]);
      }
      const row = (
        await tx.query(
          `UPDATE groups SET name=COALESCE($1,name),budget_per_person_vnd=COALESCE($2,budget_per_person_vnd),mode=COALESCE($3,mode),
    current_plan_id=CASE WHEN $3::text IS NOT NULL AND $3<>mode THEN NULL ELSE current_plan_id END,trip_date=COALESCE($5::date,trip_date),start_hour=COALESCE($6,start_hour),end_hour=COALESCE($7,end_hour),revision=revision+1,updated_at=now() WHERE id=$4 RETURNING *`,
          [body.name || null, body.budgetPerPersonVnd ?? null, body.mode || null, gid, body.tripDate ?? null, body.startHour ?? null, body.endHour ?? null],
        )
      ).rows[0];
      const overwrite = body.expectedRevision !== undefined && body.expectedRevision !== before.revision;
      const activity = await recordActivity(
        gid, uid, "GROUP_EDITED",
        overwrite ? "Dữ liệu nhóm đã được ghi đè bởi chỉnh sửa đến sau." : "Thông tin nhóm đã được cập nhật.",
        before, row, tx,
      );
      return { row, activity };
    });
    return { group: await groupView(result.row, uid), activity: result.activity };
  },
  async getPreferences(gid, uid) {
    await membership(gid, uid);
    const row = await one<any>("SELECT preferences FROM group_members WHERE group_id=$1 AND user_id=$2", [gid, uid]);
    return prefsView(row.preferences);
  },
  async activePreferences(gid) {
    return (await db.query("SELECT preferences FROM group_members WHERE group_id=$1 AND status='ACTIVE' ORDER BY user_id", [gid])).rows.map((r) => prefsView(r.preferences));
  },
  async liveTripsToday() {
    return (
      await db.query(`SELECT g.id,g.trip_date,g.start_hour,g.end_hour,m.user_id FROM groups g JOIN group_members m ON m.group_id=g.id AND m.role='LEADER' AND m.status='ACTIVE'
    WHERE g.mode='LIVE' AND g.current_plan_id IS NOT NULL AND g.trip_date=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`)
    ).rows;
  },
  async setPreferences(gid, uid, body) {
    const group = await membership(gid, uid);
    const allowed = (await db.query("SELECT DISTINCT category FROM places WHERE city_id=$1", [group.city_id])).rows.map((p) => p.category);
    assert(body.categories.every((c) => allowed.includes(c)), 400, "Sở thích phải là loại địa điểm có trong thành phố.");
    const categories = [...new Set(body.categories)];
    const updated = await db.query(
      "UPDATE group_members SET preferences=preferences || $1::jsonb WHERE group_id=$2 AND user_id=$3 RETURNING preferences",
      [JSON.stringify({
        categories,
        ...(body.environmentPreference === undefined ? {} : { environmentPreference: body.environmentPreference }),
        ...(body.travelStyles === undefined ? {} : { travelStyles: body.travelStyles }),
      }), gid, uid],
    );
    if (!updated.rows[0]) throw new HttpError(404, "Không tìm thấy nhóm hoặc bạn không thuộc nhóm.");
    const activity = await recordActivity(gid, uid, "PREFERENCES_UPDATED", "Một thành viên đã cập nhật sở thích cho chuyến đi.");
    return { preferences: { ...prefsView(updated.rows[0].preferences), categories }, activity };
  },
};
