import path from "path";
import cors from "cors";
import express, { type Express, type Request } from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { fail, ok } from "./lib/response";
import { errorHandler } from "./middleware/error";
import { authRouter } from "./modules/auth/auth.routes";
import { childrenRouter } from "./modules/children/children.routes";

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

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/children", childrenRouter);

  app.use((_req, res) => {
    return fail(res, "NOT_FOUND", "Endpoint tidak ditemukan.", 404);
  });

  app.use(errorHandler);

  return app;
}
