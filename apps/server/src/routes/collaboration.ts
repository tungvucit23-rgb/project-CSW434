import { Router, type Response } from "express";
import { z } from "zod";
import { route } from "../utils.js";
import { emitGroup } from "../events.js";
import { key } from "../http/params.js";
import { collaboration } from "../repositories/index.js";
import type { CommentTarget } from "../repositories/collaboration/types.js";

/**
 * Wishlist, comments, activity log and notifications (storage: collaboration repository).
 * With SQL the route emits Socket.io events after the write; with Firestore the outbox
 * written in the same transaction is published instead, so routes stay silent.
 */
export const collaborationRoutes = Router();
const sql = () => collaboration().kind === "sql";
const pageQuery = z.object({ limit: z.coerce.number().int().min(1).max(300).optional(), cursor: z.string().max(500).optional() });
const setNextCursor = (res: Response, cursor: string | null) => {
  if (cursor) res.setHeader("X-Next-Cursor", cursor);
};

collaborationRoutes.get(
  "/groups/:id/wishlist",
  route(async (req, res) => res.json(await collaboration().wishlist(key(req.params.id), req.userId))),
);
collaborationRoutes.post(
  "/groups/:id/wishlist",
  route(async (req, res) => {
    const gid = key(req.params.id),
      { placeId } = z.object({ placeId: z.string() }).parse(req.body);
    const { wishlist, activity } = await collaboration().addToWishlist(gid, req.userId, placeId);
    if (sql()) {
      emitGroup(gid, "wishlist:updated", { wishlist });
      if (activity) emitGroup(gid, "activity:created", activity);
    }
    res.json(wishlist);
  }),
);
collaborationRoutes.delete(
  "/groups/:id/wishlist/:placeId",
  route(async (req, res) => {
    const gid = key(req.params.id);
    const { wishlist, activity } = await collaboration().removeFromWishlist(gid, req.userId, key(req.params.placeId));
    if (sql()) {
      emitGroup(gid, "wishlist:updated", { wishlist });
      if (activity) emitGroup(gid, "activity:created", activity);
    }
    res.json(wishlist);
  }),
);

collaborationRoutes.patch(
  "/groups/:id/wishlist/:placeId",
  route(async (req, res) => {
    const gid = key(req.params.id),
      { note } = z.object({ note: z.string().trim().max(500) }).parse(req.body);
    const wishlist = await collaboration().setWishlistNote(gid, req.userId, key(req.params.placeId), note);
    if (sql()) emitGroup(gid, "wishlist:updated", { wishlist });
    res.json(wishlist);
  }),
);
export async function validateCommentTarget(groupId: string, userId: string, target: CommentTarget) {
  await collaboration().validateCommentTarget(groupId, userId, target);
}
const commentTarget = z.object({
  placeId: z.string().min(1).optional(),
  planId: z.string().min(1).optional(),
});
const content = z.string().trim().min(1).max(2000);
collaborationRoutes.get(
  "/groups/:id/comments",
  route(async (req, res) => {
    const q = commentTarget.extend(pageQuery.shape).parse(req.query);
    const page = await collaboration().listComments(key(req.params.id), req.userId, q, q);
    setNextCursor(res, page.nextCursor);
    res.json(page.items);
  }),
);
collaborationRoutes.post(
  "/groups/:id/comments",
  route(async (req, res) => {
    const gid = key(req.params.id),
      body = commentTarget.extend({ content }).parse(req.body);
    const { comment, activity } = await collaboration().createComment(gid, req.userId, body, body.content);
    if (sql()) {
      emitGroup(gid, "comment:created", comment);
      emitGroup(gid, "activity:created", activity);
    }
    res.status(201).json(comment);
  }),
);
collaborationRoutes.patch(
  "/comments/:id",
  route(async (req, res) => {
    const body = z.object({ content }).parse(req.body);
    const comment = await collaboration().updateComment(key(req.params.id), req.userId, body.content);
    if (sql()) emitGroup(comment.groupId, "comment:updated", comment);
    res.json(comment);
  }),
);
collaborationRoutes.delete(
  "/comments/:id",
  route(async (req, res) => {
    const { id, groupId } = await collaboration().deleteComment(key(req.params.id), req.userId);
    if (sql()) emitGroup(groupId, "comment:deleted", { id });
    res.json({ ok: true });
  }),
);
collaborationRoutes.get(
  "/groups/:id/activity",
  route(async (req, res) => {
    const page = await collaboration().listActivity(key(req.params.id), req.userId, pageQuery.parse(req.query));
    setNextCursor(res, page.nextCursor);
    res.json(page.items);
  }),
);
collaborationRoutes.get(
  "/notifications",
  route(async (req, res) => {
    const page = await collaboration().listNotifications(req.userId, pageQuery.parse(req.query));
    setNextCursor(res, page.nextCursor);
    res.json(page.items);
  }),
);
collaborationRoutes.patch(
  "/notifications/:id/read",
  route(async (req, res) => res.json(await collaboration().markNotificationRead(req.userId, key(req.params.id)))),
);
