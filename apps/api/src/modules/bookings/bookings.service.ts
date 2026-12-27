import crypto from "crypto";
import type { Prisma } from "@prisma/client";
import type { EnrollmentStatus } from "@terakoya/shared";
import { AppError } from "../../lib/response";
import type { AuthUser } from "../../middleware/auth";
import { getPlatformSettings } from "../admin/admin.service";
import {
  schedulingService,
  toJakartaDateKey,
} from "../scheduling/scheduling.service";
import {
  releaseExpiredInvoices,
  withRetryableTx,
  type DbClient,
} from "./expiry.service";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const INVOICE_SUFFIX_ALPHABET = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const ACTIVE_TRIAL_STATUSES = ["PENDING_PAYMENT", "ACTIVE", "COMPLETED"];

let bookingQueue: Promise<void> = Promise.resolve();

export async function withSerializedBookingTx<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  const prev = bookingQueue;
  let release!: () => void;
  bookingQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await prev;
  try {
    return await withRetryableTx(fn);
  } finally {
    release();
  }
}

async function generateUniqueInvoiceNumber(
  tx: DbClient,
  now: Date
): Promise<string> {
  const datePart = toJakartaDateKey(now).replace(/-/g, "");
  for (let attempt = 0; attempt < 10; attempt++) {
    const bytes = crypto.randomBytes(4);
    let suffix = "";
    for (let i = 0; i < 4; i++) {
      suffix += INVOICE_SUFFIX_ALPHABET[bytes[i] % INVOICE_SUFFIX_ALPHABET.length];
    }
    const candidate = `TRK-INV-${datePart}-${suffix}`;
    const exists = await tx.invoice.findUnique({
      where: { invoiceNumber: candidate },
      select: { id: true },
    });
    if (!exists) {
      return candidate;
    }
  }
  throw new AppError(
    "INVOICE_NUMBER_CONFLICT",
    "Gagal membuat nomor tagihan unik.",
    500
  );
}

async function getOwnedChildOrThrow(
  tx: DbClient,
  parentId: string,
  childId: string
) {
  const child = await tx.child.findUnique({
    where: { id: childId },
    select: { id: true, parentId: true, fullName: true },
  });
  if (!child) {
    throw new AppError("CHILD_NOT_FOUND", "Data anak tidak ditemukan.", 404);
  }
  if (child.parentId !== parentId) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses ke data anak ini.",
      403
    );
  }
  return child;
}

async function getPublishedProgramOrThrow(
  tx: DbClient,
  programId: string,
  expectedType: "GROUP" | "PRIVATE"
) {
  const program = await tx.program.findUnique({
    where: { id: programId },
    include: {
      provider: {
        select: { id: true, name: true, ownerId: true, isPublished: true },
      },
      tutor: {
        select: { id: true, isActive: true },
      },
      packageOptions: {
        where: { isActive: true },
        select: { id: true, label: true, sessionCount: true, price: true },
      },
    },
  });

  if (!program || !program.isActive || !program.provider.isPublished) {
    throw new AppError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
  }
  if (program.type !== expectedType) {
    throw new AppError(
      "INVALID_PROGRAM_TYPE",
      expectedType === "GROUP"
        ? "Program ini bukan kelas grup."
        : "Program ini bukan program privat.",
      400
    );
  }
  if (!program.tutor.isActive) {
    throw new AppError(
      "TUTOR_INACTIVE",
      "Tutor pengajar untuk program ini sedang tidak aktif.",
      409
    );
  }
  return program;
}

async function assertTrialNotUsed(
  tx: DbClient,
  childId: string,
  programId: string
): Promise<void> {
  const existingTrial = await tx.enrollment.findFirst({
    where: {
      childId,
      programId,
      isTrial: true,
      status: { in: ACTIVE_TRIAL_STATUSES },
    },
    select: { id: true },
  });
  if (existingTrial) {
    throw new AppError(
      "TRIAL_ALREADY_USED",
      "Anak ini sudah pernah menggunakan sesi trial untuk program tersebut.",
      409
    );
  }
}

