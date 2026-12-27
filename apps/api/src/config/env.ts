import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).default("file:./dev.db"),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default("terakoya-dev-access-secret-change-in-production-001"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default("terakoya-dev-refresh-secret-change-in-production-002"),
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default("30m"),
  JWT_REFRESH_EXPIRES_IN: z.string().min(1).default("14d"),
  UPLOAD_DIR: z.string().min(1).default("./uploads"),
  PAYMENT_GATEWAY: z.string().min(1).default("sandbox"),
  SANDBOX_WEBHOOK_SECRET: z
    .string()
    .min(16)
    .default("terakoya-dev-sandbox-webhook-secret-003"),
});

export const env = envSchema.parse(process.env);
