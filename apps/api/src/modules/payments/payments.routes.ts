import { createReadStream } from "fs";
import path from "path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import {
  invoiceStatusSchema,
  paginationQuerySchema,
  paymentMethodSchema,
  payoutStatusSchema,
} from "@terakoya/shared";
import type { RawBodyRequest } from "../../app";
import { AppError, ok } from "../../lib/response";
import { MAX_UPLOAD_BYTES } from "../../lib/storage";
import { requireAuth, requireRole } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import {
  adminRefundInvoice,
  confirmCashPayment,
  createPayoutRequest,
  decideAdminPayout,
  getInvoiceDetail,
  getProviderFinanceSummary,
  getTransferProofForDownload,
  listAdminPayouts,
  listInvoices,
  payInvoice,
  processPaymentWebhook,
  simulateSandboxPayment,
  verifyManualTransfer,
  type ListInvoicesQuery,
} from "./payments.service";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

function sanitizeDownloadFilename(name: string): string {
  const base = path.basename(name);
  return (
    base.replace(/[\r\n"\\]/g, "_").replace(/[^\x20-\x7E]/g, "_") || "bukti"
  );
}

const invoicesQuerySchema = paginationQuerySchema.extend({
  status: z.preprocess(
    (val) => (val === "" ? undefined : val),
    invoiceStatusSchema.optional()
  ),
});

const sandboxSimulateSchema = z.object({
  outcome: z.enum(["PAID", "FAILED", "EXPIRED"]),
});

const verifyManualSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT"]),
    reason: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === "REJECT" && !data.reason?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Alasan penolakan wajib diisi.",
      });
    }
  });

const payoutCreateSchema = z.object({
  amount: z.number().int().positive("Nominal penarikan harus lebih dari 0."),
  bankName: z.string().trim().min(2).max(100).optional(),
  bankAccountNumber: z.string().trim().min(5).max(50).optional(),
  bankAccountHolder: z.string().trim().min(2).max(120).optional(),
});

const adminPayoutsQuerySchema = paginationQuerySchema.extend({
  status: z
    .union([payoutStatusSchema, z.literal("ALL")])
    .default("ALL"),
});

const payoutDecisionSchema = z
  .object({
    decision: z.enum(["COMPLETED", "REJECTED"]),
    transferReference: z.string().trim().max(120).optional(),
    reason: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === "COMPLETED" && !data.transferReference?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["transferReference"],
        message: "Nomor referensi transfer wajib diisi.",
      });
    }
    if (data.decision === "REJECTED" && !data.reason?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Alasan penolakan wajib diisi.",
      });
    }
  });

const refundSchema = z.object({
  reason: z.string().trim().min(1, "Alasan refund wajib diisi.").max(1000),
});

export const invoicesRouter = Router();

invoicesRouter.use(requireAuth);

invoicesRouter.get(
  "/",
  requireRole("PARENT", "PROVIDER_OWNER", "PLATFORM_ADMIN"),
  validateQuery(invoicesQuerySchema),
  async (req, res) => {
    const query = res.locals.validatedQuery as ListInvoicesQuery;
    const { items, meta } = await listInvoices(req.user!, query);
    return ok(res, items, 200, meta);
  }
);

invoicesRouter.get(
  "/:id",
  requireRole("PARENT", "PROVIDER_OWNER", "PLATFORM_ADMIN"),
  async (req, res) => {
    const invoice = await getInvoiceDetail(req.user!, String(req.params.id));
    return ok(res, invoice, 200);
  }
);

invoicesRouter.get(
  "/:id/transfer-proof",
  requireRole("PARENT", "PROVIDER_OWNER", "PLATFORM_ADMIN"),
  async (req, res, next) => {
    const file = await getTransferProofForDownload(
      req.user!,
      String(req.params.id)
    );
    const safeFilename = sanitizeDownloadFilename(file.filename);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", String(file.sizeBytes));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);
    const stream = createReadStream(file.filePath);
    stream.on("error", (err) => {
      if (!res.headersSent) {
        next(err);
      } else {
        res.destroy(err);
      }
    });
    res.on("close", () => {
      if (!stream.destroyed) {
        stream.destroy();
      }
    });
    stream.pipe(res);
  }
);

