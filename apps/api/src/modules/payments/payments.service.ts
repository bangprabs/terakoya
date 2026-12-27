import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import {
  ONLINE_PAYMENT_METHODS,
  type InvoiceStatus,
  type PaymentMethod,
  type PayoutStatus,
} from "@terakoya/shared";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";
import { storageService, type UploadFileInput } from "../../lib/storage";
import type { AuthUser } from "../../middleware/auth";
import { getPlatformSettings } from "../admin/admin.service";
import { withSerializedBookingTx } from "../bookings/bookings.service";
import {
  releaseExpiredInvoices,
  type DbClient,
} from "../bookings/expiry.service";
import { toJakartaDateKey } from "../scheduling/scheduling.service";
import { ledgerService } from "./ledger.service";
import { getPaymentGatewayAdapter } from "./sandbox.adapter";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const EXT_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

function isOnlineMethod(method: string | null | undefined): boolean {
  if (!method) return false;
  return (ONLINE_PAYMENT_METHODS as readonly string[]).includes(method);
}

function parsePaymentInstructions(
  raw: string | null
): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isExternalEventIdUniqueError(err: unknown): boolean {
  if (
    !(err instanceof Prisma.PrismaClientKnownRequestError) ||
    err.code !== "P2002"
  ) {
    return false;
  }
  const target = err.meta?.target;
  if (Array.isArray(target)) {
    return target.some(
      (field) =>
        typeof field === "string" && field.includes("externalEventId")
    );
  }
  if (typeof target === "string") {
    return target.includes("externalEventId");
  }
  return false;
}

async function generateUniqueReceiptNumber(
  tx: DbClient,
  now: Date
): Promise<string> {
  const datePart = toJakartaDateKey(now).replace(/-/g, "");
  for (let attempt = 0; attempt < 25; attempt++) {
    const digits = String(crypto.randomInt(0, 10000)).padStart(4, "0");
    const candidate = `TRK-RCP-${datePart}-${digits}`;
    const exists = await tx.receipt.findUnique({
      where: { receiptNumber: candidate },
      select: { id: true },
    });
    if (!exists) {
      return candidate;
    }
  }
  throw new AppError(
    "RECEIPT_NUMBER_CONFLICT",
    "Gagal membuat nomor kwitansi unik.",
    500
  );
}

const invoiceDetailInclude = {
  provider: {
    select: {
      id: true,
      ownerId: true,
      name: true,
      slug: true,
      city: true,
      district: true,
      verificationStatus: true,
      bankName: true,
      bankAccountNumber: true,
      bankAccountHolder: true,
    },
  },
  enrollment: {
    select: {
      id: true,
      status: true,
      isTrial: true,
      totalSessions: true,
      consumedSessions: true,
      startAt: true,
      expiresAt: true,
      child: {
        select: {
          id: true,
          fullName: true,
          level: true,
        },
      },
      program: {
        select: {
          id: true,
          title: true,
          type: true,
          level: true,
          durationMinutes: true,
          subject: { select: { id: true, name: true, slug: true } },
          tutor: { select: { id: true, displayName: true } },
        },
      },
      packageOption: {
        select: {
          id: true,
          label: true,
          sessionCount: true,
          price: true,
        },
      },
      trialSession: {
        select: {
          id: true,
          startAt: true,
          endAt: true,
          status: true,
        },
      },
    },
  },
  receipt: {
    select: {
      id: true,
      receiptNumber: true,
      amount: true,
      paymentMethod: true,
      issuedAt: true,
      notes: true,
    },
  },
} satisfies Prisma.InvoiceInclude;

type InvoiceDetailRecord = Prisma.InvoiceGetPayload<{
  include: typeof invoiceDetailInclude;
}>;

function formatInvoiceDetail(invoice: InvoiceDetailRecord) {
  const showBankDetails =
    invoice.status === "UNPAID" ||
    invoice.paymentMethod === "MANUAL_TRANSFER";

  const {
    ownerId: _ownerId,
    bankName,
    bankAccountNumber,
    bankAccountHolder,
    ...publicProvider
  } = invoice.provider;

  const response: Record<string, unknown> = {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    enrollmentId: invoice.enrollmentId,
    providerId: invoice.providerId,
    parentId: invoice.parentId,
    amount: invoice.amount,
    platformFeePercent: invoice.platformFeePercent,
    platformFeeAmount: invoice.platformFeeAmount,
    netProviderAmount: invoice.netProviderAmount,
    status: invoice.status,
    paymentMethod: invoice.paymentMethod,
    gatewayProvider: invoice.gatewayProvider,
    externalReference: invoice.externalReference,
    paymentInstructions: parsePaymentInstructions(invoice.paymentPayloadJson),
    transferProofUrl: invoice.transferProofUrl,
    rejectionReason: invoice.rejectionReason,
    expiresAt: invoice.expiresAt,
    paidAt: invoice.paidAt,
    refundedAt: invoice.refundedAt,
    refundReason: invoice.refundReason,
    refundReference: invoice.refundReference,
    createdAt: invoice.createdAt,
    updatedAt: invoice.updatedAt,
    provider: publicProvider,
    enrollment: invoice.enrollment,
    receipt: invoice.receipt,
  };

  if (showBankDetails) {
    response.providerBankDetails = {
      bankName,
      bankAccountNumber,
      bankAccountHolder,
    };
  }

  return response;
}

function assertInvoiceReadAccess(
  user: AuthUser,
  invoice: { parentId: string; provider: { ownerId: string } }
) {
  if (user.role === "PLATFORM_ADMIN") {
    return;
  }
  if (user.role === "PARENT" && invoice.parentId === user.id) {
    return;
  }
  if (
    user.role === "PROVIDER_OWNER" &&
    invoice.provider.ownerId === user.id
  ) {
    return;
  }
  throw new AppError(
    "FORBIDDEN",
    "Anda tidak memiliki akses ke tagihan ini.",
    403
  );
}

