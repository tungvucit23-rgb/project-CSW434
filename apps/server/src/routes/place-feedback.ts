import { firestorePlaceActivity, firestoreFeedback, saveFirestoreRating } from '../repositories/collaboration/place-feedback.js';
import { Router } from 'express';
import { z } from 'zod';
import { membership } from '../auth.js';
import { db, one } from '../db.js';
import { emitGroup } from '../events.js';
import { commentView } from '../store.js';
import { usesFirestoreCore } from '../repositories/index.js';
import { assert, route } from '../utils.js';

export const placeFeedbackRoutes = Router();
placeFeedbackRoutes.get('/groups/:id/place-activity', route(async (req, res) => {
  const groupId = String(req.params.id);
  const group = await membership(groupId, req.userId);
  if (usesFirestoreCore()) return res.json(await firestorePlaceActivity(groupId, group.city_id));
  const rows = (await db.query(`WITH ratings AS (
    SELECT place_id,AVG(stars)::float8 AS average,COUNT(*)::int AS count FROM place_ratings WHERE group_id=$1 GROUP BY place_id
  ), discussion AS (
    SELECT place_id,COUNT(*)::int AS count FROM comments WHERE group_id=$1 AND place_id IS NOT NULL AND deleted_at IS NULL GROUP BY place_id
  ) SELECT p.id AS place_id,r.average,COALESCE(r.count,0) AS rating_count,COALESCE(d.count,0) AS comment_count
    FROM places p LEFT JOIN ratings r ON r.place_id=p.id LEFT JOIN discussion d ON d.place_id=p.id
    WHERE p.city_id=$2 AND (r.count IS NOT NULL OR d.count IS NOT NULL) ORDER BY p.id`, [groupId, group.city_id])).rows;
  res.json({ groupId, places: rows.map((row: any) => ({ placeId: row.place_id, ratingAverage: row.average == null ? null : Math.round(Number(row.average) * 10) / 10, ratingCount: Number(row.rating_count), commentCount: Number(row.comment_count) })) });
}));
async function requireGroupPlace(groupId: string, placeId: string, userId: string) {
  const group = await membership(groupId, userId);
  assert(await one('SELECT id FROM places WHERE id=$1 AND city_id=$2', [placeId, group.city_id]), 404, 'Địa điểm không thuộc thành phố của nhóm.');
}

placeFeedbackRoutes.get('/groups/:id/places/:placeId/feedback', route(async (req, res) => {
  const groupId = String(req.params.id), placeId = String(req.params.placeId);
  const { cursor } = z.object({ cursor: z.string().max(200).optional() }).parse(req.query);
  if (usesFirestoreCore()) return res.json(await firestoreFeedback(groupId, placeId, req.userId, cursor));
  await requireGroupPlace(groupId, placeId, req.userId);
  let before: { time: string; id: string } | null = null;
  if (cursor) {
    const parts = cursor.split('|');
    assert(parts.length === 2, 400, 'Mốc phân trang không hợp lệ.');
    before = z.object({ time: z.iso.datetime(), id: z.string().min(1).max(100) }).parse({ time: parts[0], id: parts[1] });
  }
  const summary: any = await one(`SELECT AVG(stars)::float8 AS average,COUNT(*)::int AS count,MAX(CASE WHEN user_id=$3 THEN stars END) AS mine FROM place_ratings WHERE group_id=$1 AND place_id=$2`, [groupId, placeId, req.userId]);
  const rows = (await db.query(`SELECT c.*,to_char(c.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS page_time,u.name AS user_name,u.avatar_color FROM comments c JOIN users u ON u.id=c.author_id WHERE c.group_id=$1 AND c.place_id=$2 AND c.deleted_at IS NULL AND ($3::timestamptz IS NULL OR (c.created_at,c.id)<($3::timestamptz,$4::text)) ORDER BY c.created_at DESC,c.id DESC LIMIT 21`, [groupId, placeId, before?.time || null, before?.id || null])).rows;
  const last = rows[19];
  res.json({ groupId, placeId, rating: { average: summary.average == null ? null : Math.round(Number(summary.average) * 10) / 10, count: Number(summary.count), mine: summary.mine == null ? null : Number(summary.mine) }, comments: rows.slice(0, 20).map(commentView), nextCursor: rows.length > 20 && last ? `${last.page_time}|${last.id}` : null });
}));

placeFeedbackRoutes.put('/groups/:id/places/:placeId/rating', route(async (req, res) => {
  const groupId = String(req.params.id), placeId = String(req.params.placeId);
  const { rating } = z.object({ rating: z.number().int().min(1).max(5) }).strict().parse(req.body);
  if (usesFirestoreCore()) {
    await saveFirestoreRating(groupId, placeId, req.userId, rating);
    return res.json({ ok: true, rating });
  }
  await requireGroupPlace(groupId, placeId, req.userId);
  await db.query(`INSERT INTO place_ratings(group_id,place_id,user_id,stars) VALUES($1,$2,$3,$4) ON CONFLICT(group_id,place_id,user_id) DO UPDATE SET stars=EXCLUDED.stars,updated_at=now()`, [groupId, placeId, req.userId, rating]);
  emitGroup(groupId, 'place:feedback', { placeId });
  res.json({ ok: true, rating });
}));