async function createPendingInvoice(
  tx: DbClient,
  params: {
    enrollmentId: string;
    providerId: string;
    parentId: string;
    amount: number;
    expiresAt: Date;
    now: Date;
    programTitle: string;
  }
) {
  const invoiceNumber = await generateUniqueInvoiceNumber(tx, params.now);
  const invoice = await tx.invoice.create({
    data: {
      invoiceNumber,
      enrollmentId: params.enrollmentId,
      providerId: params.providerId,
      parentId: params.parentId,
      amount: params.amount,
      status: "UNPAID",
      expiresAt: params.expiresAt,
    },
  });

  await tx.notification.create({
    data: {
      userId: params.parentId,
      type: "INVOICE_CREATED",
      title: "Tagihan Pendaftaran Terbit",
      body: `Tagihan ${invoiceNumber} untuk program "${params.programTitle}" telah dibuat. Selesaikan pembayaran sebelum batas waktu berakhir.`,
      link: `/invoices/${invoice.id}`,
    },
  });

  return invoice;
}

export interface GroupBookingInput {
  childId: string;
  programId: string;
  startSessionId?: string;
  isTrial?: boolean;
}

export interface PrivateBookingInput {
  childId: string;
  programId: string;
  packageOptionId?: string;
  isTrial?: boolean;
  startAt: string;
}

export interface RenewEnrollmentInput {
  packageOptionId?: string;
  startSessionId?: string;
  startAt?: string;
}

export interface CancelEnrollmentInput {
  reason?: string;
}

export interface ListEnrollmentsQuery {
  page: number;
  limit: number;
  status?: EnrollmentStatus;
  childId?: string;
  programId?: string;
}

async function fetchUpcomingGroupSessions(
  tx: DbClient,
  programId: string,
  now: Date
) {
  return tx.classSession.findMany({
    where: {
      programId,
      status: { in: ["SCHEDULED", "RESCHEDULED"] },
      startAt: { gt: now },
    },
    orderBy: { startAt: "asc" },
    select: {
      id: true,
      programId: true,
      tutorId: true,
      startAt: true,
      endAt: true,
      status: true,
    },
  });
}

