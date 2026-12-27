import { Router } from "express";
import {
  loginSchema,
  refreshTokenSchema,
  registerSchema,
} from "@terakoya/shared";
import { ok } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import {
  getMe,
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
} from "./auth.service";

export const authRouter = Router();

authRouter.post("/register", validateBody(registerSchema), async (req, res) => {
  const result = await registerUser(req.body);
  return ok(res, result, 201);
});

authRouter.post("/login", validateBody(loginSchema), async (req, res) => {
  const result = await loginUser(req.body);
  return ok(res, result, 200);
});

authRouter.post(
  "/refresh",
  validateBody(refreshTokenSchema),
  async (req, res) => {
    const result = await refreshSession(req.body.refreshToken);
    return ok(res, result, 200);
  }
);

authRouter.post(
  "/logout",
  validateBody(refreshTokenSchema),
  async (req, res) => {
    const result = await logoutSession(req.body.refreshToken);
    return ok(res, result, 200);
  }
);

authRouter.get("/me", requireAuth, async (req, res) => {
  const profile = await getMe(req.user!.id);
  return ok(res, profile, 200);
});