invoicesRouter.post(
  "/:id/pay",
  requireRole("PARENT"),
  upload.single("file"),
  async (req, res) => {
    const rawMethod =
      typeof req.body?.paymentMethod === "string"
        ? req.body.paymentMethod.trim()
        : "";
    const parsedMethod = paymentMethodSchema.safeParse(rawMethod);
    if (!parsedMethod.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Metode pembayaran tidak valid.",
        400,
        parsedMethod.error.issues
      );
    }

    const fileInput = req.file
      ? {
          originalname: req.file.originalname,
          mimetype: req.file.mimetype,
          size: req.file.size,
          buffer: req.file.buffer,
        }
      : undefined;

    const result = await payInvoice(
      req.user!,
      String(req.params.id),
      parsedMethod.data,
      fileInput
    );
    return ok(res, result, 200);
  }
);

invoicesRouter.post(
  "/:id/sandbox-simulate",
  requireRole("PARENT", "PLATFORM_ADMIN"),
  validateBody(sandboxSimulateSchema),
  async (req, res) => {
    const result = await simulateSandboxPayment(
      req.user!,
      String(req.params.id),
      req.body.outcome
    );
    return ok(res, result, 200);
  }
);

export const paymentWebhooksRouter = Router();

paymentWebhooksRouter.post("/:provider", async (req, res) => {
  const rawBody = (req as RawBodyRequest).rawBody;
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
    throw new AppError(
      "INVALID_WEBHOOK_BODY",
      "Body webhook harus berupa JSON mentah yang valid.",
      400
    );
  }
  const signature = req.header("X-Terakoya-Signature") ?? "";
  const result = await processPaymentWebhook(
    String(req.params.provider),
    rawBody,
    signature
  );
  return ok(res, result, 200);
});

export const providerInvoicesRouter = Router();

providerInvoicesRouter.use(requireAuth, requireRole("PROVIDER_OWNER"));

providerInvoicesRouter.post(
  "/:id/verify-manual",
  validateBody(verifyManualSchema),
  async (req, res) => {
    const result = await verifyManualTransfer(
      req.user!,
      String(req.params.id),
      req.body
    );
    return ok(res, result, 200);
  }
);

providerInvoicesRouter.post("/:id/confirm-cash", async (req, res) => {
  const result = await confirmCashPayment(req.user!, String(req.params.id));
  return ok(res, result, 200);
});

export const providerFinanceRouter = Router();

providerFinanceRouter.use(requireAuth, requireRole("PROVIDER_OWNER"));

providerFinanceRouter.get("/summary", async (req, res) => {
  const summary = await getProviderFinanceSummary(req.user!);
  return ok(res, summary, 200);
});

providerFinanceRouter.post(
  "/payouts",
  validateBody(payoutCreateSchema),
  async (req, res) => {
    const payout = await createPayoutRequest(req.user!, req.body);
    return ok(res, payout, 201);
  }
);

export const adminPayoutsRouter = Router();

adminPayoutsRouter.use(requireAuth, requireRole("PLATFORM_ADMIN"));

adminPayoutsRouter.get(
  "/",
  validateQuery(adminPayoutsQuerySchema),
  async (_req, res) => {
    const result = await listAdminPayouts(res.locals.validatedQuery);
    return ok(res, result.items, 200, result.meta);
  }
);

adminPayoutsRouter.post(
  "/:id/decision",
  validateBody(payoutDecisionSchema),
  async (req, res) => {
    const updated = await decideAdminPayout(
      req.user!,
      String(req.params.id),
      req.body
    );
    return ok(res, updated, 200);
  }
);

export const adminInvoicesRouter = Router();

adminInvoicesRouter.use(requireAuth, requireRole("PLATFORM_ADMIN"));

adminInvoicesRouter.post(
  "/:id/refund",
  validateBody(refundSchema),
  async (req, res) => {
    const refunded = await adminRefundInvoice(
      req.user!,
      String(req.params.id),
      req.body.reason
    );
    return ok(res, refunded, 200);
  }
);
