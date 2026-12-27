import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const DEV_DEFAULTS = {
  JWT_ACCESS_SECRET: "terakoya-dev-access-secret-change-in-production-001",
  JWT_REFRESH_SECRET: "terakoya-dev-refresh-secret-change-in-production-002",
  SANDBOX_WEBHOOK_SECRET: "terakoya-dev-sandbox-webhook-secret-003",
} as const;

const REQUIRED_SECRETS = [
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "SANDBOX_WEBHOOK_SECRET",
] as const;

const rawEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().min(1).default("file:./dev.db"),
    CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
    JWT_ACCESS_SECRET: z.string().optional(),
    JWT_REFRESH_SECRET: z.string().optional(),
    JWT_ACCESS_EXPIRES_IN: z.string().min(1).default("30m"),
    JWT_REFRESH_EXPIRES_IN: z.string().min(1).default("14d"),
    UPLOAD_DIR: z.string().min(1).default("./uploads"),
    PAYMENT_GATEWAY: z.string().min(1).default("sandbox"),
    SANDBOX_WEBHOOK_SECRET: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    for (const key of REQUIRED_SECRETS) {
      const value = data[key]?.trim();
      if (data.NODE_ENV === "production") {
        if (!value || value.length < 16) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required in production and must be at least 16 characters.`,
          });
        }
      } else if (value && value.length < 16) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} must be at least 16 characters when set.`,
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    JWT_ACCESS_SECRET:
      data.JWT_ACCESS_SECRET?.trim() || DEV_DEFAULTS.JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET:
      data.JWT_REFRESH_SECRET?.trim() || DEV_DEFAULTS.JWT_REFRESH_SECRET,
    SANDBOX_WEBHOOK_SECRET:
      data.SANDBOX_WEBHOOK_SECRET?.trim() ||
      DEV_DEFAULTS.SANDBOX_WEBHOOK_SECRET,
  }));

export type Env = z.infer<typeof rawEnvSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return rawEnvSchema.parse(source);
}

export const env = parseEnv(process.env);