async function executeGroupBooking(
  tx: Prisma.TransactionClient,
  user: AuthUser,
  input: GroupBookingInput,
  options?: { renewedFromId?: string; defaultAfterDate?: Date }
) {
  const now = new Date();
  const isTrial = Boolean(input.isTrial);

  await releaseExpiredInvoices(tx);
  const child = await getOwnedChildOrThrow(tx, user.id, input.childId);
  const program = await getPublishedProgramOrThrow(tx, input.programId, "GROUP");

  await schedulingService.ensureRollingGroupSessions(tx, program.id);
  let upcomingSessions = await fetchUpcomingGroupSessions(tx, program.id, now);

  if (isTrial) {
    if (!program.trialEnabled) {
      throw new AppError(
        "TRIAL_NOT_AVAILABLE",
        "Program ini tidak menyediakan sesi trial.",
        400
      );
    }
    await assertTrialNotUsed(tx, child.id, program.id);
  }

  let startIndex = 0;
  if (input.startSessionId) {
    startIndex = upcomingSessions.findIndex((s) => s.id === input.startSessionId);
    if (startIndex === -1) {
      const target = await tx.classSession.findUnique({
        where: { id: input.startSessionId },
        select: { id: true, programId: true, status: true, startAt: true },
      });
      if (!target || target.programId !== program.id) {
        throw new AppError(
          "SESSION_NOT_FOUND",
          "Sesi kelas yang dipilih tidak ditemukan.",
          404
        );
      }
      throw new AppError(
        "SESSION_NOT_AVAILABLE",
        "Sesi kelas yang dipilih sudah dimulai atau dibatalkan.",
        409
      );
    }
  } else if (options?.defaultAfterDate) {
    const afterMs = options.defaultAfterDate.getTime();
    startIndex = upcomingSessions.findIndex(
      (s) => s.startAt.getTime() > afterMs
    );
    if (startIndex === -1) {
      await schedulingService.ensureRollingGroupSessions(
        tx,
        program.id,
        Math.min(52, Math.max(16, program.sessionsPerPackage + 12))
      );
      upcomingSessions = await fetchUpcomingGroupSessions(tx, program.id, now);
      startIndex = upcomingSessions.findIndex(
        (s) => s.startAt.getTime() > afterMs
      );
    }
  }

  if (upcomingSessions.length === 0 || startIndex === -1) {
    throw new AppError(
      "NO_UPCOMING_SESSIONS",
      "Belum ada sesi kelas grup mendatang yang tersedia.",
      409
    );
  }

  if (isTrial) {
    const targetSession = upcomingSessions[startIndex];
    const remainingSeats = await schedulingService.getGroupSessionRemainingSeats(
      tx,
      targetSession.id,
      program.maxStudents
    );
    if (remainingSeats < 1) {
      throw new AppError(
        "CAPACITY_FULL",
        "Kuota kursi untuk sesi trial ini sudah penuh.",
        409
      );
    }

    await schedulingService.assertNoChildConflict(tx, child.id, [
      { startAt: targetSession.startAt, endAt: targetSession.endAt },
    ]);

    if (program.trialPrice === 0) {
      const enrollment = await tx.enrollment.create({
        data: {
          providerId: program.providerId,
          programId: program.id,
          parentId: user.id,
          childId: child.id,
          trialSessionId: targetSession.id,
          renewedFromId: options?.renewedFromId ?? null,
          status: "ACTIVE",
          isTrial: true,
          totalSessions: 1,
          consumedSessions: 0,
          price: 0,
          startAt: targetSession.startAt,
          expiresAt: null,
        },
      });

      await tx.notification.create({
        data: {
          userId: user.id,
          type: "BOOKING_ACTIVE",
          title: "Sesi Trial Aktif",
          body: `Sesi trial gratis untuk ${child.fullName} di "${program.title}" telah aktif.`,
          link: `/parent/children/${child.id}`,
        },
      });

      return { enrollment, invoice: null, sessions: [targetSession] };
    }

    const settings = await getPlatformSettings(tx);
    const expiresAt = new Date(now.getTime() + settings.invoiceExpiryHours * HOUR_MS);

    const enrollment = await tx.enrollment.create({
      data: {
        providerId: program.providerId,
        programId: program.id,
        parentId: user.id,
        childId: child.id,
        trialSessionId: targetSession.id,
        renewedFromId: options?.renewedFromId ?? null,
        status: "PENDING_PAYMENT",
        isTrial: true,
        totalSessions: 1,
        consumedSessions: 0,
        price: program.trialPrice,
        startAt: targetSession.startAt,
        expiresAt,
      },
    });

    const invoice = await createPendingInvoice(tx, {
      enrollmentId: enrollment.id,
      providerId: program.providerId,
      parentId: user.id,
      amount: program.trialPrice,
      expiresAt,
      now,
      programTitle: program.title,
    });

    return { enrollment, invoice, sessions: [targetSession] };
  }

  // Full rolling group booking
  let windowSessions = upcomingSessions.slice(
    startIndex,
    startIndex + program.sessionsPerPackage
  );
  if (windowSessions.length < program.sessionsPerPackage) {
    const startSessionId = upcomingSessions[startIndex].id;
    await schedulingService.ensureRollingGroupSessions(
      tx,
      program.id,
      Math.min(52, Math.max(16, program.sessionsPerPackage + 12))
    );
    upcomingSessions = await fetchUpcomingGroupSessions(tx, program.id, now);
    startIndex = upcomingSessions.findIndex((s) => s.id === startSessionId);
    windowSessions =
      startIndex === -1
        ? []
        : upcomingSessions.slice(
            startIndex,
            startIndex + program.sessionsPerPackage
          );
  }

  if (windowSessions.length < program.sessionsPerPackage) {
    throw new AppError(
      "NO_UPCOMING_SESSIONS",
      "Sesi kelas mendatang belum mencukupi jumlah pertemuan paket ini.",
      409
    );
  }

  for (const session of windowSessions) {
    const remainingSeats = await schedulingService.getGroupSessionRemainingSeats(
      tx,
      session.id,
      program.maxStudents
    );
    if (remainingSeats < 1) {
      throw new AppError(
        "CAPACITY_FULL",
        "Kuota kursi kelas grup sudah penuh pada salah satu sesi dalam paket.",
        409
      );
    }
  }

  await schedulingService.assertNoChildConflict(
    tx,
    child.id,
    windowSessions.map((s) => ({ startAt: s.startAt, endAt: s.endAt }))
  );

  const settings = await getPlatformSettings(tx);
  const expiresAt = new Date(now.getTime() + settings.invoiceExpiryHours * HOUR_MS);

  const enrollment = await tx.enrollment.create({
    data: {
      providerId: program.providerId,
      programId: program.id,
      parentId: user.id,
      childId: child.id,
      renewedFromId: options?.renewedFromId ?? null,
      status: "PENDING_PAYMENT",
      isTrial: false,
      totalSessions: program.sessionsPerPackage,
      consumedSessions: 0,
      price: program.packagePrice,
      startAt: windowSessions[0].startAt,
      expiresAt,
    },
  });

  const invoice = await createPendingInvoice(tx, {
    enrollmentId: enrollment.id,
    providerId: program.providerId,
    parentId: user.id,
    amount: program.packagePrice,
    expiresAt,
    now,
    programTitle: program.title,
  });

  return { enrollment, invoice, sessions: windowSessions };
}

