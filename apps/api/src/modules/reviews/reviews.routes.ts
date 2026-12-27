import { Router } from "express";
import { z } from "zod";
import { paginationQuerySchema } from "@terakoya/shared";
import { ok } from "../../lib/response";
import { optionalAuth, requireAuth, requireRole } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import {
  listAdminReviews,
  listProviderReviews,
  moderateReview,
  upsertProviderReview,
} from "./reviews.service";

const nullableTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === "") return null;
      return val;
    });

const upsertReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: nullableTrimmed(2000),
});

const adminReviewsQuerySchema = paginationQuerySchema.extend({
  providerId: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.string().trim().min(1).optional()
  ),
  isHidden: z.preprocess((val) => {
    if (val === "true" || val === "1") return true;
    if (val === "false" || val === "0") return false;
    if (val === "" || val === undefined) return undefined;
    return val;
  }, z.boolean().optional()),
});

const moderateReviewSchema = z.object({
  isHidden: z.boolean(),
  reason: nullableTrimmed(1000),
});

export const providerReviewsRouter = Router({ mergeParams: true });

providerReviewsRouter.get(
  "/",
  optionalAuth,
  validateQuery(paginationQuerySchema),
  async (req, res) => {
    const { page, limit } = res.locals.validatedQuery as {
      page: number;
      limit: number;
    };
    const result = await listProviderReviews(
      String(req.params.providerId),
      page,
      limit,
      req.user
    );
    return ok(res, result.items, 200, result.meta);
  }
);

providerReviewsRouter.post(
  "/",
  requireAuth,
  requireRole("PARENT"),
  validateBody(upsertReviewSchema),
  async (req, res) => {
    const result = await upsertProviderReview(
      req.user!.id,
      String(req.params.providerId),
      req.body
    );
    return ok(
      res,
      { review: result.review, providerRating: result.providerRating },
      result.isNew ? 201 : 200
    );
  }
);

export const adminReviewsRouter = Router();

adminReviewsRouter.use(requireAuth, requireRole("PLATFORM_ADMIN"));

adminReviewsRouter.get(
  "/",
  validateQuery(adminReviewsQuerySchema),
  async (_req, res) => {
    const query = res.locals.validatedQuery as {
      page: number;
      limit: number;
      providerId?: string;
      isHidden?: boolean;
    };
    const result = await listAdminReviews(query);
    return ok(res, result.items, 200, result.meta);
  }
);

adminReviewsRouter.patch(
  "/:id/moderate",
  validateBody(moderateReviewSchema),
  async (req, res) => {
    const result = await moderateReview(
      req.user!.id,
      String(req.params.id),
      req.body
    );
    return ok(res, result, 200);
  }
);