async function settleInvoiceTx(
  tx: Prisma.TransactionClient,
  params: {
    invoiceId: string;
    isOnline: boolean;
    allowedStatuses: InvoiceStatus[];
    now?: Date;
  }
): Promise<InvoiceDetailRecord> {
  const now = params.now ?? new Date();
  const invoice = await tx.invoice.findUnique({
    where: { id: params.invoiceId },
    include: {
      provider: { select: { id: true, ownerId: true, name: true } },
      enrollment: {
        select: {
          id: true,
          status: true,
          programId: true,
          childId: true,
          program: { select: { title: true } },
        },
      },
      receipt: true,
    },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Tagihan tidak ditemukan.", 404);
  }

  let feePercent = 0;
  let platformFeeAmount = 0;
  let netProviderAmount = invoice.amount;

  if (params.isOnline) {
    const settings = await getPlatformSettings(tx);
    feePercent = settings.platformFeePercent;
    platformFeeAmount = Math.round((invoice.amount * feePercent) / 100);
    netProviderAmount = invoice.amount - platformFeeAmount;
  }

  const invGuard = await tx.invoice.updateMany({
    where: {
      id: invoice.id,
      status: { in: params.allowedStatuses },
    },
    data: {
      status: "PAID",
      paidAt: now,
      platformFeePercent: feePercent,
      platformFeeAmount,
      netProviderAmount,
      rejectionReason: null,
    },
  });

  if (invGuard.count === 0) {
    throw new AppError(
      "INVALID_INVOICE_STATUS",
      "Status tagihan sudah berubah dan tidak dapat dilunasi.",
      409
    );
  }

  const enrollGuard = await tx.enrollment.updateMany({
    where: {
      id: invoice.enrollmentId,
      status: "PENDING_PAYMENT",
    },
    data: {
      status: "ACTIVE",
      expiresAt: null,
    },
  });

  if (enrollGuard.count === 0) {
    throw new AppError(
      "ENROLLMENT_NOT_PENDING",
      "Pendaftaran sudah tidak menunggu pembayaran.",
      409
    );
  }

  // Convert held private slot reservations into scheduled ClassSessions.
  const heldReservations = await tx.slotReservation.findMany({
    where: {
      enrollmentId: invoice.enrollmentId,
      status: "HELD",
    },
    orderBy: { startAt: "asc" },
  });

  for (const reservation of heldReservations) {
    await tx.classSession.create({
      data: {
        programId: reservation.programId,
        tutorId: reservation.tutorId,
        enrollmentId: reservation.enrollmentId,
        slotReservationId: reservation.id,
        startAt: reservation.startAt,
        endAt: reservation.endAt,
        status: "SCHEDULED",
      },
    });
    await tx.slotReservation.update({
      where: { id: reservation.id },
      data: { status: "CONVERTED", expiresAt: null },
    });
  }

  const receiptNumber = await generateUniqueReceiptNumber(tx, now);
  await tx.receipt.create({
    data: {
      receiptNumber,
      invoiceId: invoice.id,
      amount: invoice.amount,
      paymentMethod: invoice.paymentMethod ?? "UNKNOWN",
      issuedAt: now,
      notes: params.isOnline
        ? "Pembayaran online terverifikasi otomatis."
        : invoice.paymentMethod === "MANUAL_TRANSFER"
          ? "Transfer manual telah diverifikasi penyedia les."
          : "Pembayaran tunai di tempat telah dikonfirmasi penyedia les.",
    },
  });

  if (params.isOnline) {
    await ledgerService.recordOnlineSettlementLedger(
      tx,
      {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        providerId: invoice.providerId,
        amount: invoice.amount,
      },
      feePercent
    );
  }

  await tx.notification.createMany({
    data: [
      {
        userId: invoice.parentId,
        type: "PAYMENT_CONFIRMED",
        title: "Pembayaran Berhasil",
        body: `Pembayaran tagihan ${invoice.invoiceNumber} untuk "${invoice.enrollment.program.title}" telah dikonfirmasi. Kwitansi ${receiptNumber} telah terbit.`,
        link: `/invoices/${invoice.id}`,
      },
      {
        userId: invoice.provider.ownerId,
        type: "PAYMENT_CONFIRMED",
        title: "Tagihan Telah Lunas",
        body: `Tagihan ${invoice.invoiceNumber} untuk "${invoice.enrollment.program.title}" telah lunas (${invoice.paymentMethod ?? "PAID"}).`,
        link: `/provider/invoices`,
      },
    ],
  });

  return tx.invoice.findUniqueOrThrow({
    where: { id: invoice.id },
    include: invoiceDetailInclude,
  });
}

export interface ListInvoicesQuery {
  page: number;
  limit: number;
  status?: InvoiceStatus;
}

export async function listInvoices(user: AuthUser, query: ListInvoicesQuery) {
  await releaseExpiredInvoices();

  const where: Prisma.InvoiceWhereInput = {};
  if (user.role === "PARENT") {
    where.parentId = user.id;
  } else if (user.role === "PROVIDER_OWNER") {
    where.provider = { ownerId: user.id };
  } else if (user.role !== "PLATFORM_ADMIN") {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses ke daftar tagihan.",
      403
    );
  }

  if (query.status) {
    where.status = query.status;
  }

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        invoiceNumber: true,
        enrollmentId: true,
        providerId: true,
        parentId: true,
        amount: true,
        platformFeePercent: true,
        platformFeeAmount: true,
        netProviderAmount: true,
        status: true,
        paymentMethod: true,
        gatewayProvider: true,
        externalReference: true,
        transferProofUrl: true,
        rejectionReason: true,
        expiresAt: true,
        paidAt: true,
        refundedAt: true,
        createdAt: true,
        provider: {
          select: {
            id: true,
            name: true,
            slug: true,
            city: true,
            district: true,
          },
        },
        enrollment: {
          select: {
            id: true,
            status: true,
            isTrial: true,
            child: { select: { id: true, fullName: true } },
            program: { select: { id: true, title: true, type: true } },
          },
        },
        receipt: {
          select: { id: true, receiptNumber: true, issuedAt: true },
        },
      },
    }),
  ]);

  return {
    items,
    meta: { page: query.page, limit: query.limit, total },
  };
}

