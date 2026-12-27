import path from "path";
import cors from "cors";
import express, { type Express, type Request } from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { openApiDocument } from "./lib/openapi";
import { prisma } from "./lib/prisma";
import { fail, ok } from "./lib/response";
import { errorHandler } from "./middleware/error";
import { adminRouter } from "./modules/admin/admin.routes";
import { authRouter } from "./modules/auth/auth.routes";
import {
  bookingsRouter,
  enrollmentsRouter,
} from "./modules/bookings/bookings.routes";
import { childrenRouter } from "./modules/children/children.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import {
  adminInvoicesRouter,
  adminPayoutsRouter,
  invoicesRouter,
  paymentWebhooksRouter,
  providerFinanceRouter,
  providerInvoicesRouter,
} from "./modules/payments/payments.routes";
import {
  providerProgramsRouter,
  publicProgramsRouter,
} from "./modules/programs/programs.routes";
import {
  discoveryRouter,
  publicRouter,
  subjectsRouter,
} from "./modules/providers/discovery.routes";
import {
  providerRouter,
  verificationDocumentsRouter,
} from "./modules/providers/providers.routes";
import {
  adminReviewsRouter,
  providerReviewsRouter,
} from "./modules/reviews/reviews.routes";
import { tutorAvailabilityRouter } from "./modules/scheduling/availability.routes";
import {
  childMonitoringRouter,
  sessionsRouter,
  tutorSessionsRouter,
} from "./modules/sessions/sessions.routes";

export type RawBodyRequest = Request & { rawBody?: Buffer };

export function createApp(): Express {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    })
  );

  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true }));

  // Only public provider assets (facility photos, etc.) are served statically.
  // Sensitive uploads (verification docs, transfer proofs) require authenticated endpoints.
  app.use(
    "/uploads/providers",
    express.static(path.resolve(env.UPLOAD_DIR, "providers"))
  );

  app.get("/api/v1/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return ok(res, { status: "ok", database: "connected" });
    } catch {
      return fail(
        res,
        "DATABASE_UNAVAILABLE",
        "Koneksi database belum siap.",
        503
      );
    }
  });

  app.get("/api/v1/openapi.json", (_req, res) => {
    return res.status(200).json(openApiDocument);
  });

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/children/:id/monitoring", childMonitoringRouter);
  app.use("/api/v1/children", childrenRouter);
  app.use("/api/v1/bookings", bookingsRouter);
  app.use("/api/v1/enrollments", enrollmentsRouter);
  app.use("/api/v1/invoices", invoicesRouter);
  app.use("/api/v1/webhooks/payments", paymentWebhooksRouter);
  app.use("/api/v1/provider/programs", providerProgramsRouter);
  app.use("/api/v1/provider/invoices", providerInvoicesRouter);
  app.use("/api/v1/provider/finance", providerFinanceRouter);
  app.use("/api/v1/provider", providerRouter);
  app.use("/api/v1/providers/:providerId/reviews", providerReviewsRouter);
  app.use("/api/v1/tutor", tutorSessionsRouter);
  app.use("/api/v1/tutors", tutorAvailabilityRouter);
  app.use("/api/v1/sessions", sessionsRouter);
  app.use("/api/v1/notifications", notificationsRouter);
  app.use("/api/v1/verification-documents", verificationDocumentsRouter);
  app.use("/api/v1/subjects", subjectsRouter);
  app.use("/api/v1/discovery", discoveryRouter);
  app.use("/api/v1/public/programs", publicProgramsRouter);
  app.use("/api/v1/public", publicRouter);
  app.use("/api/v1/admin/payouts", adminPayoutsRouter);
  app.use("/api/v1/admin/invoices", adminInvoicesRouter);
  app.use("/api/v1/admin/reviews", adminReviewsRouter);
  app.use("/api/v1/admin", adminRouter);

  app.use((_req, res) => {
    return fail(res, "NOT_FOUND", "Endpoint tidak ditemukan.", 404);
  });

  app.use(errorHandler);

  return app;
}
