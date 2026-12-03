import { db, one, type Queryable } from "./db.js";
import { userView } from "./auth.js";
import { dateOnly, id, iso, json } from "./utils.js";
import { emitGroup, emitUser } from "./events.js";
export { placeView } from './places.js';
export const cityView = (c: any) => ({
  id: c.id,
  name: c.name,
  latitude: c.latitude,
  longitude: c.longitude,
  imageUrl: c.image_url,
});
export async function groupView(g: any, userId: string, q: Queryable = db) {
  const members = (
    await q.query(
      "SELECT user_id,role FROM group_members WHERE group_id=$1 AND status=$2",
      [g.id, "ACTIVE"],
    )
  ).rows;
  const city = g.city_name
    ? { name: g.city_name }
    : await one<any>("SELECT name FROM cities WHERE id=$1", [g.city_id], q);
  return {
    id: g.id,
    name: g.name,
    cityId: g.city_id,
    cityName: city?.name || "",
    tripDate: dateOnly(g.trip_date),
    startHour: g.start_hour,
    endHour: g.end_hour,
    budgetPerPersonVnd: g.budget_per_person_vnd,
    inviteCode: g.invite_code,
    currentPlanId: g.current_plan_id,
    memberCount: members.length,
    role: members.find((m) => m.user_id === userId)?.role || "MEMBER",
    mode: g.mode,
    revision: g.revision,
  };
}
export async function membersView(groupId: string) {
  return (
    await db.query(
      "SELECT u.*,m.role FROM users u JOIN group_members m ON m.user_id=u.id WHERE m.group_id=$1 AND m.status=$2 ORDER BY m.joined_at,u.id",
      [groupId, "ACTIVE"],
    )
  ).rows.map((u) => ({ ...userView(u), role: u.role }));
}
export async function wishlistRows(groupId: string, q: Queryable = db) {
  return (
    await q.query(
      "SELECT p.* FROM places p JOIN wishlist_items w ON w.place_id=p.id WHERE w.group_id=$1 ORDER BY date_trunc('milliseconds', w.created_at),w.place_id",
      [groupId],
    )
  ).rows;
}
export const commentView = (c: any) => ({
  id: c.id,
  groupId: c.group_id,
  userId: c.author_id,
  userName: c.user_name || c.name,
  avatarColor: c.avatar_color,
  placeId: c.place_id,
  planId: c.proposal_plan_id,
  content: c.content,
  createdAt: iso(c.created_at),
  editedAt: c.edited_at ? iso(c.edited_at) : null,
});
export const commentSelect = `SELECT c.*,u.name AS user_name,u.avatar_color FROM comments c JOIN users u ON u.id=c.author_id`;
export const alertView = (a: any) => ({
  id: a.id,
  groupId: a.group_id,
  message: a.message,
  demo: !!a.demo_run_id,
  planId: a.proposal_plan_id,
  createdAt: iso(a.created_at),
  status: a.status,
});
export const notificationView = (n: any) => ({
  id: n.id,
  groupId: n.group_id,
  title: n.title,
  message: n.message,
  type: n.type,
  readAt: n.read_at ? iso(n.read_at) : null,
  createdAt: iso(n.created_at),
  planId: n.plan_id,
});
export async function recordActivity(
  groupId: string,
  actorId: string | null,
  action: string,
  message: string,
  before?: any,
  after?: any,
  q: Queryable = db,
) {
  const row = (
    await q.query(
      `INSERT INTO activity_logs(id,group_id,actor_id,action,message,before_data,after_data) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) RETURNING *`,
      [
        id(),
        groupId,
        actorId,
        action,
        message,
        before ? json(before) : null,
        after ? json(after) : null,
      ],
    )
  ).rows[0];
  const withActor = await one<any>(`${activitySelect} WHERE a.id=$1`, [row.id], q);
  return { groupId, ...activityView(withActor) };
}
/** Activity rows joined with the actor's current name and avatar colour (null for system entries). */
export const activitySelect = `SELECT a.*,u.name AS actor_name,u.avatar_color AS actor_avatar_color FROM activity_logs a LEFT JOIN users u ON u.id=a.actor_id`;
export const activityView = (a: any) => ({
  id: a.id,
  action: a.action,
  message: a.message,
  createdAt: iso(a.created_at),
  actor: a.actor_id
    ? { id: a.actor_id, name: a.actor_name, avatarColor: a.actor_avatar_color }
    : null,
});
export async function notifyGroup(
  groupId: string,
  title: string,
  message: string,
  type: string,
  planId: string | null = null,
  alertId: string | null = null,
) {
  const notifications = await db.transaction(async (tx) => {
    const members = (
      await tx.query(
        "SELECT user_id FROM group_members WHERE group_id=$1 AND status=$2",
        [groupId, "ACTIVE"],
      )
    ).rows;
    const out: any[] = [];
    for (const m of members) {
      const row = (
        await tx.query(
          "INSERT INTO notifications(id,user_id,group_id,title,message,type,plan_id,alert_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
          [id(), m.user_id, groupId, title, message, type, planId, alertId],
        )
      ).rows[0];
      out.push(row);
    }
    return out;
  });
  for (const n of notifications)
    emitUser(n.user_id, "notification:created", notificationView(n));
}
export async function activity(
  groupId: string,
  actorId: string | null,
  action: string,
  message: string,
  before?: any,
  after?: any,
) {
  const item = await recordActivity(
    groupId,
    actorId,
    action,
    message,
    before,
    after,
  );
  emitGroup(groupId, "activity:created", item);
  return item;
}