export async function getInvoiceDetail(user: AuthUser, invoiceId: string) {
  await releaseExpiredInvoices();

  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: invoiceDetailInclude,
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Tagihan tidak ditemukan.", 404);
  }

  assertInvoiceReadAccess(user, invoice);
  return formatInvoiceDetail(invoice);
}

export async function getTransferProofForDownload(
  user: AuthUser,
  invoiceId: string
) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true,
      parentId: true,
      transferProofKey: true,
      provider: { select: { ownerId: true } },
    },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Tagihan tidak ditemukan.", 404);
  }

  assertInvoiceReadAccess(user, invoice);

  if (!invoice.transferProofKey) {
    throw new AppError(
      "TRANSFER_PROOF_NOT_FOUND",
      "Bukti transfer belum tersedia untuk tagihan ini.",
      404
    );
  }

  const filePath = storageService.resolveSafePath(invoice.transferProofKey);
  let sizeBytes: number;
  try {
    const stat = await fs.stat(filePath);
    sizeBytes = stat.size;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new AppError(
        "TRANSFER_PROOF_NOT_FOUND",
        "File bukti transfer tidak ditemukan di penyimpanan.",
        404
      );
    }
    throw err;
  }

  const ext = path.extname(invoice.transferProofKey).toLowerCase();
  const mimeType = EXT_TO_MIME[ext] ?? "application/octet-stream";

  return {
    filePath,
    mimeType,
    sizeBytes,
    filename: path.basename(invoice.transferProofKey),
  };
}

