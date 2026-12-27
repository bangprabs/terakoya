import { Router } from "express";
import { z } from "zod";
import { enrollmentStatusSchema, paginationQuerySchema } from "@terakoya/shared";
import { ok } from "../../lib/response";
import { requireAuth, requireRole } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import {
  cancelEnrollment,
  createGroupBooking,
  createPrivateBooking,
  listEnrollments,
  renewEnrollment,
  type ListEnrollmentsQuery,
} from "./bookings.service";

const isoTimestampSchema = z
  .string()
  .trim()
  .refine(
    (val) => !Number.isNaN(Date.parse(val)),
    "Format waktu mulai tidak valid."
  );

const groupBookingSchema = z.object({
  childId: z.string().trim().min(1),
  programId: z.string().trim().min(1),
  startSessionId: z.string().trim().min(1).optional(),
  isTrial: z.boolean().optional().default(false),
});

const privateBookingSchema = z.object({
  childId: z.string().trim().min(1),
  programId: z.string().trim().min(1),
  packageOptionId: z.string().trim().min(1).optional(),
  isTrial: z.boolean().optional().default(false),
  startAt: isoTimestampSchema,
});

const renewEnrollmentSchema = z.object({
  packageOptionId: z.string().trim().min(1).optional(),
  startSessionId: z.string().trim().min(1).optional(),
  startAt: isoTimestampSchema.optional(),
});

const cancelEnrollmentSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
});

const enrollmentsQuerySchema = paginationQuerySchema.extend({
  status: z.preprocess(
    (val) => (val === "" ? undefined : val),
    enrollmentStatusSchema.optional()
  ),
  childId: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.string().trim().min(1).optional()
  ),
  programId: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.string().trim().min(1).optional()
  ),
});

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth, requireRole("PARENT"));

bookingsRouter.post(
  "/group",
  validateBody(groupBookingSchema),
  async (req, res) => {
    const result = await createGroupBooking(req.user!, req.body);
    return ok(res, result, 201);
  }
);

bookingsRouter.post(
  "/private",
  validateBody(privateBookingSchema),
  async (req, res) => {
    const result = await createPrivateBooking(req.user!, req.body);
    return ok(res, result, 201);
  }
);

export const enrollmentsRouter = Router();

enrollmentsRouter.use(requireAuth);

enrollmentsRouter.get(
  "/",
  requireRole("PARENT", "PROVIDER_OWNER", "PLATFORM_ADMIN"),
  validateQuery(enrollmentsQuerySchema),
  async (req, res) => {
    const query = res.locals.validatedQuery as ListEnrollmentsQuery;
    const { items, meta } = await listEnrollments(req.user!, query);
    return ok(res, items, 200, meta);
  }
);

enrollmentsRouter.post(
  "/:id/renew",
  requireRole("PARENT"),
  validateBody(renewEnrollmentSchema),
  async (req, res) => {
    const result = await renewEnrollment(
      req.user!,
      String(req.params.id),
      req.body
    );
    return ok(res, result, 201);
  }
);

enrollmentsRouter.post(
  "/:id/cancel",
  requireRole("PARENT", "PROVIDER_OWNER"),
  validateBody(cancelEnrollmentSchema),
  async (req, res) => {
    const updated = await cancelEnrollment(
      req.user!,
      String(req.params.id),
      req.body
    );
    return ok(res, updated, 200);
  }
);
