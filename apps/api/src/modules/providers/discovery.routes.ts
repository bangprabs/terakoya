import { Router } from "express";
import { discoveryQuerySchema } from "@terakoya/shared";
import { ok } from "../../lib/response";
import { optionalAuth } from "../../middleware/auth";
import { validateQuery } from "../../middleware/validate";
import { listActiveSubjects } from "../admin/admin.service";
import {
  discoverProviders,
  getPublicProviderShowcase,
} from "./providers.service";

export const subjectsRouter = Router();

subjectsRouter.get("/", async (_req, res) => {
  const subjects = await listActiveSubjects();
  return ok(res, subjects, 200);
});

export const discoveryRouter = Router();

discoveryRouter.get(
  "/providers",
  validateQuery(discoveryQuerySchema),
  async (_req, res) => {
    const result = await discoverProviders(res.locals.validatedQuery);
    return ok(res, result.items, 200, result.meta);
  }
);

export const publicRouter = Router();

publicRouter.get("/providers/:slug", optionalAuth, async (req, res) => {
  const showcase = await getPublicProviderShowcase(
    String(req.params.slug),
    req.user
  );
  return ok(res, showcase, 200);
});
