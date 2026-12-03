import { Router } from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { membership } from "../auth.js";
import { plans } from "../repositories/index.js";
import { assert, route } from "../utils.js";
import { generatePlan, vote } from "../services.js";
import { recommend } from "../recommendations.js";
import { key } from "../http/params.js";
import { expensiveLimit, modeBody } from "../http/limits.js";

/** Plans, AI discovery, plan generation and voting. */
export const planRoutes = Router();
planRoutes.get(
  "/groups/:id/plans",
  route(async (req, res) => {
    const gid = key(req.params.id);
    await membership(gid, req.userId);
    res.json(await plans().listForGroup(gid, req.userId));
  }),
);
planRoutes.get(
  "/plans/:id",
  route(async (req, res) => {
    const planId = key(req.params.id);
    const groupId = await plans().groupIdOf(planId);
    assert(groupId, 404, "Không tìm thấy phương án.");
    await membership(groupId, req.userId);
    res.json(await plans().get(planId, req.userId));
  }),
);

const discoveryLimit = rateLimit({ windowMs: 60000, limit: 6, keyGenerator: req => req.userId!, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Gợi ý đang được xử lý. Hãy chờ trước khi thử lại.', code: 'DISCOVERY_RATE_LIMIT' } });
planRoutes.post('/ai/recommendations', discoveryLimit, route(async (req, res) => res.json(await recommend(req.userId, req.body))));
planRoutes.post(
  "/groups/:id/plans/generate",
  expensiveLimit,
  route(async (req, res) => {
    const body = modeBody
      .extend({ task: z.enum(["INITIAL", "RAIN_CHANGE"]).optional(), placeIds: z.array(z.string().min(1).max(150)).min(1).max(20).optional() })
      .parse(req.body);
    res
      .status(201)
      .json(
        await generatePlan(
          key(req.params.id),
          req.userId,
          body.mode,
          body.task || "INITIAL",
          undefined,
          { placeIds: body.placeIds },
        ),
      );
  }),
);
planRoutes.post(
  "/plans/:id/votes",
  route(async (req, res) => {
    const { choice } = z
      .object({ choice: z.enum(["YES", "NO"]) })
      .parse(req.body);
    res.json(await vote(key(req.params.id), req.userId, choice));
  }),
);