export async function payInvoice(
  user: AuthUser,
  invoiceId: string,
  paymentMethod: PaymentMethod,
  file?: UploadFileInput
) {
  await releaseExpiredInvoices();

  const existing = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      provider: { select: { id: true, ownerId: true, name: true } },
      enrollment: {
        select: {
          id: true,
          status: true,
          startAt: true,
          program: { select: { title: true } },
          trialSession: { select: { startAt: true } },
          slotReservations: {
            where: { status: "HELD" },
            orderBy: { startAt: "asc" },
            take: 1,
            select: { startAt: true },
          },
        },
      },
    },
  });

  if (!existing) {
    throw new AppError("INVOICE_NOT_FOUND", "Tagihan tidak ditemukan.", 404);
  }
  if (existing.parentId !== user.id) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses untuk membayar tagihan ini.",
      403
    );
  }
  if (existing.status !== "UNPAID") {
    throw new AppError(
      "INVALID_INVOICE_STATUS",
      existing.status === "EXPIRED"
        ? "Tagihan sudah kedaluwarsa."
        : "Tagihan ini tidak berada dalam status belum dibayar.",
      409
    );
  }

  if (isOnlineMethod(paymentMethod)) {
    const adapter = getPaymentGatewayAdapter();
    const charge = await adapter.createCharge(
      {
        id: existing.id,
        invoiceNumber: existing.invoiceNumber,
        amount: existing.amount,
        expiresAt: existing.expiresAt,
      },
      paymentMethod
    );

    const updated = await withSerializedBookingTx(async (tx) => {
      await releaseExpiredInvoices(tx);
      const now = new Date();
      const guard = await tx.invoice.updateMany({
        where: {
          id: existing.id,
          parentId: user.id,
          status: "UNPAID",
          expiresAt: { gt: now },
        },
        data: {
          paymentMethod,
          gatewayProvider: charge.gatewayProvider,
          externalReference: charge.externalReference,
          paymentPayloadJson: JSON.stringify(charge.paymentPayload),
        },
      });
      if (guard.count === 0) {
        throw new AppError(
          "INVALID_INVOICE_STATUS",
          "Tagihan sudah kedaluwarsa atau statusnya telah berubah.",
          409
        );
      }
      return tx.invoice.findUniqueOrThrow({
        where: { id: existing.id },
        include: invoiceDetailInclude,
      });
    });

    return formatInvoiceDetail(updated);
  }

  if (paymentMethod === "MANUAL_TRANSFER") {
    if (!file) {
      throw new AppError(
        "INVALID_FILE",
        "Bukti transfer (JPG, PNG, WEBP, atau PDF) wajib diunggah.",
        400
      );
    }

    storageService.validateUpload({
      mimetype: file.mimetype,
      size: file.size,
      buffer: file.buffer,
    });

    const stored = await storageService.saveFile(file, "transfer-proofs");
    const oldProofKey = existing.transferProofKey;

    try {
      const updated = await withSerializedBookingTx(async (tx) => {
        await releaseExpiredInvoices(tx);
        const now = new Date();
        const settings = await getPlatformSettings(tx);
        const newExpiresAt = new Date(
          now.getTime() + settings.manualVerificationHours * HOUR_MS
        );

        const guard = await tx.invoice.updateMany({
          where: {
            id: existing.id,
            parentId: user.id,
            status: "UNPAID",
            expiresAt: { gt: now },
          },
          data: {
            status: "AWAITING_VERIFICATION",
            paymentMethod: "MANUAL_TRANSFER",
            gatewayProvider: null,
            externalReference: null,
            paymentPayloadJson: null,
            transferProofKey: stored.key,
            transferProofUrl: `/api/v1/invoices/${existing.id}/transfer-proof`,
            rejectionReason: null,
            expiresAt: newExpiresAt,
          },
        });
        if (guard.count === 0) {
          throw new AppError(
            "INVALID_INVOICE_STATUS",
            "Tagihan sudah kedaluwarsa atau statusnya telah berubah.",
            409
          );
        }

        await tx.enrollment.updateMany({
          where: { id: existing.enrollmentId, status: "PENDING_PAYMENT" },
          data: { expiresAt: newExpiresAt },
        });
        await tx.slotReservation.updateMany({
          where: { enrollmentId: existing.enrollmentId, status: "HELD" },
          data: { expiresAt: newExpiresAt },
        });

        await tx.notification.create({
          data: {
            userId: existing.provider.ownerId,
            type: "GENERAL",
            title: "Bukti Transfer Menunggu Verifikasi",
            body: `Bukti transfer manual untuk tagihan ${existing.invoiceNumber} (${existing.enrollment.program.title}) telah diunggah.`,
            link: `/provider/invoices`,
          },
        });

        return tx.invoice.findUniqueOrThrow({
          where: { id: existing.id },
          include: invoiceDetailInclude,
        });
      });

      if (oldProofKey && oldProofKey !== stored.key) {
        await storageService.deleteFile(oldProofKey).catch(() => undefined);
      }

      return formatInvoiceDetail(updated);
    } catch (err) {
      await storageService.deleteFile(stored.key).catch(() => undefined);
      throw err;
    }
  }

  // CASH_ON_SITE
  const updated = await withSerializedBookingTx(async (tx) => {
    await releaseExpiredInvoices(tx);
    const now = new Date();
    const firstSessionStart =
      existing.enrollment.slotReservations[0]?.startAt ??
      existing.enrollment.trialSession?.startAt ??
      existing.enrollment.startAt;

    const sevenDaysMs = now.getTime() + 7 * DAY_MS;
    const oneHourMs = now.getTime() + HOUR_MS;
    const newExpiresAt = firstSessionStart
      ? new Date(
          Math.max(
            Math.min(firstSessionStart.getTime(), sevenDaysMs),
            oneHourMs
          )
        )
      : new Date(sevenDaysMs);

    const guard = await tx.invoice.updateMany({
      where: {
        id: existing.id,
        parentId: user.id,
        status: "UNPAID",
        expiresAt: { gt: now },
      },
      data: {
        status: "AWAITING_VERIFICATION",
        paymentMethod: "CASH_ON_SITE",
        gatewayProvider: null,
        externalReference: null,
        paymentPayloadJson: null,
        transferProofKey: null,
        transferProofUrl: null,
        rejectionReason: null,
        expiresAt: newExpiresAt,
      },
    });
    if (guard.count === 0) {
      throw new AppError(
        "INVALID_INVOICE_STATUS",
        "Tagihan sudah kedaluwarsa atau statusnya telah berubah.",
        409
      );
    }

    await tx.enrollment.updateMany({
      where: { id: existing.enrollmentId, status: "PENDING_PAYMENT" },
      data: { expiresAt: newExpiresAt },
    });
    await tx.slotReservation.updateMany({
      where: { enrollmentId: existing.enrollmentId, status: "HELD" },
      data: { expiresAt: newExpiresAt },
    });

    await tx.notification.create({
      data: {
        userId: existing.provider.ownerId,
        type: "GENERAL",
        title: "Konfirmasi Pembayaran Tunai",
        body: `Orang tua memilih pembayaran tunai di tempat untuk tagihan ${existing.invoiceNumber} (${existing.enrollment.program.title}).`,
        link: `/provider/invoices`,
      },
    });

    return tx.invoice.findUniqueOrThrow({
      where: { id: existing.id },
      include: invoiceDetailInclude,
    });
  });

  if (existing.transferProofKey) {
    await storageService
      .deleteFile(existing.transferProofKey)
      .catch(() => undefined);
  }

  return formatInvoiceDetail(updated);
}

export interface ParsedWebhookPayload {
  eventId: string;
  eventType: "PAID" | "FAILED" | "EXPIRED";
  externalReference?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  amount?: number;
}

