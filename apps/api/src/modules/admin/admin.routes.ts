import { Router } from "express";
import {
  adminVerificationsQuerySchema,
  platformSettingsUpdateSchema,
  subjectCreateSchema,
  subjectUpdateSchema,
  verificationDecisionSchema,
} from "@terakoya/shared";
import { ok } from "../../lib/response";
import { requireAuth, requireRole } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import {
  createSubject,
  decideVerification,
  getPlatformSettings,
  listAllSubjects,
  listVerifications,
  updatePlatformSettings,
  updateSubject,
} from "./admin.service";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("PLATFORM_ADMIN"));

adminRouter.get(
  "/verifications",
  validateQuery(adminVerificationsQuerySchema),
  async (_req, res) => {
    const result = await listVerifications(res.locals.validatedQuery);
    return ok(res, result.items, 200, result.meta);
  }
);

adminRouter.post(
  "/verifications/:providerId/decision",
  validateBody(verificationDecisionSchema),
  async (req, res) => {
    const updated = await decideVerification(
      req.user!.id,
      String(req.params.providerId),
      req.body
    );
    return ok(res, updated, 200);
  }
);

adminRouter.get("/subjects", async (_req, res) => {
  const subjects = await listAllSubjects();
  return ok(res, subjects, 200);
});

adminRouter.post(
  "/subjects",
  validateBody(subjectCreateSchema),
  async (req, res) => {
    const subject = await createSubject(req.body);
    return ok(res, subject, 201);
  }
);

adminRouter.patch(
  "/subjects/:id",
  validateBody(subjectUpdateSchema),
  async (req, res) => {
    const subject = await updateSubject(String(req.params.id), req.body);
    return ok(res, subject, 200);
  }
);

adminRouter.get("/settings", async (_req, res) => {
  const settings = await getPlatformSettings();
  return ok(res, settings, 200);
});

adminRouter.patch(
  "/settings",
  validateBody(platformSettingsUpdateSchema),
  async (req, res) => {
    const settings = await updatePlatformSettings(req.body);
    return ok(res, settings, 200);
  }
);
