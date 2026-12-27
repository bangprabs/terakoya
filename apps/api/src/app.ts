import path from "path";
import cors from "cors";
import express, { type Express, type Request } from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { fail, ok } from "./lib/response";
import { errorHandler } from "./middleware/error";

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

  app.use("/uploads", express.static(path.resolve(env.UPLOAD_DIR)));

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

  app.use((_req, res) => {
    return fail(res, "NOT_FOUND", "Endpoint tidak ditemukan.", 404);
  });

  app.use(errorHandler);

  return app;
}