export async function processPaymentWebhook(
  providerParam: string,
  rawBody: Buffer,
  signature: string
) {
  const adapter = getPaymentGatewayAdapter(providerParam);
  const valid = adapter.verifyWebhookSignature(rawBody, signature);
  if (!valid) {
    throw new AppError(
      "INVALID_SIGNATURE",
      "Tanda tangan webhook tidak valid.",
      401
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new AppError("INVALID_JSON", "Format JSON webhook tidak valid.", 400);
  }

  const body = parsedRaw as Partial<ParsedWebhookPayload>;
  if (
    !body ||
    typeof body.eventId !== "string" ||
    !body.eventId.trim() ||
    !["PAID", "FAILED", "EXPIRED"].includes(String(body.eventType))
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Payload webhook tidak valid.",
      400
    );
  }

  const payload: ParsedWebhookPayload = {
    eventId: body.eventId.trim(),
    eventType: body.eventType as "PAID" | "FAILED" | "EXPIRED",
    externalReference:
      typeof body.externalReference === "string" &&
      body.externalReference.trim()
        ? body.externalReference.trim()
        : undefined,
    invoiceId:
      typeof body.invoiceId === "string" && body.invoiceId.trim()
        ? body.invoiceId.trim()
        : undefined,
    invoiceNumber:
      typeof body.invoiceNumber === "string" && body.invoiceNumber.trim()
        ? body.invoiceNumber.trim()
        : undefined,
    amount: typeof body.amount === "number" ? body.amount : undefined,
  };

  try {
    return await withSerializedBookingTx(async (tx) => {
      const existingEvent = await tx.paymentWebhookEvent.findUnique({
        where: { externalEventId: payload.eventId },
        select: { id: true, status: true, invoiceId: true },
      });
      if (existingEvent) {
        return {
          received: true,
          duplicate: true,
          eventId: payload.eventId,
          status: existingEvent.status,
          invoiceId: existingEvent.invoiceId,
        };
      }

      const invoice = payload.externalReference
        ? await tx.invoice.findFirst({
            where: { externalReference: payload.externalReference },
          })
        : payload.invoiceId
          ? await tx.invoice.findUnique({ where: { id: payload.invoiceId } })
          : payload.invoiceNumber
            ? await tx.invoice.findUnique({
                where: { invoiceNumber: payload.invoiceNumber },
              })
            : null;

      if (!invoice) {
        await tx.paymentWebhookEvent.create({
          data: {
            provider: adapter.providerName,
            externalEventId: payload.eventId,
            eventType: payload.eventType,
            signature,
            payloadJson: rawBody.toString("utf8"),
            status: "IGNORED",
          },
        });
        return {
          received: true,
          duplicate: false,
          eventId: payload.eventId,
          status: "IGNORED",
          invoiceId: null,
        };
      }

      if (payload.eventType === "PAID") {
        if (
          !isOnlineMethod(invoice.paymentMethod) ||
          (invoice.status !== "UNPAID" &&
            invoice.status !== "AWAITING_VERIFICATION")
        ) {
          await tx.paymentWebhookEvent.create({
            data: {
              invoiceId: invoice.id,
              provider: adapter.providerName,
              externalEventId: payload.eventId,
              eventType: payload.eventType,
              signature,
              payloadJson: rawBody.toString("utf8"),
              status: "IGNORED",
            },
          });
          return {
            received: true,
            duplicate: false,
            eventId: payload.eventId,
            status: "IGNORED",
            invoiceId: invoice.id,
          };
        }

        if (
          invoice.gatewayProvider &&
          invoice.gatewayProvider !== adapter.providerName
        ) {
          throw new AppError(
            "GATEWAY_MISMATCH",
            "Payment gateway webhook tidak sesuai dengan tagihan.",
            400
          );
        }

        if (
          typeof payload.amount !== "number" ||
          !Number.isInteger(payload.amount) ||
          payload.amount !== invoice.amount
        ) {
          throw new AppError(
            "AMOUNT_MISMATCH",
            "Nominal pembayaran pada webhook wajib berupa bilangan bulat yang sesuai dengan tagihan.",
            400
          );
        }

        await settleInvoiceTx(tx, {
          invoiceId: invoice.id,
          isOnline: true,
          allowedStatuses: ["UNPAID", "AWAITING_VERIFICATION"],
        });

        await tx.paymentWebhookEvent.create({
          data: {
            invoiceId: invoice.id,
            provider: adapter.providerName,
            externalEventId: payload.eventId,
            eventType: payload.eventType,
            signature,
            payloadJson: rawBody.toString("utf8"),
            status: "PROCESSED",
          },
        });

        return {
          received: true,
          duplicate: false,
          eventId: payload.eventId,
          status: "PROCESSED",
          invoiceId: invoice.id,
        };
      }

      if (payload.eventType === "EXPIRED") {
        let status = "IGNORED";
        if (
          isOnlineMethod(invoice.paymentMethod) &&
          (!invoice.gatewayProvider ||
            invoice.gatewayProvider === adapter.providerName) &&
          invoice.status === "UNPAID"
        ) {
          const guard = await tx.invoice.updateMany({
            where: { id: invoice.id, status: "UNPAID" },
            data: { status: "EXPIRED" },
          });
          if (guard.count === 1) {
            await tx.enrollment.updateMany({
              where: { id: invoice.enrollmentId, status: "PENDING_PAYMENT" },
              data: { status: "EXPIRED" },
            });
            await tx.slotReservation.deleteMany({
              where: { enrollmentId: invoice.enrollmentId, status: "HELD" },
            });
            status = "PROCESSED";
          }
        }

        await tx.paymentWebhookEvent.create({
          data: {
            invoiceId: invoice.id,
            provider: adapter.providerName,
            externalEventId: payload.eventId,
            eventType: payload.eventType,
            signature,
            payloadJson: rawBody.toString("utf8"),
            status,
          },
        });

        return {
          received: true,
          duplicate: false,
          eventId: payload.eventId,
          status,
          invoiceId: invoice.id,
        };
      }

      // FAILED keeps UNPAID so parent can retry before expiry
      const eventStatus =
        invoice.status === "UNPAID" && isOnlineMethod(invoice.paymentMethod)
          ? "PROCESSED"
          : "IGNORED";

      await tx.paymentWebhookEvent.create({
        data: {
          invoiceId: invoice.id,
          provider: adapter.providerName,
          externalEventId: payload.eventId,
          eventType: payload.eventType,
          signature,
          payloadJson: rawBody.toString("utf8"),
          status: eventStatus,
        },
      });

      return {
        received: true,
        duplicate: false,
        eventId: payload.eventId,
        status: eventStatus,
        invoiceId: invoice.id,
      };
    });
  } catch (err) {
    if (isExternalEventIdUniqueError(err)) {
      const existingEvent = await prisma.paymentWebhookEvent.findUnique({
        where: { externalEventId: payload.eventId },
        select: { id: true, status: true, invoiceId: true },
      });
      if (existingEvent) {
        return {
          received: true,
          duplicate: true,
          eventId: payload.eventId,
          status: existingEvent.status,
          invoiceId: existingEvent.invoiceId,
        };
      }
    }
    throw err;
  }
}

