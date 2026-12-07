import { z } from "zod";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
/** Authenticated users share a weather/planning budget without exhausting another member's quota behind the same NAT. */
export const modeBody = z.object({ mode: z.enum(["demo", "live"]) });
export const expensiveLimit = rateLimit({
  windowMs: 60000,
  limit: 12,
  keyGenerator: req => req.userId ? 'user:' + req.userId : ipKeyGenerator(req.ip || '127.0.0.1'),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Đang xử lý quá nhiều yêu cầu. Hãy chờ một chút." },
});
