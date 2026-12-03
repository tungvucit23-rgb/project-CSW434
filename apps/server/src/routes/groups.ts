import { Router, type Response } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { plansView, planView } from "../store.js";
import { assert, route } from "../utils.js";
import { emitGroup } from "../events.js";
import { TRAVEL_STYLES } from "../travel-facts.js";
import { key } from "../http/params.js";
import { collaboration, groups } from "../repositories/index.js";
import type { ActivityItem } from "../repositories/groups/types.js";

/** Groups, membership, invite join and member preferences (storage: groups repository). */
export const groupRoutes = Router();
// SQL emits after the write; Firestore publishes the outbox written in the same transaction.
const announce = (groupId: string, activity: ActivityItem | null, groupChanged = true) => {
  if (groups().kind !== "sql") return;
  if (groupChanged) emitGroup(groupId, "group:updated", {});
  if (activity) emitGroup(groupId, "activity:created", activity);
};
const setNextCursor = (res: Response, cursor: string | null) => {
  if (cursor) res.setHeader("X-Next-Cursor", cursor);
};

groupRoutes.get(
  "/groups",
  route(async (req, res) => {
    const q = z
      .object({ limit: z.coerce.number().int().min(1).max(100).optional(), cursor: z.string().max(500).optional() })
      .parse(req.query);
    // Without `limit` the contract's full array is returned (pages are read internally, never truncated).
    if (q.limit === undefined && q.cursor === undefined) {
      const all = [];
      let cursor: string | undefined;
      do {
        const page = await groups().listForUser(req.userId, { cursor });
        all.push(...page.groups);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return res.json(all);
    }
    const page = await groups().listForUser(req.userId, q);
    setNextCursor(res, page.nextCursor);
    res.json(page.groups);
  }),
);
const groupInput = z.object({
  name: z.string().trim().min(2).max(100),
  cityId: z.enum(["dalat", "vungtau"]),
  tripDate: z.iso.date(),
  startHour: z.number().int().min(0).max(23),
  endHour: z.number().int().min(1).max(24),
  budgetPerPersonVnd: z.number().int().min(0).max(100000000),
  mode: z.enum(["DEMO", "LIVE"]).optional(),
});
groupRoutes.post(
  "/groups",
  route(async (req, res) => {
    const body = groupInput.parse(req.body);
    assert(body.startHour < body.endHour, 400, "Giờ kết thúc phải sau giờ bắt đầu.");
    assert(body.mode !== "DEMO" || config.allowDemo, 403, "Chế độ DEMO đã tắt.");
    const { group, activity } = await groups().create(req.userId, body);
    if (activity) announce(group.id, activity);
    res.status(201).json(group);
  }),
);
groupRoutes.post(
  "/groups/join",
  route(async (req, res) => {
    const { code } = z
      .object({ code: z.string().trim().min(4).max(16).transform((v) => v.toUpperCase()) })
      .parse(req.body);
    const { group, joined, activity } = await groups().joinByCode(req.userId, code);
    if (joined) announce(group.id, activity);
    res.json(group);
  }),
);
groupRoutes.get(
  "/groups/:id",
  route(async (req, res) => {
    const gid = key(req.params.id);
    const group = await groups().getForMember(gid, req.userId);
    const [members, wishlist, plans, currentPlan] = await Promise.all([
      groups().members(gid),
      collaboration().wishlist(gid, req.userId),
      plansView(gid, req.userId),
      group.currentPlanId ? planView(group.currentPlanId, req.userId) : Promise.resolve(null),
    ]);
    res.json({ group, members, wishlist, plans, currentPlan });
  }),
);
groupRoutes.patch(
  "/groups/:id",
  route(async (req, res) => {
    const gid = key(req.params.id);
    const body = z
      .object({
        name: z.string().trim().min(2).max(100).optional(),
        budgetPerPersonVnd: z.number().int().min(0).max(100000000).optional(),
        mode: z.enum(["DEMO", "LIVE"]).optional(),
        tripDate: z.iso.date().optional(),
        startHour: z.number().int().min(0).max(23).optional(),
        endHour: z.number().int().min(1).max(24).optional(),
        expectedRevision: z.number().int().positive().optional(),
      })
      .strict()
      .parse(req.body);
    assert(body.mode !== "DEMO" || config.allowDemo, 403, "Chế độ DEMO đã tắt.");
    const { group, activity } = await groups().update(gid, req.userId, body);
    announce(gid, activity);
    res.json(group);
  }),
);
groupRoutes.get(
  "/groups/:id/preferences",
  route(async (req, res) => {
    res.json(await groups().getPreferences(key(req.params.id), req.userId));
  }),
);
groupRoutes.patch(
  "/groups/:id/preferences",
  route(async (req, res) => {
    const gid = key(req.params.id);
    const body = z
      .object({
        categories: z.array(z.string().min(1).max(80)).max(10),
        environmentPreference: z.enum(["ANY", "INDOOR", "OUTDOOR"]).optional(),
        travelStyles: z.array(z.enum(TRAVEL_STYLES)).max(7).optional(),
      })
      .strict()
      .parse(req.body);
    const { preferences, activity } = await groups().setPreferences(gid, req.userId, body);
    announce(gid, activity);
    res.json(preferences);
  }),
);
