import type { Response } from "express";
import type { PaginationMeta } from "@terakoya/shared";

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(
    code: string,
    message: string,
    statusCode = 400,
    details?: unknown
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function ok<T>(
  res: Response,
  data: T,
  status = 200,
  meta?: PaginationMeta
): Response {
  const payload = meta
    ? { success: true as const, data, meta }
    : { success: true as const, data };
  return res.status(status).json(payload);
}

export function fail(
  res: Response,
  code: string,
  message: string,
  status = 400,
  details?: unknown
): Response {
  const error: { code: string; message: string; details?: unknown } = {
    code,
    message,
  };
  if (details !== undefined) {
    error.details = details;
  }
  return res.status(status).json({
    success: false as const,
    error,
  });
}