export async function simulateSandboxPayment(
  user: AuthUser,
  invoiceId: string,
  outcome: "PAID" | "FAILED" | "EXPIRED"
) {
  if (env.PAYMENT_GATEWAY !== "sandbox") {
    throw new AppError(
      "SANDBOX_DISABLED",
      "Simulasi pembayaran sandbox tidak aktif pada mode ini.",
      403
    );
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { provider: { select: { ownerId: true } } },
  });
  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Tagihan tidak ditemukan.", 404);
  }
  if (user.role !== "PLATFORM_ADMIN" && invoice.parentId !== user.id) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses untuk mensimulasikan tagihan ini.",
      403
    );
  }
  if (!isOnlineMethod(invoice.paymentMethod) || !invoice.externalReference) {
    throw new AppError(
      "INVALID_PAYMENT_METHOD",
      "Pilih metode pembayaran online terlebih dahulu sebelum simulasi sandbox.",
      409
    );
  }

  const adapter = getPaymentGatewayAdapter("sandbox");
  const eventId = `sbx-evt-${invoice.id}-${outcome}-${Date.now()}-${crypto
    .randomBytes(3)
    .toString("hex")}`;
  const rawPayload = JSON.stringify({
    eventId,
    eventType: outcome,
    externalReference: invoice.externalReference,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    amount: invoice.amount,
  });
  const signature = adapter.signWebhookPayload!(rawPayload);

  const webhook = await processPaymentWebhook(
    "sandbox",
    Buffer.from(rawPayload, "utf8"),
    signature
  );

  const updated = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoice.id },
    include: invoiceDetailInclude,
  });

  return {
    webhook,
    invoice: formatInvoiceDetail(updated),
  };
}

export async function verifyManualTransfer(
  user: AuthUser,
  invoiceId: string,
  input: { decision: "APPROVE" | "REJECT"; reason?: string }
) {
  const trimmedReason = input.reason?.trim() || "";
  if (input.decision === "REJECT" && !trimmedReason) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Alasan penolakan bukti transfer wajib diisi.",
      400
    );
  }

  return withSerializedBookingTx(async (tx) => {
    await releaseExpiredInvoices(tx);

    const invoice = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        provider: { select: { id: true, ownerId: true, name: true } },
        enrollment: { select: { program: { select: { title: true } } } },
      },
    });
    if (!invoice) {
      throw new AppError("INVOICE_NOT_FOUND", "Tagihan tidak ditemukan.", 404);
    }
    if (invoice.provider.ownerId !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "Anda tidak memiliki akses untuk memverifikasi tagihan ini.",
        403
      );
    }
    if (invoice.paymentMethod !== "MANUAL_TRANSFER") {
      throw new AppError(
        "INVALID_PAYMENT_METHOD",
        "Tagihan ini tidak menggunakan metode transfer manual.",
        409
      );
    }
    if (invoice.status !== "AWAITING_VERIFICATION") {
      throw new AppError(
        "INVALID_INVOICE_STATUS",
        "Tagihan tidak sedang menunggu verifikasi bukti transfer.",
        409
      );
    }

    if (input.decision === "APPROVE") {
      const settled = await settleInvoiceTx(tx, {
        invoiceId: invoice.id,
        isOnline: false,
        allowedStatuses: ["AWAITING_VERIFICATION"],
      });
      return formatInvoiceDetail(settled);
    }

    const now = new Date();
    const newExpiresAt = new Date(now.getTime() + 24 * HOUR_MS);

    const guard = await tx.invoice.updateMany({
      where: { id: invoice.id, status: "AWAITING_VERIFICATION" },
      data: {
        status: "UNPAID",
        rejectionReason: trimmedReason,
        expiresAt: newExpiresAt,
      },
    });
    if (guard.count === 0) {
      throw new AppError(
        "INVALID_INVOICE_STATUS",
        "Status tagihan sudah berubah.",
        409
      );
    }

    await tx.enrollment.updateMany({
      where: { id: invoice.enrollmentId, status: "PENDING_PAYMENT" },
      data: { expiresAt: newExpiresAt },
    });
    await tx.slotReservation.updateMany({
      where: { enrollmentId: invoice.enrollmentId, status: "HELD" },
      data: { expiresAt: newExpiresAt },
    });

    await tx.notification.create({
      data: {
        userId: invoice.parentId,
        type: "PAYMENT_REJECTED",
        title: "Bukti Transfer Perlu Diunggah Ulang",
        body: `Bukti transfer untuk tagihan ${invoice.invoiceNumber} (${invoice.enrollment.program.title}) ditolak: ${trimmedReason}. Batas waktu diperpanjang 24 jam.`,
        link: `/invoices/${invoice.id}`,
      },
    });

    const refreshed = await tx.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: invoiceDetailInclude,
    });
    return formatInvoiceDetail(refreshed);
  });
}

export async function confirmCashPayment(user: AuthUser, invoiceId: string) {
  return withSerializedBookingTx(async (tx) => {
    await releaseExpiredInvoices(tx);

    const invoice = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        provider: { select: { id: true, ownerId: true } },
      },
    });
    if (!invoice) {
      throw new AppError("INVOICE_NOT_FOUND", "Tagihan tidak ditemukan.", 404);
    }
    if (invoice.provider.ownerId !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "Anda tidak memiliki akses untuk mengonfirmasi tagihan ini.",
        403
      );
    }
    if (invoice.paymentMethod !== "CASH_ON_SITE") {
      throw new AppError(
        "INVALID_PAYMENT_METHOD",
        "Tagihan ini tidak menggunakan metode tunai di tempat.",
        409
      );
    }
    if (invoice.status !== "AWAITING_VERIFICATION") {
      throw new AppError(
        "INVALID_INVOICE_STATUS",
        "Tagihan tidak sedang menunggu konfirmasi pembayaran tunai.",
        409
      );
    }

    const settled = await settleInvoiceTx(tx, {
      invoiceId: invoice.id,
      isOnline: false,
      allowedStatuses: ["AWAITING_VERIFICATION"],
    });
    return formatInvoiceDetail(settled);
  });
}