async function executePrivateBooking(
  tx: Prisma.TransactionClient,
  user: AuthUser,
  input: PrivateBookingInput,
  options?: { renewedFromId?: string }
) {
  const now = new Date();
  const isTrial = Boolean(input.isTrial);
  const startDate = new Date(input.startAt);
  if (Number.isNaN(startDate.getTime()) || startDate.getTime() <= now.getTime()) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Waktu mulai sesi harus di masa mendatang.",
      400
    );
  }

  await releaseExpiredInvoices(tx);
  const child = await getOwnedChildOrThrow(tx, user.id, input.childId);
  const program = await getPublishedProgramOrThrow(
    tx,
    input.programId,
    "PRIVATE"
  );

  let sessionCount: number;
  let price: number;
  let resolvedPackageOptionId: string | null = null;

  if (isTrial) {
    if (!program.trialEnabled) {
      throw new AppError(
        "TRIAL_NOT_AVAILABLE",
        "Program ini tidak menyediakan sesi trial.",
        400
      );
    }
    await assertTrialNotUsed(tx, child.id, program.id);
    sessionCount = 1;
    price = program.trialPrice;
  } else {
    if (!input.packageOptionId) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Pilihan paket wajib dipilih untuk program privat.",
        400
      );
    }
    const pkgOption = program.packageOptions.find(
      (opt) => opt.id === input.packageOptionId
    );
    if (!pkgOption) {
      throw new AppError(
        "PACKAGE_OPTION_NOT_FOUND",
        "Pilihan paket privat tidak ditemukan atau tidak aktif.",
        404
      );
    }
    sessionCount = pkgOption.sessionCount;
    price = pkgOption.price;
    resolvedPackageOptionId = pkgOption.id;
  }

  const intervals = await schedulingService.computeRecurringPrivateIntervals(
    tx,
    program.tutorId,
    startDate,
    program.durationMinutes,
    sessionCount
  );

  await schedulingService.assertNoChildConflict(tx, child.id, intervals);

  if (isTrial && price === 0) {
    const enrollment = await tx.enrollment.create({
      data: {
        providerId: program.providerId,
        programId: program.id,
        parentId: user.id,
        childId: child.id,
        packageOptionId: null,
        renewedFromId: options?.renewedFromId ?? null,
        status: "ACTIVE",
        isTrial: true,
        totalSessions: 1,
        consumedSessions: 0,
        price: 0,
        startAt: intervals[0].startAt,
        expiresAt: null,
      },
    });

    const session = await tx.classSession.create({
      data: {
        programId: program.id,
        tutorId: program.tutorId,
        enrollmentId: enrollment.id,
        startAt: intervals[0].startAt,
        endAt: intervals[0].endAt,
        status: "SCHEDULED",
      },
    });

    await tx.notification.create({
      data: {
        userId: user.id,
        type: "BOOKING_ACTIVE",
        title: "Sesi Trial Privat Aktif",
        body: `Sesi trial privat gratis untuk ${child.fullName} di "${program.title}" telah terjadwal.`,
        link: `/parent/children/${child.id}`,
      },
    });

    return {
      enrollment,
      invoice: null,
      slotReservations: [],
      sessions: [session],
    };
  }

  const settings = await getPlatformSettings(tx);
  const expiresAt = new Date(now.getTime() + settings.invoiceExpiryHours * HOUR_MS);

  const enrollment = await tx.enrollment.create({
    data: {
      providerId: program.providerId,
      programId: program.id,
      parentId: user.id,
      childId: child.id,
      packageOptionId: resolvedPackageOptionId,
      renewedFromId: options?.renewedFromId ?? null,
      status: "PENDING_PAYMENT",
      isTrial,
      totalSessions: sessionCount,
      consumedSessions: 0,
      price,
      startAt: intervals[0].startAt,
      expiresAt,
    },
  });

  await tx.slotReservation.createMany({
    data: intervals.map((interval) => ({
      enrollmentId: enrollment.id,
      programId: program.id,
      tutorId: program.tutorId,
      childId: child.id,
      startAt: interval.startAt,
      endAt: interval.endAt,
      status: "HELD",
      expiresAt,
    })),
  });

  const slotReservations = await tx.slotReservation.findMany({
    where: { enrollmentId: enrollment.id },
    orderBy: { startAt: "asc" },
  });

  const invoice = await createPendingInvoice(tx, {
    enrollmentId: enrollment.id,
    providerId: program.providerId,
    parentId: user.id,
    amount: price,
    expiresAt,
    now,
    programTitle: program.title,
  });

  return { enrollment, invoice, slotReservations, sessions: [] };
}

