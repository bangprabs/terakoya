import type { RequestHandler } from "express";
import type { ZodTypeAny } from "zod";
import { AppError } from "../lib/response";

export function validateBody(schema: ZodTypeAny): RequestHandler {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        new AppError(
          "VALIDATION_ERROR",
          "Data yang dikirim tidak valid.",
          400,
          parsed.error.issues
        )
      );
    }
    req.body = parsed.data;
    return next();
  };
}

export function validateQuery(schema: ZodTypeAny): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      return next(
        new AppError(
          "VALIDATION_ERROR",
          "Parameter pencarian tidak valid.",
          400,
          parsed.error.issues
        )
      );
    }
    res.locals.validatedQuery = parsed.data;
    // Express 5 defines req.query as a getter; shadow it safely on the instance.
    Object.defineProperty(req, "query", {
      value: parsed.data,
      configurable: true,
      enumerable: true,
      writable: true,
    });
    return next();
  };
}