export async function getProviderFinanceSummary(user: AuthUser) {
  const provider = await prisma.provider.findUnique({
    where: { ownerId: user.id },
    select: {
      id: true,
      verificationStatus: true,
      bankName: true,
      bankAccountNumber: true,
      bankAccountHolder: true,
    },
  });
  if (!provider) {
    throw new AppError(
      "PROVIDER_NOT_FOUND",
      "Profil penyedia les tidak ditemukan.",
      404
    );
  }

  const [balances, ledgerEntries, payoutRequests] = await prisma.$transaction(
    async (tx) =>
      Promise.all([
        ledgerService.computeProviderBalances(tx, provider.id),
        tx.ledgerEntry.findMany({
          where: { providerId: provider.id },
          orderBy: { createdAt: "desc" },
          take: 100,
          include: {
            invoice: { select: { id: true, invoiceNumber: true } },
            payoutRequest: {
              select: { id: true, status: true, transferReference: true },
            },
          },
        }),
        tx.payoutRequest.findMany({
          where: { providerId: provider.id },
          orderBy: { createdAt: "desc" },
        }),
      ])
  );

  return {
    verificationStatus: provider.verificationStatus,
    canRequestPayout: provider.verificationStatus === "VERIFIED",
    bankAccount: {
      bankName: provider.bankName,
      bankAccountNumber: provider.bankAccountNumber,
      bankAccountHolder: provider.bankAccountHolder,
    },
    ...balances,
    ledgerEntries,
    payoutRequests,
  };
}

export async function createPayoutRequest(
  user: AuthUser,
  input: {
    amount: number;
    bankName?: string;
    bankAccountNumber?: string;
    bankAccountHolder?: string;
  }
) {
  return withSerializedBookingTx(async (tx) => {
    const provider = await tx.provider.findUnique({
      where: { ownerId: user.id },
      select: {
        id: true,
        verificationStatus: true,
        bankName: true,
        bankAccountNumber: true,
        bankAccountHolder: true,
      },
    });
    if (!provider) {
      throw new AppError(
        "PROVIDER_NOT_FOUND",
        "Profil penyedia les tidak ditemukan.",
        404
      );
    }

    if (provider.verificationStatus !== "VERIFIED") {
      throw new AppError(
        "PROVIDER_NOT_VERIFIED",
        "Hanya penyedia les terverifikasi yang dapat mengajukan penarikan dana.",
        403
      );
    }

    const bankName = input.bankName?.trim() || provider.bankName?.trim() || "";
    const bankAccountNumber =
      input.bankAccountNumber?.trim() ||
      provider.bankAccountNumber?.trim() ||
      "";
    const bankAccountHolder =
      input.bankAccountHolder?.trim() ||
      provider.bankAccountHolder?.trim() ||
      "";

    if (!bankName || !bankAccountNumber || !bankAccountHolder) {
      throw new AppError(
        "BANK_ACCOUNT_REQUIRED",
        "Lengkapi informasi rekening bank sebelum mengajukan penarikan dana.",
        400
      );
    }

    const balances = await ledgerService.computeProviderBalances(
      tx,
      provider.id
    );
    if (
      balances.availableBalance <= 0 ||
      input.amount > balances.availableBalance
    ) {
      throw new AppError(
        "INSUFFICIENT_BALANCE",
        "Saldo tersedia tidak mencukupi untuk nominal penarikan tersebut.",
        400
      );
    }

    return tx.payoutRequest.create({
      data: {
        providerId: provider.id,
        amount: input.amount,
        bankName,
        bankAccountNumber,
        bankAccountHolder,
        status: "PENDING",
      },
    });
  });
}

export async function listAdminPayouts(query: {
  page: number;
  limit: number;
  status: PayoutStatus | "ALL";
}) {
  const where: Prisma.PayoutRequestWhereInput =
    query.status === "ALL" ? {} : { status: query.status };
  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.payoutRequest.count({ where }),
    prisma.payoutRequest.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        provider: {
          select: {
            id: true,
            name: true,
            slug: true,
            city: true,
            verificationStatus: true,
          },
        },
        processedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
    }),
  ]);

  return {
    items,
    meta: { page: query.page, limit: query.limit, total },
  };
}

