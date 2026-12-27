import { z } from "zod";
import { educationLevelSchema } from "./enums";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(100),
  phone: z.string().trim().min(8).max(25).optional(),
  role: z.enum(["PARENT", "PROVIDER_OWNER"]),
  providerName: z.string().trim().min(2).max(140).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  district: z.string().trim().min(2).max(100).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const childCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  birthDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  level: educationLevelSchema,
  schoolName: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type ChildCreateInput = z.infer<typeof childCreateSchema>;

export const childUpdateSchema = childCreateSchema.partial();
export type ChildUpdateInput = z.infer<typeof childUpdateSchema>;