export async function createGroupBooking(
  user: AuthUser,
  input: GroupBookingInput
) {
  return withSerializedBookingTx((tx) =>
    executeGroupBooking(tx, user, input)
  );
}

export async function createPrivateBooking(
  user: AuthUser,
  input: PrivateBookingInput
) {
  return withSerializedBookingTx((tx) =>
    executePrivateBooking(tx, user, input)
  );
}

export async function renewEnrollment(
  user: AuthUser,
  enrollmentId: string,
  input: RenewEnrollmentInput
) {
  return withSerializedBookingTx(async (tx) => {
    await releaseExpiredInvoices(tx);

    const previous = await tx.enrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        program: { select: { id: true, type: true } },
        child: { select: { parentId: true } },
        trialSession: { select: { id: true, startAt: true } },
        privateSessions: {
          where: { status: { in: ["SCHEDULED", "RESCHEDULED", "COMPLETED"] } },
          orderBy: { startAt: "desc" },
          take: 1,
          select: { startAt: true },
        },
      },
    });

    if (!previous) {
      throw new AppError(
        "ENROLLMENT_NOT_FOUND",
        "Data pendaftaran tidak ditemukan.",
        404
      );
    }
    if (previous.parentId !== user.id || previous.child.parentId !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "Anda tidak memiliki akses ke pendaftaran ini.",
        403
      );
    }
    if (previous.status !== "ACTIVE" && previous.status !== "COMPLETED") {
      throw new AppError(
        "INVALID_ENROLLMENT_STATUS",
        "Hanya pendaftaran aktif atau selesai yang dapat diperpanjang.",
        409
      );
    }

    if (previous.program.type === "GROUP") {
      let defaultAfterDate: Date | undefined;
      if (!input.startSessionId && previous.status === "ACTIVE") {
        if (previous.isTrial && previous.trialSession) {
          defaultAfterDate = previous.trialSession.startAt;
        } else if (!previous.isTrial && previous.startAt) {
          const remaining = Math.max(
            0,
            previous.totalSessions - previous.consumedSessions
          );
          if (remaining > 0) {
            const covered = await tx.classSession.findMany({
              where: {
                programId: previous.programId,
                status: { in: ["SCHEDULED", "RESCHEDULED"] },
                startAt: { gte: previous.startAt },
              },
              orderBy: { startAt: "asc" },
              take: remaining,
              select: { startAt: true },
            });
            if (covered.length > 0) {
              defaultAfterDate = covered[covered.length - 1].startAt;
            }
          }
        }
      }

      return executeGroupBooking(
        tx,
        user,
        {
          childId: previous.childId,
          programId: previous.programId,
          startSessionId: input.startSessionId,
          isTrial: false,
        },
        { renewedFromId: previous.id, defaultAfterDate }
      );
    }

    if (!input.packageOptionId) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Pilihan paket wajib diisi untuk perpanjangan program privat.",
        400
      );
    }

    let startAtIso = input.startAt;
    if (!startAtIso) {
      const latestSession = previous.privateSessions[0];
      if (!latestSession) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Waktu mulai wajib diisi untuk perpanjangan program privat.",
          400
        );
      }
      const nowMs = Date.now();
      let candidateMs = latestSession.startAt.getTime() + 7 * DAY_MS;
      while (candidateMs <= nowMs) {
        candidateMs += 7 * DAY_MS;
      }
      startAtIso = new Date(candidateMs).toISOString();
    }

    return executePrivateBooking(
      tx,
      user,
      {
        childId: previous.childId,
        programId: previous.programId,
        packageOptionId: input.packageOptionId,
        isTrial: false,
        startAt: startAtIso,
      },
      { renewedFromId: previous.id }
    );
  });
}