export async function decideAdminPayout(
  adminUser: AuthUser,
  payoutId: string,
  input: {
    decision: "COMPLETED" | "REJECTED";
    transferReference?: string;
    reason?: string;
  }
) {
  const transferReference = input.transferReference?.trim() || "";
  const reason = input.reason?.trim() || "";

  if (input.decision === "COMPLETED" && !transferReference) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Nomor referensi transfer wajib diisi.",
      400
    );
  }
  if (input.decision === "REJECTED" && !reason) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Alasan penolakan penarikan wajib diisi.",
      400
    );
  }

  return withSerializedBookingTx(async (tx) => {
    const payout = await tx.payoutRequest.findUnique({
      where: { id: payoutId },
      include: {
        provider: { select: { id: true, ownerId: true, name: true } },
      },
    });
    if (!payout) {
      throw new AppError(
        "PAYOUT_NOT_FOUND",
        "Permintaan penarikan dana tidak ditemukan.",
        404
      );
    }
    if (payout.status !== "PENDING") {
      throw new AppError(
        "INVALID_PAYOUT_STATUS",
        "Hanya permintaan penarikan berstatus menunggu yang dapat diproses.",
        409
      );
    }

    if (input.decision === "COMPLETED") {
      const balances = await ledgerService.computeProviderBalances(
        tx,
        payout.providerId
      );
      const spendableBeforeThisPayout =
        balances.availableBalance + payout.amount;
      if (spendableBeforeThisPayout < payout.amount) {
        throw new AppError(
          "INSUFFICIENT_BALANCE_FOR_PAYOUT",
          "Saldo bersih penyedia les tidak lagi mencukupi untuk menyetujui penarikan ini.",
          409
        );
      }
    }

    const now = new Date();
    const guard = await tx.payoutRequest.updateMany({
      where: { id: payout.id, status: "PENDING" },
      data:
        input.decision === "COMPLETED"
          ? {
              status: "COMPLETED",
              transferReference,
              rejectionReason: null,
              processedById: adminUser.id,
              processedAt: now,
            }
          : {
              status: "REJECTED",
              rejectionReason: reason,
              processedById: adminUser.id,
              processedAt: now,
            },
    });
    if (guard.count === 0) {
      throw new AppError(
        "INVALID_PAYOUT_STATUS",
        "Status permintaan penarikan sudah berubah.",
        409
      );
    }

    if (input.decision === "COMPLETED") {
      await tx.ledgerEntry.create({
        data: {
          providerId: payout.providerId,
          payoutRequestId: payout.id,
          type: "PAYOUT_DEBIT",
          amount: -payout.amount,
          description: `Penarikan dana selesai (ref: ${transferReference})`,
        },
      });
    }

    await tx.notification.create({
      data: {
        userId: payout.provider.ownerId,
        type: "PAYOUT_DECISION",
        title:
          input.decision === "COMPLETED"
            ? "Penarikan Dana Selesai"
            : "Penarikan Dana Ditolak",
        body:
          input.decision === "COMPLETED"
            ? `Penarikan dana sebesar Rp ${payout.amount.toLocaleString("id-ID")} telah ditransfer dengan referensi ${transferReference}.`
            : `Penarikan dana sebesar Rp ${payout.amount.toLocaleString("id-ID")} ditolak: ${reason}. Saldo telah dikembalikan.`,
        link: "/provider/finance",
      },
    });

    return tx.payoutRequest.findUniqueOrThrow({
      where: { id: payout.id },
      include: {
        provider: {
          select: { id: true, name: true, slug: true },
        },
      },
    });
  });
}

export async function adminRefundInvoice(
  _adminUser: AuthUser,
  invoiceId: string,
  reason: string
) {
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new AppError("VALIDATION_ERROR", "Alasan refund wajib diisi.", 400);
  }

  return withSerializedBookingTx(async (tx) => {
    const invoice = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        provider: { select: { id: true, ownerId: true, name: true } },
        enrollment: {
          select: {
            id: true,
            consumedSessions: true,
            program: { select: { title: true } },
          },
        },
      },
    });
    if (!invoice) {
      throw new AppError("INVOICE_NOT_FOUND", "Tagihan tidak ditemukan.", 404);
    }
    if (invoice.status !== "PAID") {
      throw new AppError(
        "REFUND_NOT_ELIGIBLE",
        "Hanya tagihan berstatus lunas yang dapat di-refund.",
        409
      );
    }
    if (invoice.enrollment.consumedSessions > 0) {
      throw new AppError(
        "REFUND_NOT_ELIGIBLE",
        "Tagihan tidak dapat di-refund karena sesi kelas sudah mulai terpakai.",
        409
      );
    }

    const online = isOnlineMethod(invoice.paymentMethod);
    let refundReference: string | null = null;

    if (online) {
      const adapter = getPaymentGatewayAdapter(
        invoice.gatewayProvider ?? undefined
      );
      const refundResult = await adapter.refund(
        invoice.externalReference ?? invoice.invoiceNumber,
        invoice.amount,
        trimmedReason
      );
      if (refundResult.status === "FAILED") {
        throw new AppError(
          "REFUND_FAILED",
          "Gagal memproses refund ke payment gateway.",
          502
        );
      }
      refundReference = refundResult.refundReference;
    }

    const now = new Date();
    const guard = await tx.invoice.updateMany({
      where: { id: invoice.id, status: "PAID" },
      data: {
        status: "REFUNDED",
        refundedAt: now,
        refundReason: trimmedReason,
        refundReference,
      },
    });
    if (guard.count === 0) {
      throw new AppError(
        "REFUND_NOT_ELIGIBLE",
        "Status tagihan sudah berubah dan tidak dapat di-refund.",
        409
      );
    }

    if (online) {
      await ledgerService.recordOnlineRefundLedger(tx, {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        providerId: invoice.providerId,
        netProviderAmount: invoice.netProviderAmount,
        platformFeeAmount: invoice.platformFeeAmount,
      });
    }

    await tx.enrollment.update({
      where: { id: invoice.enrollmentId },
      data: {
        status: "CANCELLED",
        cancelReason: trimmedReason,
        cancelledAt: now,
      },
    });

    await tx.slotReservation.deleteMany({
      where: { enrollmentId: invoice.enrollmentId, status: "HELD" },
    });

    await tx.classSession.updateMany({
      where: {
        enrollmentId: invoice.enrollmentId,
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
        startAt: { gt: now },
        attendanceReports: { none: {} },
      },
      data: {
        status: "CANCELLED",
        cancelReason: trimmedReason,
      },
    });

    await tx.notification.createMany({
      data: [
        {
          userId: invoice.parentId,
          type: "REFUND_PROCESSED",
          title: "Refund Tagihan Diproses",
          body: `Refund untuk tagihan ${invoice.invoiceNumber} (${invoice.enrollment.program.title}) telah diproses: ${trimmedReason}.`,
          link: `/invoices/${invoice.id}`,
        },
        {
          userId: invoice.provider.ownerId,
          type: "REFUND_PROCESSED",
          title: "Tagihan Di-refund Admin",
          body: `Tagihan ${invoice.invoiceNumber} (${invoice.enrollment.program.title}) telah di-refund: ${trimmedReason}.`,
          link: "/provider/finance",
        },
      ],
    });

    const refreshed = await tx.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: invoiceDetailInclude,
    });
    return formatInvoiceDetail(refreshed);
  });
}
