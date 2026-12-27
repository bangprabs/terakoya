import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "../../lib/prisma";

export type DbClient = Prisma.TransactionClient | PrismaClient;

const MAX_TX_RETRIES = 5;
const TX_OPTIONS = {
  maxWait: 10000,
  timeout: 15000,
} as const;

export function isRetryableTxError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2034") {
      return true;
    }
  }
  if (err instanceof Error) {
    return /SQLITE_BUSY|database is locked|write conflict|deadlock/i.test(
      err.message
    );
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetryableTx<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_TX_RETRIES; attempt++) {
    try {
      return await prisma.$transaction(fn, TX_OPTIONS);
    } catch (err) {
      if (!isRetryableTxError(err) || attempt === MAX_TX_RETRIES - 1) {
        throw err;
      }
      lastError = err;
      const delayMs = 25 * (attempt + 1) + Math.floor(Math.random() * 25);
      await sleep(delayMs);
    }
  }
  throw lastError;
}

async function runReleaseExpired(db: DbClient, now: Date): Promise<number> {
  const expiredInvoices = await db.invoice.findMany({
    where: {
      status: { in: ["UNPAID", "AWAITING_VERIFICATION"] },
      expiresAt: { lte: now },
    },
    select: {
      id: true,
      enrollmentId: true,
    },
  });

  if (expiredInvoices.length === 0) {
    return 0;
  }

  const invoiceIds = expiredInvoices.map((inv) => inv.id);
  const enrollmentIds = expiredInvoices.map((inv) => inv.enrollmentId);

  const updatedInvoices = await db.invoice.updateMany({
    where: {
      id: { in: invoiceIds },
      status: { in: ["UNPAID", "AWAITING_VERIFICATION"] },
      expiresAt: { lte: now },
    },
    data: { status: "EXPIRED" },
  });

  if (updatedInvoices.count === 0) {
    return 0;
  }

  await db.enrollment.updateMany({
    where: {
      id: { in: enrollmentIds },
      status: "PENDING_PAYMENT",
      invoice: { status: "EXPIRED" },
    },
    data: { status: "EXPIRED" },
  });

  await db.slotReservation.deleteMany({
    where: {
      enrollmentId: { in: enrollmentIds },
      status: "HELD",
      enrollment: { status: "EXPIRED" },
    },
  });

  return updatedInvoices.count;
}

export async function releaseExpiredInvoices(tx?: DbClient): Promise<number> {
  const now = new Date();
  if (tx) {
    return runReleaseExpired(tx, now);
  }
  return withRetryableTx((innerTx) => runReleaseExpired(innerTx, now));
}