export async function cancelEnrollment(
  user: AuthUser,
  enrollmentId: string,
  input: CancelEnrollmentInput
) {
  return withSerializedBookingTx(async (tx) => {
    const now = new Date();
    await releaseExpiredInvoices(tx);

    const enrollment = await tx.enrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        provider: { select: { id: true, ownerId: true, name: true } },
        child: { select: { id: true, parentId: true, fullName: true } },
        program: { select: { id: true, title: true } },
        invoice: {
          select: {
            id: true,
            status: true,
            invoiceNumber: true,
            paymentMethod: true,
          },
        },
      },
    });

    if (!enrollment) {
      throw new AppError(
        "ENROLLMENT_NOT_FOUND",
        "Data pendaftaran tidak ditemukan.",
        404
      );
    }

    const trimmedReason = input.reason?.trim() || null;

    if (user.role === "PARENT") {
      if (
        enrollment.parentId !== user.id ||
        enrollment.child.parentId !== user.id
      ) {
        throw new AppError(
          "FORBIDDEN",
          "Anda tidak memiliki akses untuk membatalkan pendaftaran ini.",
          403
        );
      }
      if (enrollment.status !== "PENDING_PAYMENT") {
        throw new AppError(
          "CANNOT_CANCEL_ENROLLMENT",
          "Orang tua hanya dapat membatalkan pendaftaran sebelum pembayaran lunas.",
          409
        );
      }
      if (
        enrollment.invoice &&
        enrollment.invoice.status === "AWAITING_VERIFICATION" &&
        enrollment.invoice.paymentMethod === "MANUAL_TRANSFER"
      ) {
        throw new AppError(
          "INVOICE_AWAITING_VERIFICATION",
          "Pendaftaran tidak dapat dibatalkan saat bukti transfer manual sedang diverifikasi oleh penyedia les.",
          409
        );
      }
    } else if (user.role === "PROVIDER_OWNER") {
      if (enrollment.provider.ownerId !== user.id) {
        throw new AppError(
          "FORBIDDEN",
          "Anda tidak memiliki akses untuk membatalkan pendaftaran ini.",
          403
        );
      }
      if (!trimmedReason) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Alasan pembatalan wajib diisi.",
          400
        );
      }
      if (
        enrollment.status !== "PENDING_PAYMENT" &&
        enrollment.status !== "ACTIVE"
      ) {
        throw new AppError(
          "CANNOT_CANCEL_ENROLLMENT",
          "Pendaftaran dengan status ini tidak dapat dibatalkan.",
          409
        );
      }
    } else {
      throw new AppError(
        "FORBIDDEN",
        "Anda tidak memiliki akses untuk membatalkan pendaftaran ini.",
        403
      );
    }

    const enrollmentGuard = await tx.enrollment.updateMany({
      where: {
        id: enrollment.id,
        status:
          user.role === "PARENT"
            ? "PENDING_PAYMENT"
            : { in: ["PENDING_PAYMENT", "ACTIVE"] },
      },
      data: {
        status: "CANCELLED",
        cancelReason: trimmedReason,
        cancelledAt: now,
      },
    });
    if (enrollmentGuard.count === 0) {
      throw new AppError(
        "CANNOT_CANCEL_ENROLLMENT",
        "Status pendaftaran sudah berubah dan tidak dapat dibatalkan.",
        409
      );
    }

    if (
      enrollment.invoice &&
      (enrollment.invoice.status === "UNPAID" ||
        enrollment.invoice.status === "AWAITING_VERIFICATION")
    ) {
      const invoiceGuard = await tx.invoice.updateMany({
        where: {
          id: enrollment.invoice.id,
          status: { in: ["UNPAID", "AWAITING_VERIFICATION"] },
          ...(user.role === "PARENT"
            ? {
                NOT: {
                  status: "AWAITING_VERIFICATION",
                  paymentMethod: "MANUAL_TRANSFER",
                },
              }
            : {}),
        },
        data: { status: "CANCELLED" },
      });

      if (invoiceGuard.count === 0) {
        const currentInvoice = await tx.invoice.findUnique({
          where: { id: enrollment.invoice.id },
          select: { status: true, paymentMethod: true },
        });
        if (
          user.role === "PARENT" &&
          currentInvoice?.status === "AWAITING_VERIFICATION" &&
          currentInvoice.paymentMethod === "MANUAL_TRANSFER"
        ) {
          throw new AppError(
            "INVOICE_AWAITING_VERIFICATION",
            "Pendaftaran tidak dapat dibatalkan saat bukti transfer manual sedang diverifikasi oleh penyedia les.",
            409
          );
        }
        if (currentInvoice?.status === "PAID") {
          throw new AppError(
            "CANNOT_CANCEL_ENROLLMENT",
            "Tagihan sudah lunas dan tidak dapat dibatalkan melalui pembatalan mandiri.",
            409
          );
        }
      }
    }

    const updated = await tx.enrollment.findUniqueOrThrow({
      where: { id: enrollment.id },
      include: {
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            amount: true,
            status: true,
            expiresAt: true,
          },
        },
      },
    });

    await tx.slotReservation.deleteMany({
      where: { enrollmentId: enrollment.id, status: "HELD" },
    });

    await tx.classSession.updateMany({
      where: {
        enrollmentId: enrollment.id,
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
        startAt: { gt: now },
        attendanceReports: { none: {} },
      },
      data: {
        status: "CANCELLED",
        cancelReason: trimmedReason ?? "Pendaftaran dibatalkan",
      },
    });

    if (user.role === "PROVIDER_OWNER") {
      await tx.notification.create({
        data: {
          userId: enrollment.parentId,
          type: "SESSION_CANCELLED",
          title: "Pendaftaran Dibatalkan Penyedia Les",
          body: `Pendaftaran ${enrollment.child.fullName} untuk "${enrollment.program.title}" dibatalkan: ${trimmedReason}`,
          link: `/parent/children/${enrollment.child.id}`,
        },
      });
    }

    return updated;
  });
}

