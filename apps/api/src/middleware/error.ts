import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "../config/env";
import { AppError, fail } from "../lib/response";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    return fail(res, err.code, err.message, err.statusCode, err.details);
  }

  if (err instanceof ZodError) {
    return fail(
      res,
      "VALIDATION_ERROR",
      "Data yang dikirim tidak valid.",
      400,
      err.issues
    );
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Ukuran file melebihi batas maksimal 5 MB."
        : `Gagal memproses unggahan file (${err.message}).`;
    return fail(res, "INVALID_FILE", message, 400);
  }

  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400 &&
    "body" in err
  ) {
    return fail(res, "INVALID_JSON", "Format JSON tidak valid.", 400);
  }

  if (env.NODE_ENV !== "test") {
    console.error("Unhandled API error:", err);
  }

  return fail(
    res,
    "INTERNAL_ERROR",
    "Terjadi kesalahan internal pada server.",
    500
  );
};
