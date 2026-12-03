import { profiles } from "../repositories/index.js";
import { Router } from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { accounts } from "../accounts.js";
import { assert, route } from "../utils.js";

/** Account routes. Public routes are mounted before the auth middleware. */
export const publicAuthRoutes = Router();
export const authRoutes = Router();
const credentials = z.object({
  email: z
    .email()
    .max(200)
    .transform((v) => v.toLowerCase().trim()),
  password: z.string().min(8).max(128),
});
const loginLimit = rateLimit({
  windowMs: 15 * 60000,
  limit: 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Quá nhiều lần đăng nhập; vui lòng chờ." },
});

publicAuthRoutes.post(
  "/auth/demo",
  loginLimit,
  route(async (req, res) => {
    const body = z
      .object({ persona: z.enum(["leader", "member", "third"]).optional() })
      .parse(req.body || {});
    res.json(await accounts().demo(body.persona || "leader"));
  }),
);
publicAuthRoutes.post(
  "/auth/register",
  loginLimit,
  route(async (req, res) => {
    const data = credentials
      .extend({ name: z.string().trim().min(2).max(80) })
      .parse(req.body);
    res.status(201).json(await accounts().register(data));
  }),
);
publicAuthRoutes.post(
  "/auth/login",
  loginLimit,
  route(async (req, res) => {
    res.json(await accounts().login(credentials.parse(req.body)));
  }),
);
// Public on purpose (C03): registered before the auth middleware; same answer for every email.
publicAuthRoutes.post(
  "/auth/forgot-password",
  loginLimit,
  route(async (req, res) => {
    const { email } = credentials.pick({ email: true }).parse(req.body);
    res.json(await accounts().forgotPassword(email));
  }),
);

authRoutes.get(
  "/auth/me",
  route(async (req, res) => {
    const u = await profiles().get(req.userId);
    assert(u, 401, "Tài khoản không còn tồn tại.");
    res.json(u);
  }),
);
authRoutes.patch(
  "/auth/me",
  route(async (req, res) => {
    const body = z
      .object({
        name: z.string().trim().min(2).max(80),
        avatarColor: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
      })
      .parse(req.body);
    const user = await profiles().update(req.userId, body);
    assert(user, 404, "Không tìm thấy tài khoản.");
    res.json(user);
  }),
);
authRoutes.post(
  "/auth/change-password",
  loginLimit,
  route(async (req, res) => {
    const body = z
      .object({
        currentPassword: z.string().min(1).max(128),
        newPassword: z.string().min(8).max(128),
      })
      .parse(req.body);
    res.json(await accounts().changePassword(req.userId, body));
  }),
);