export async function listEnrollments(
  user: AuthUser,
  query: ListEnrollmentsQuery
) {
  await releaseExpiredInvoices();

  const where: Prisma.EnrollmentWhereInput = {};

  if (user.role === "PARENT") {
    where.parentId = user.id;
  } else if (user.role === "PROVIDER_OWNER") {
    where.provider = { ownerId: user.id };
  } else if (user.role !== "PLATFORM_ADMIN") {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses ke daftar pendaftaran.",
      403
    );
  }

  if (query.status) {
    where.status = query.status;
  }
  if (query.childId) {
    where.childId = query.childId;
  }
  if (query.programId) {
    where.programId = query.programId;
  }

  const skip = (query.page - 1) * query.limit;

  const [total, items] = await withRetryableTx(async (tx) =>
    Promise.all([
      tx.enrollment.count({ where }),
      tx.enrollment.findMany({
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
              district: true,
              verificationStatus: true,
            },
          },
          program: {
            select: {
              id: true,
              title: true,
              type: true,
              level: true,
              durationMinutes: true,
              sessionsPerPackage: true,
              packagePrice: true,
              maxStudents: true,
              subject: { select: { id: true, name: true, slug: true } },
              tutor: { select: { id: true, displayName: true } },
            },
          },
          child: {
            select: {
              id: true,
              fullName: true,
              level: true,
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
          invoice: {
            select: {
              id: true,
              invoiceNumber: true,
              amount: true,
              status: true,
              paymentMethod: true,
              expiresAt: true,
              paidAt: true,
            },
          },
          slotReservations: {
            orderBy: { startAt: "asc" },
            select: {
              id: true,
              startAt: true,
              endAt: true,
              status: true,
              expiresAt: true,
            },
          },
          privateSessions: {
            orderBy: { startAt: "asc" },
            select: {
              id: true,
              startAt: true,
              endAt: true,
              status: true,
            },
          },
        },
      }),
    ])
  );

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
    },
  };
}
