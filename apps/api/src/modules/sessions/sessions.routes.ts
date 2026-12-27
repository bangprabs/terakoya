import { Router } from "express";
import { z } from "zod";
import { attendanceStatusSchema, sessionStatusSchema } from "@terakoya/shared";
import { ok } from "../../lib/response";
import { requireAuth, requireRole } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import {
  cancelSession,
  getChildMonitoring,
  listTutorSessions,
  rescheduleSession,
  submitSessionReport,
  type ListTutorSessionsQuery,
  type MonitoringQuery,
} from "./sessions.service";

const optionalTrimmed = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().trim().min(1).optional()
);

const tutorSessionsQuerySchema = z.object({
  scope: z.enum(["mine", "provider"]).optional(),
  from: optionalTrimmed,
  to: optionalTrimmed,
  status: z.preprocess(
    (val) => (val === "" ? undefined : val),
    sessionStatusSchema.optional()
  ),
});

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

const sessionReportSchema = z.object({
  topicSummary: z.string().trim().min(1, "Ringkasan materi wajib diisi.").max(2000),
  classNotes: nullableTrimmed(3000),
  reports: z.array(
    z.object({
      childId: z.string().trim().min(1),
      enrollmentId: z.string().trim().min(1),
      attendance: attendanceStatusSchema,
      comprehensionScore: z.number().int().min(1).max(5).nullable().optional(),
      homework: nullableTrimmed(1000),
      parentNote: nullableTrimmed(2000),
    })
  ),
});

const cancelSessionSchema = z.object({
  reason: z.string().trim().min(1, "Alasan pembatalan wajib diisi.").max(1000),
});

const rescheduleSessionSchema = z.object({
  newStartAt: z
    .string()
    .trim()
    .refine(
      (val) => !Number.isNaN(Date.parse(val)),
      "Format waktu jadwal baru tidak valid."
    ),
  reason: nullableTrimmed(1000),
});

const monitoringQuerySchema = z.object({
  programId: optionalTrimmed,
  month: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z
      .string()
      .trim()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format bulan harus YYYY-MM.")
      .optional()
  ),
});

export const tutorSessionsRouter = Router();

tutorSessionsRouter.use(
  requireAuth,
  requireRole("TUTOR", "PROVIDER_OWNER")
);

tutorSessionsRouter.get(
  "/sessions",
  validateQuery(tutorSessionsQuerySchema),
  async (req, res) => {
    const query = res.locals.validatedQuery as ListTutorSessionsQuery;
    const sessions = await listTutorSessions(req.user!, query);
    return ok(res, sessions, 200);
  }
);

export const sessionsRouter = Router();

sessionsRouter.use(requireAuth);

sessionsRouter.post(
  "/:id/report",
  requireRole("TUTOR", "PROVIDER_OWNER"),
  validateBody(sessionReportSchema),
  async (req, res) => {
    const result = await submitSessionReport(
      req.user!,
      String(req.params.id),
      req.body
    );
    return ok(res, result, 200);
  }
);

sessionsRouter.post(
  "/:id/cancel",
  requireRole("TUTOR", "PROVIDER_OWNER"),
  validateBody(cancelSessionSchema),
  async (req, res) => {
    const result = await cancelSession(
      req.user!,
      String(req.params.id),
      req.body.reason
    );
    return ok(res, result, 200);
  }
);

sessionsRouter.post(
  "/:id/reschedule",
  requireRole("PARENT", "TUTOR", "PROVIDER_OWNER"),
  validateBody(rescheduleSessionSchema),
  async (req, res) => {
    const result = await rescheduleSession(
      req.user!,
      String(req.params.id),
      req.body
    );
    return ok(res, result, 200);
  }
);

export const childMonitoringRouter = Router({ mergeParams: true });

childMonitoringRouter.get(
  "/",
  requireAuth,
  requireRole("PARENT", "PLATFORM_ADMIN"),
  validateQuery(monitoringQuerySchema),
  async (req, res) => {
    const query = res.locals.validatedQuery as MonitoringQuery;
    const data = await getChildMonitoring(
      req.user!,
      String(req.params.id),
      query
    );
    return ok(res, data, 200);
  }
);
