import type { Prisma } from "@prisma/client";
import type { AttendanceStatus, SessionStatus } from "@terakoya/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";
import type { AuthUser } from "../../middleware/auth";
import { withSerializedBookingTx } from "../bookings/bookings.service";
import { notifyUser } from "../notifications/notifications.service";
import {
  addDaysToDateKey,
  jakartaDateTimeToUtc,
  parseDateInputToJakartaKey,
  schedulingService,
} from "../scheduling/scheduling.service";

const HOUR_MS = 60 * 60 * 1000;
const RESCHEDULE_CUTOFF_MS = 12 * HOUR_MS;
const AUTO_EXCUSED_RESCHEDULE_NOTE =
  "Izin otomatis karena bentrok jadwal saat kelas grup dijadwalkan ulang.";

const ATTENDANCE_LABELS_ID: Record<AttendanceStatus, string> = {
  PRESENT: "Hadir",
  LATE: "Terlambat",
  EXCUSED: "Izin",
  ABSENT: "Tidak Hadir",
};

function consumesQuota(attendance: string): boolean {
  return (
    attendance === "PRESENT" ||
    attendance === "LATE" ||
    attendance === "ABSENT"
  );
}

function formatJakartaSchedule(date: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function parseRangeBound(input: string, isEnd: boolean): Date {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const key = parseDateInputToJakartaKey(trimmed);
    return isEnd
      ? jakartaDateTimeToUtc(addDaysToDateKey(key, 1), 0)
      : jakartaDateTimeToUtc(key, 0);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError("VALIDATION_ERROR", "Format tanggal tidak valid.", 400);
  }
  return parsed;
}

function assertSessionStaffAccess(
  user: AuthUser,
  session: {
    tutorId: string;
    program: { provider: { ownerId: string } };
  }
): void {
  if (user.role === "PROVIDER_OWNER") {
    if (session.program.provider.ownerId === user.id) {
      return;
    }
  } else if (user.role === "TUTOR") {
    if (user.tutorId && session.tutorId === user.tutorId) {
      return;
    }
  }
  throw new AppError(
    "FORBIDDEN",
    "Anda tidak memiliki akses untuk mengelola sesi ini.",
    403
  );
}

export interface ListTutorSessionsQuery {
  scope?: "mine" | "provider";
  from?: string;
  to?: string;
  status?: SessionStatus;
}

export interface SessionReportItemInput {
  childId: string;
  enrollmentId: string;
  attendance: AttendanceStatus;
  comprehensionScore?: number | null;
  homework?: string | null;
  parentNote?: string | null;
}

export interface SubmitSessionReportInput {
  topicSummary: string;
  classNotes?: string | null;
  reports: SessionReportItemInput[];
}

export interface RescheduleSessionInput {
  newStartAt: string;
  reason?: string | null;
}

export interface MonitoringQuery {
  programId?: string;
  month?: string;
}

interface RosterEntry {
  childId: string;
  childName: string;
  childLevel: string;
  enrollmentId: string;
  enrollmentStatus: string;
  isTrial: boolean;
  totalSessions: number;
  consumedSessions: number;
  parentId: string;
  parentName: string;
  parentPhone: string | null;
  report: {
    id: string;
    attendance: string;
    comprehensionScore: number | null;
    homework: string | null;
    parentNote: string | null;
    createdAt: Date;
    updatedAt: Date;
  } | null;
}

export async function listTutorSessions(
  user: AuthUser,
  query: ListTutorSessionsQuery
) {
  const scope = query.scope ?? "mine";
  if (scope === "provider" && user.role !== "PROVIDER_OWNER") {
    throw new AppError(
      "FORBIDDEN",
      "Hanya pemilik penyedia les yang dapat melihat seluruh sesi penyedia.",
      403
    );
  }

  const where: Prisma.ClassSessionWhereInput = {};
  if (scope === "provider") {
    if (!user.providerId) {
      return [];
    }
    where.program = { providerId: user.providerId };
  } else {
    if (!user.tutorId) {
      return [];
    }
    where.tutorId = user.tutorId;
  }

  if (query.status) {
    where.status = query.status;
  }

  if (query.from || query.to) {
    const startAtFilter: Prisma.DateTimeFilter = {};
    if (query.from) {
      startAtFilter.gte = parseRangeBound(query.from, false);
    }
    if (query.to) {
      const trimmedTo = query.to.trim();
      const endDate = parseRangeBound(trimmedTo, true);
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedTo)) {
        startAtFilter.lt = endDate;
      } else {
        startAtFilter.lte = endDate;
      }
    }
    where.startAt = startAtFilter;
  }

  const sessions = await prisma.classSession.findMany({
    where,
    orderBy: { startAt: "asc" },
    include: {
      program: {
        select: {
          id: true,
          title: true,
          type: true,
          level: true,
          durationMinutes: true,
          maxStudents: true,
          subject: { select: { id: true, name: true, slug: true } },
          provider: { select: { id: true, name: true, slug: true } },
        },
      },
      tutor: {
        select: { id: true, displayName: true },
      },
      enrollment: {
        select: {
          id: true,
          status: true,
          isTrial: true,
          totalSessions: true,
          consumedSessions: true,
          child: {
            select: {
              id: true,
              fullName: true,
              level: true,
              parentId: true,
              parent: { select: { id: true, fullName: true, phone: true } },
            },
          },
        },
      },
      attendanceReports: {
        include: {
          child: {
            select: {
              id: true,
              fullName: true,
              level: true,
              parentId: true,
              parent: { select: { id: true, fullName: true, phone: true } },
            },
          },
          enrollment: {
            select: {
              id: true,
              status: true,
              isTrial: true,
              totalSessions: true,
              consumedSessions: true,
            },
          },
        },
      },
    },
  });

  if (sessions.length === 0) {
    return [];
  }

  const groupProgramIds = Array.from(
    new Set(
      sessions
        .filter((s) => s.program.type === "GROUP")
        .map((s) => s.programId)
    )
  );

  const [groupEnrollments, groupSessions] =
    groupProgramIds.length > 0
      ? await Promise.all([
          prisma.enrollment.findMany({
            where: {
              programId: { in: groupProgramIds },
              status: "ACTIVE",
            },
            select: {
              id: true,
              programId: true,
              status: true,
              isTrial: true,
              trialSessionId: true,
              totalSessions: true,
              consumedSessions: true,
              startAt: true,
              expiresAt: true,
              invoice: { select: { status: true, expiresAt: true } },
              child: {
                select: {
                  id: true,
                  fullName: true,
                  level: true,
                  parentId: true,
                  parent: { select: { id: true, fullName: true, phone: true } },
                },
              },
            },
          }),
          prisma.classSession.findMany({
            where: {
              programId: { in: groupProgramIds },
              status: { in: ["SCHEDULED", "RESCHEDULED"] },
            },
            orderBy: { startAt: "asc" },
            select: {
              id: true,
              programId: true,
              startAt: true,
              endAt: true,
              status: true,
            },
          }),
        ])
      : [[], []];

  const enrollmentsByProgram = new Map<string, typeof groupEnrollments>();
  for (const e of groupEnrollments) {
    const list = enrollmentsByProgram.get(e.programId) ?? [];
    list.push(e);
    enrollmentsByProgram.set(e.programId, list);
  }

  const sessionsByProgram = new Map<string, typeof groupSessions>();
  for (const gs of groupSessions) {
    const list = sessionsByProgram.get(gs.programId) ?? [];
    list.push(gs);
    sessionsByProgram.set(gs.programId, list);
  }

  const now = new Date();

  return sessions.map((session) => {
    const rosterMap = new Map<string, RosterEntry>();

    // Always include existing attendance reports (covers COMPLETED and EXCUSED records).
    for (const rep of session.attendanceReports) {
      rosterMap.set(rep.childId, {
        childId: rep.childId,
        childName: rep.child.fullName,
        childLevel: rep.child.level,
        enrollmentId: rep.enrollmentId,
        enrollmentStatus: rep.enrollment.status,
        isTrial: rep.enrollment.isTrial,
        totalSessions: rep.enrollment.totalSessions,
        consumedSessions: rep.enrollment.consumedSessions,
        parentId: rep.child.parentId,
        parentName: rep.child.parent.fullName,
        parentPhone: rep.child.parent.phone,
        report: {
          id: rep.id,
          attendance: rep.attendance,
          comprehensionScore: rep.comprehensionScore,
          homework: rep.homework,
          parentNote: rep.parentNote,
          createdAt: rep.createdAt,
          updatedAt: rep.updatedAt,
        },
      });
    }

    if (session.program.type === "PRIVATE") {
      if (
        session.enrollment &&
        session.enrollment.status === "ACTIVE" &&
        !rosterMap.has(session.enrollment.child.id)
      ) {
        const e = session.enrollment;
        rosterMap.set(e.child.id, {
          childId: e.child.id,
          childName: e.child.fullName,
          childLevel: e.child.level,
          enrollmentId: e.id,
          enrollmentStatus: e.status,
          isTrial: e.isTrial,
          totalSessions: e.totalSessions,
          consumedSessions: e.consumedSessions,
          parentId: e.child.parentId,
          parentName: e.child.parent.fullName,
          parentPhone: e.child.parent.phone,
          report: null,
        });
      }
    } else if (
      session.status === "SCHEDULED" ||
      session.status === "RESCHEDULED"
    ) {
      const enrollments = enrollmentsByProgram.get(session.programId) ?? [];
      const ordered = sessionsByProgram.get(session.programId) ?? [];
      for (const e of enrollments) {
        if (rosterMap.has(e.child.id)) {
          continue;
        }
        if (
          schedulingService.doesEnrollmentCoverGroupSession(
            e,
            session,
            ordered,
            now
          )
        ) {
          rosterMap.set(e.child.id, {
            childId: e.child.id,
            childName: e.child.fullName,
            childLevel: e.child.level,
            enrollmentId: e.id,
            enrollmentStatus: e.status,
            isTrial: e.isTrial,
            totalSessions: e.totalSessions,
            consumedSessions: e.consumedSessions,
            parentId: e.child.parentId,
            parentName: e.child.parent.fullName,
            parentPhone: e.child.parent.phone,
            report: null,
          });
        }
      }
    }

    const roster = Array.from(rosterMap.values()).sort((a, b) =>
      a.childName.localeCompare(b.childName, "id")
    );

    return {
      id: session.id,
      programId: session.programId,
      tutorId: session.tutorId,
      enrollmentId: session.enrollmentId,
      startAt: session.startAt,
      endAt: session.endAt,
      status: session.status,
      topicSummary: session.topicSummary,
      classNotes: session.classNotes,
      cancelReason: session.cancelReason,
      rescheduleReason: session.rescheduleReason,
      completedAt: session.completedAt,
      program: session.program,
      tutor: session.tutor,
      attendanceReports: session.attendanceReports.map((rep) => ({
        id: rep.id,
        sessionId: rep.sessionId,
        enrollmentId: rep.enrollmentId,
        childId: rep.childId,
        attendance: rep.attendance,
        comprehensionScore: rep.comprehensionScore,
        homework: rep.homework,
        parentNote: rep.parentNote,
        createdAt: rep.createdAt,
        updatedAt: rep.updatedAt,
      })),
      roster,
    };
  });
}

export async function submitSessionReport(
  user: AuthUser,
  sessionId: string,
  input: SubmitSessionReportInput
) {
  const seenChildren = new Set<string>();
  for (const item of input.reports) {
    if (seenChildren.has(item.childId)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Terdapat duplikasi data anak pada laporan sesi.",
        400
      );
    }
    seenChildren.add(item.childId);
  }

  return withSerializedBookingTx(async (tx) => {
    const session = await tx.classSession.findUnique({
      where: { id: sessionId },
      include: {
        program: {
          select: {
            id: true,
            title: true,
            type: true,
            providerId: true,
            provider: { select: { ownerId: true } },
          },
        },
        attendanceReports: true,
      },
    });

    if (!session) {
      throw new AppError("SESSION_NOT_FOUND", "Sesi kelas tidak ditemukan.", 404);
    }

    assertSessionStaffAccess(user, session);

    if (session.status === "CANCELLED") {
      throw new AppError(
        "SESSION_CANCELLED",
        "Tidak dapat mengisi laporan untuk sesi yang telah dibatalkan.",
        409
      );
    }

    const wasCompleted = session.status === "COMPLETED";
    const now = new Date();
    const existingReportByChild = new Map(
      session.attendanceReports.map((r) => [r.childId, r])
    );

    const updatedEnrollments: Array<{
      id: string;
      status: string;
      consumedSessions: number;
      totalSessions: number;
    }> = [];

    for (const item of input.reports) {
      const enrollment = await tx.enrollment.findUnique({
        where: { id: item.enrollmentId },
        include: {
          child: { select: { id: true, fullName: true, parentId: true } },
        },
      });

      if (!enrollment) {
        throw new AppError(
          "ENROLLMENT_NOT_FOUND",
          "Data pendaftaran murid tidak ditemukan.",
          404
        );
      }
      if (enrollment.childId !== item.childId) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Data anak tidak sesuai dengan pendaftaran yang dipilih.",
          400
        );
      }
      if (enrollment.programId !== session.programId) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Pendaftaran tidak sesuai dengan program sesi ini.",
          400
        );
      }
      if (
        session.program.type === "PRIVATE" &&
        session.enrollmentId &&
        enrollment.id !== session.enrollmentId
      ) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Pendaftaran tidak sesuai dengan sesi privat ini.",
          400
        );
      }

      const existingReport = existingReportByChild.get(item.childId);
      if (existingReport && existingReport.enrollmentId !== item.enrollmentId) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Laporan yang sudah ada terikat pada pendaftaran berbeda dan tidak dapat dipindahkan.",
          400
        );
      }
      if (
        enrollment.status !== "ACTIVE" &&
        !(enrollment.status === "COMPLETED" && existingReport)
      ) {
        throw new AppError(
          "INVALID_ENROLLMENT_STATUS",
          "Hanya pendaftaran aktif yang dapat dicatat laporannya.",
          409
        );
      }

      const oldConsumed = existingReport
        ? consumesQuota(existingReport.attendance)
          ? 1
          : 0
        : 0;
      const newConsumed = consumesQuota(item.attendance) ? 1 : 0;
      const delta = newConsumed - oldConsumed;
      const nextConsumed = Math.max(0, enrollment.consumedSessions + delta);

      if (delta > 0 && nextConsumed > enrollment.totalSessions) {
        throw new AppError(
          "ENROLLMENT_QUOTA_EXCEEDED",
          "Jumlah sesi terpakai akan melebihi total kuota pendaftaran.",
          409
        );
      }

      await tx.sessionAttendanceReport.upsert({
        where: {
          sessionId_childId: {
            sessionId: session.id,
            childId: item.childId,
          },
        },
        update: {
          enrollmentId: enrollment.id,
          attendance: item.attendance,
          comprehensionScore: item.comprehensionScore ?? null,
          homework: item.homework ?? null,
          parentNote: item.parentNote ?? null,
        },
        create: {
          sessionId: session.id,
          enrollmentId: enrollment.id,
          childId: item.childId,
          attendance: item.attendance,
          comprehensionScore: item.comprehensionScore ?? null,
          homework: item.homework ?? null,
          parentNote: item.parentNote ?? null,
        },
      });

      let nextStatus = enrollment.status;
      let completedAt = enrollment.completedAt;

      if (nextConsumed >= enrollment.totalSessions && enrollment.status === "ACTIVE") {
        nextStatus = "COMPLETED";
        completedAt = enrollment.completedAt ?? now;
      } else if (
        nextConsumed < enrollment.totalSessions &&
        enrollment.status === "COMPLETED"
      ) {
        nextStatus = "ACTIVE";
        completedAt = null;
      }

      if (delta !== 0 || nextStatus !== enrollment.status) {
        const updatedEnrollment = await tx.enrollment.update({
          where: { id: enrollment.id },
          data: {
            consumedSessions: nextConsumed,
            status: nextStatus,
            completedAt,
          },
          select: {
            id: true,
            status: true,
            consumedSessions: true,
            totalSessions: true,
          },
        });
        updatedEnrollments.push(updatedEnrollment);
      } else {
        updatedEnrollments.push({
          id: enrollment.id,
          status: enrollment.status,
          consumedSessions: enrollment.consumedSessions,
          totalSessions: enrollment.totalSessions,
        });
      }

      const attendanceLabel = ATTENDANCE_LABELS_ID[item.attendance];
      await notifyUser(tx, {
        userId: enrollment.child.parentId,
        type: "SESSION_REPORT",
        title: wasCompleted
          ? "Laporan Belajar Diperbarui"
          : "Laporan Belajar Baru",
        body: `Laporan belajar ${enrollment.child.fullName} untuk "${session.program.title}" (${attendanceLabel}): ${input.topicSummary}`,
        link: `/parent/children/${enrollment.child.id}`,
      });
    }

    const updatedSession = await tx.classSession.update({
      where: { id: session.id },
      data: {
        topicSummary: input.topicSummary,
        classNotes:
          input.classNotes === undefined ? session.classNotes : input.classNotes,
        status: "COMPLETED",
        completedAt: session.completedAt ?? now,
      },
      include: {
        attendanceReports: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    return {
      session: updatedSession,
      updatedEnrollments,
    };
  });
}

async function findCoveredActiveGroupEnrollments(
  tx: Prisma.TransactionClient,
  session: {
    id: string;
    programId: string;
    startAt: Date;
    endAt: Date;
    status: string;
  },
  now: Date
) {
  const [orderedSessions, enrollments] = await Promise.all([
    tx.classSession.findMany({
      where: {
        programId: session.programId,
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
      },
      orderBy: { startAt: "asc" },
      select: {
        id: true,
        programId: true,
        startAt: true,
        endAt: true,
        status: true,
      },
    }),
    tx.enrollment.findMany({
      where: {
        programId: session.programId,
        status: { in: ["ACTIVE", "PENDING_PAYMENT"] },
      },
      include: {
        child: { select: { id: true, fullName: true, parentId: true } },
        invoice: { select: { status: true, expiresAt: true } },
      },
    }),
  ]);

  return enrollments.filter((e) =>
    schedulingService.doesEnrollmentCoverGroupSession(
      e,
      session,
      orderedSessions,
      now
    )
  );
}

export async function cancelSession(
  user: AuthUser,
  sessionId: string,
  reason: string
) {
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Alasan pembatalan sesi wajib diisi.",
      400
    );
  }

  return withSerializedBookingTx(async (tx) => {
    const now = new Date();
    const session = await tx.classSession.findUnique({
      where: { id: sessionId },
      include: {
        program: {
          select: {
            id: true,
            title: true,
            type: true,
            provider: { select: { ownerId: true } },
          },
        },
        enrollment: {
          include: {
            child: { select: { id: true, fullName: true, parentId: true } },
          },
        },
      },
    });

    if (!session) {
      throw new AppError("SESSION_NOT_FOUND", "Sesi kelas tidak ditemukan.", 404);
    }

    assertSessionStaffAccess(user, session);

    if (session.status !== "SCHEDULED" && session.status !== "RESCHEDULED") {
      throw new AppError(
        "INVALID_SESSION_STATUS",
        "Hanya sesi terjadwal atau terjadwal ulang yang dapat dibatalkan.",
        409
      );
    }

    const affectedByParent = new Map<string, { childNames: string[]; link: string }>();

    if (session.program.type === "PRIVATE") {
      if (
        session.enrollment &&
        (session.enrollment.status === "ACTIVE" ||
          session.enrollment.status === "PENDING_PAYMENT")
      ) {
        affectedByParent.set(session.enrollment.child.parentId, {
          childNames: [session.enrollment.child.fullName],
          link: `/parent/children/${session.enrollment.child.id}`,
        });
      }
    } else {
      const covered = await findCoveredActiveGroupEnrollments(tx, session, now);
      for (const e of covered) {
        const entry = affectedByParent.get(e.child.parentId) ?? {
          childNames: [],
          link: `/parent/children/${e.child.id}`,
        };
        entry.childNames.push(e.child.fullName);
        affectedByParent.set(e.child.parentId, entry);
      }
    }

    const guard = await tx.classSession.updateMany({
      where: {
        id: session.id,
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
      },
      data: {
        status: "CANCELLED",
        cancelReason: trimmedReason,
      },
    });
    if (guard.count === 0) {
      throw new AppError(
        "INVALID_SESSION_STATUS",
        "Status sesi sudah berubah.",
        409
      );
    }

    if (session.program.type === "GROUP") {
      await schedulingService.ensureRollingGroupSessions(tx, session.programId, 12);
    }

    const whenLabel = formatJakartaSchedule(session.startAt);
    for (const [parentId, info] of affectedByParent.entries()) {
      const names = info.childNames.join(", ");
      await notifyUser(tx, {
        userId: parentId,
        type: "SESSION_CANCELLED",
        title: "Sesi Kelas Dibatalkan",
        body:
          session.program.type === "GROUP"
            ? `Sesi "${session.program.title}" (${whenLabel}) untuk ${names} dibatalkan: ${trimmedReason}. Kuota sesi tidak berkurang dan otomatis berlanjut ke sesi berikutnya.`
            : `Sesi privat "${session.program.title}" (${whenLabel}) untuk ${names} dibatalkan: ${trimmedReason}. Kuota sesi tetap utuh dan jadwal pengganti akan segera diatur.`,
        link: info.link,
      });
    }

    const updated = await tx.classSession.findUniqueOrThrow({
      where: { id: session.id },
    });

    return {
      session: updated,
      makeupRequired: session.program.type === "PRIVATE",
      notifiedParentCount: affectedByParent.size,
    };
  });
}

export async function rescheduleSession(
  user: AuthUser,
  sessionId: string,
  input: RescheduleSessionInput
) {
  const newStart = new Date(input.newStartAt);
  if (Number.isNaN(newStart.getTime())) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Format waktu jadwal baru tidak valid.",
      400
    );
  }
  const now = new Date();
  if (newStart.getTime() <= now.getTime()) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Waktu jadwal baru harus berada di masa mendatang.",
      400
    );
  }

  const trimmedReason = input.reason?.trim() || null;

  return withSerializedBookingTx(async (tx) => {
    const session = await tx.classSession.findUnique({
      where: { id: sessionId },
      include: {
        program: {
          select: {
            id: true,
            title: true,
            type: true,
            provider: { select: { ownerId: true } },
          },
        },
        tutor: {
          select: { id: true, userId: true, displayName: true },
        },
        enrollment: {
          include: {
            child: { select: { id: true, fullName: true, parentId: true } },
          },
        },
      },
    });

    if (!session) {
      throw new AppError("SESSION_NOT_FOUND", "Sesi kelas tidak ditemukan.", 404);
    }
    if (session.status !== "SCHEDULED" && session.status !== "RESCHEDULED") {
      throw new AppError(
        "INVALID_SESSION_STATUS",
        "Hanya sesi terjadwal atau terjadwal ulang yang dapat dijadwalkan ulang.",
        409
      );
    }

    const durationMs = session.endAt.getTime() - session.startAt.getTime();
    const newEnd = new Date(newStart.getTime() + durationMs);
    const oldWhen = formatJakartaSchedule(session.startAt);
    const newWhen = formatJakartaSchedule(newStart);

    if (session.program.type === "PRIVATE") {
      const isParent = user.role === "PARENT";
      if (isParent) {
        if (!session.enrollment || session.enrollment.parentId !== user.id) {
          throw new AppError(
            "FORBIDDEN",
            "Anda tidak memiliki akses untuk menjadwalkan ulang sesi ini.",
            403
          );
        }
        if (session.startAt.getTime() - now.getTime() < RESCHEDULE_CUTOFF_MS) {
          throw new AppError(
            "RESCHEDULE_CUTOFF_PASSED",
            "Jadwal ulang sesi privat oleh orang tua hanya dapat dilakukan maksimal 12 jam sebelum sesi dimulai.",
            400
          );
        }
        await schedulingService.assertWithinTutorAvailability(
          tx,
          session.tutorId,
          newStart,
          newEnd
        );
      } else {
        assertSessionStaffAccess(user, session);
      }

      await schedulingService.assertNoTutorSlotConflict(
        tx,
        session.tutorId,
        [{ startAt: newStart, endAt: newEnd }],
        session.id
      );

      if (session.enrollment?.childId) {
        await schedulingService.assertNoChildConflict(
          tx,
          session.enrollment.childId,
          [{ startAt: newStart, endAt: newEnd }],
          session.id
        );
      }

      const guard = await tx.classSession.updateMany({
        where: {
          id: session.id,
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
        },
        data: {
          startAt: newStart,
          endAt: newEnd,
          status: "RESCHEDULED",
          rescheduleReason: trimmedReason,
        },
      });
      if (guard.count === 0) {
        throw new AppError(
          "INVALID_SESSION_STATUS",
          "Status sesi sudah berubah.",
          409
        );
      }

      const reasonSuffix = trimmedReason ? ` Alasan: ${trimmedReason}.` : "";
      if (isParent) {
        const recipients = new Set<string>([session.tutor.userId]);
        if (session.program.provider.ownerId !== user.id) {
          recipients.add(session.program.provider.ownerId);
        }
        for (const recipientId of recipients) {
          await notifyUser(tx, {
            userId: recipientId,
            type: "SESSION_RESCHEDULED",
            title: "Jadwal Sesi Privat Digeser Orang Tua",
            body: `Sesi "${session.program.title}" untuk ${session.enrollment!.child.fullName} dipindahkan dari ${oldWhen} ke ${newWhen}.${reasonSuffix}`,
            link: "/tutor/sessions",
          });
        }
      } else if (session.enrollment) {
        await notifyUser(tx, {
          userId: session.enrollment.parentId,
          type: "SESSION_RESCHEDULED",
          title: "Jadwal Sesi Privat Diperbarui",
          body: `Sesi "${session.program.title}" untuk ${session.enrollment.child.fullName} dipindahkan dari ${oldWhen} ke ${newWhen}.${reasonSuffix}`,
          link: `/parent/children/${session.enrollment.child.id}`,
        });
      }

      const updated = await tx.classSession.findUniqueOrThrow({
        where: { id: session.id },
      });

      return {
        session: updated,
        warnings: [] as Array<{ childId: string; childName: string; reason: string }>,
      };
    }

    // GROUP session reschedule
    if (user.role === "PARENT") {
      throw new AppError(
        "FORBIDDEN",
        "Hanya tutor atau pemilik penyedia les yang dapat menjadwalkan ulang kelas grup.",
        403
      );
    }
    assertSessionStaffAccess(user, session);

    await schedulingService.assertNoTutorSlotConflict(
      tx,
      session.tutorId,
      [{ startAt: newStart, endAt: newEnd }],
      session.id,
      session.programId
    );

    const coveredEnrollments = await findCoveredActiveGroupEnrollments(
      tx,
      session,
      now
    );

    const warnings: Array<{ childId: string; childName: string; reason: string }> = [];
    const conflictedEnrollments = new Set<string>();

    for (const enrollment of coveredEnrollments) {
      try {
        await schedulingService.assertNoChildConflict(
          tx,
          enrollment.childId,
          [{ startAt: newStart, endAt: newEnd }],
          session.id
        );
      } catch (err) {
        if (err instanceof AppError && err.code === "CHILD_SCHEDULE_CONFLICT") {
          warnings.push({
            childId: enrollment.childId,
            childName: enrollment.child.fullName,
            reason:
              "Anak sudah memiliki jadwal kelas lain yang bertabrakan pada waktu baru.",
          });
          conflictedEnrollments.add(enrollment.id);
        } else {
          throw err;
        }
      }
    }

    const guard = await tx.classSession.updateMany({
      where: {
        id: session.id,
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
      },
      data: {
        startAt: newStart,
        endAt: newEnd,
        status: "RESCHEDULED",
        rescheduleReason: trimmedReason,
      },
    });
    if (guard.count === 0) {
      throw new AppError(
        "INVALID_SESSION_STATUS",
        "Status sesi sudah berubah.",
        409
      );
    }

    for (const enrollment of coveredEnrollments) {
      const isConflicted = conflictedEnrollments.has(enrollment.id);
      if (isConflicted && enrollment.status === "ACTIVE") {
        await tx.sessionAttendanceReport.upsert({
          where: {
            sessionId_childId: {
              sessionId: session.id,
              childId: enrollment.childId,
            },
          },
          update: {
            enrollmentId: enrollment.id,
            attendance: "EXCUSED",
            parentNote: AUTO_EXCUSED_RESCHEDULE_NOTE,
          },
          create: {
            sessionId: session.id,
            enrollmentId: enrollment.id,
            childId: enrollment.childId,
            attendance: "EXCUSED",
            parentNote: AUTO_EXCUSED_RESCHEDULE_NOTE,
          },
        });
      } else if (!isConflicted) {
        await tx.sessionAttendanceReport.deleteMany({
          where: {
            sessionId: session.id,
            childId: enrollment.childId,
            attendance: "EXCUSED",
            parentNote: AUTO_EXCUSED_RESCHEDULE_NOTE,
          },
        });
      }

      const reasonSuffix = trimmedReason ? ` Alasan: ${trimmedReason}.` : "";
      const body = isConflicted
        ? enrollment.status === "ACTIVE"
          ? `Sesi "${session.program.title}" untuk ${enrollment.child.fullName} dipindahkan dari ${oldWhen} ke ${newWhen}.${reasonSuffix} Karena bentrok dengan jadwal lain, kehadiran ${enrollment.child.fullName} otomatis dicatat Izin dan tidak memotong kuota sesi.`
          : `Sesi "${session.program.title}" untuk ${enrollment.child.fullName} dipindahkan dari ${oldWhen} ke ${newWhen}.${reasonSuffix} Jadwal baru ini bertabrakan dengan jadwal lain milik ${enrollment.child.fullName}. Mohon periksa kembali sebelum menyelesaikan pembayaran.`
        : `Sesi "${session.program.title}" untuk ${enrollment.child.fullName} dipindahkan dari ${oldWhen} ke ${newWhen}.${reasonSuffix}`;

      await notifyUser(tx, {
        userId: enrollment.child.parentId,
        type: "SESSION_RESCHEDULED",
        title: isConflicted
          ? "Jadwal Grup Berubah (Bentrok Jadwal Anak)"
          : "Jadwal Kelas Grup Diperbarui",
        body,
        link: `/parent/children/${enrollment.child.id}`,
      });
    }

    const updated = await tx.classSession.findUniqueOrThrow({
      where: { id: session.id },
    });

    return {
      session: updated,
      warnings,
    };
  });
}

function getJakartaMonthBounds(month: string): { start: Date; end: Date } {
  const [year, mon] = month.split("-").map(Number);
  const startKey = `${year}-${String(mon).padStart(2, "0")}-01`;
  const nextYear = mon === 12 ? year + 1 : year;
  const nextMon = mon === 12 ? 1 : mon + 1;
  const endKey = `${nextYear}-${String(nextMon).padStart(2, "0")}-01`;
  return {
    start: jakartaDateTimeToUtc(startKey, 0),
    end: jakartaDateTimeToUtc(endKey, 0),
  };
}

export async function getChildMonitoring(
  user: AuthUser,
  childId: string,
  query: MonitoringQuery
) {
  const child = await prisma.child.findUnique({
    where: { id: childId },
    select: {
      id: true,
      parentId: true,
      fullName: true,
      birthDate: true,
      level: true,
      schoolName: true,
      notes: true,
    },
  });

  if (!child) {
    throw new AppError("CHILD_NOT_FOUND", "Data anak tidak ditemukan.", 404);
  }
  if (user.role === "PARENT" && child.parentId !== user.id) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses ke data pemantauan anak ini.",
      403
    );
  }

  const now = new Date();
  const programFilter = query.programId ? { programId: query.programId } : {};

  const reportWhere: Prisma.SessionAttendanceReportWhereInput = {
    childId: child.id,
    ...(query.programId || query.month
      ? {
          session: {
            ...(query.programId ? { programId: query.programId } : {}),
            ...(query.month
              ? (() => {
                  const bounds = getJakartaMonthBounds(query.month);
                  return { startAt: { gte: bounds.start, lt: bounds.end } };
                })()
              : {}),
          },
        }
      : {}),
  };

  const [activeEnrollmentsRaw, reportsRaw] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        childId: child.id,
        status: "ACTIVE",
        ...programFilter,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        programId: true,
        status: true,
        isTrial: true,
        trialSessionId: true,
        totalSessions: true,
        consumedSessions: true,
        startAt: true,
        expiresAt: true,
        invoice: { select: { status: true, expiresAt: true } },
        program: {
          select: {
            id: true,
            title: true,
            type: true,
            level: true,
            durationMinutes: true,
            subject: { select: { id: true, name: true, slug: true } },
            provider: {
              select: { id: true, name: true, slug: true, city: true, district: true },
            },
            tutor: { select: { id: true, displayName: true } },
          },
        },
      },
    }),
    prisma.sessionAttendanceReport.findMany({
      where: reportWhere,
      orderBy: { session: { startAt: "desc" } },
      select: {
        id: true,
        sessionId: true,
        enrollmentId: true,
        attendance: true,
        comprehensionScore: true,
        homework: true,
        parentNote: true,
        createdAt: true,
        updatedAt: true,
        session: {
          select: {
            id: true,
            startAt: true,
            endAt: true,
            status: true,
            topicSummary: true,
            classNotes: true,
            tutor: { select: { id: true, displayName: true } },
            program: {
              select: {
                id: true,
                title: true,
                type: true,
                level: true,
                subject: { select: { id: true, name: true, slug: true } },
                provider: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                    city: true,
                    district: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const activeEnrollments = activeEnrollmentsRaw.map(
    ({ invoice: _inv, trialSessionId: _ts, expiresAt: _exp, ...e }) => ({
      ...e,
      remainingSessions: Math.max(0, e.totalSessions - e.consumedSessions),
    })
  );

  // Build upcoming sessions from ACTIVE private and group enrollments
  const privateEnrollmentIds = activeEnrollmentsRaw
    .filter((e) => e.program.type === "PRIVATE")
    .map((e) => e.id);
  const groupEnrollments = activeEnrollmentsRaw.filter(
    (e) => e.program.type === "GROUP"
  );
  const groupProgramIds = Array.from(
    new Set(groupEnrollments.map((e) => e.programId))
  );

  const [privateUpcoming, groupProgramSessions] = await Promise.all([
    privateEnrollmentIds.length > 0
      ? prisma.classSession.findMany({
          where: {
            enrollmentId: { in: privateEnrollmentIds },
            status: { in: ["SCHEDULED", "RESCHEDULED"] },
            endAt: { gt: now },
          },
          orderBy: { startAt: "asc" },
          select: {
            id: true,
            enrollmentId: true,
            startAt: true,
            endAt: true,
            status: true,
            tutor: { select: { id: true, displayName: true } },
            program: {
              select: {
                id: true,
                title: true,
                type: true,
                level: true,
                subject: { select: { id: true, name: true, slug: true } },
                provider: {
                  select: { id: true, name: true, slug: true, city: true, district: true },
                },
              },
            },
          },
        })
      : [],
    groupProgramIds.length > 0
      ? prisma.classSession.findMany({
          where: {
            programId: { in: groupProgramIds },
            status: { in: ["SCHEDULED", "RESCHEDULED"] },
          },
          orderBy: { startAt: "asc" },
          select: {
            id: true,
            programId: true,
            startAt: true,
            endAt: true,
            status: true,
            tutor: { select: { id: true, displayName: true } },
            program: {
              select: {
                id: true,
                title: true,
                type: true,
                level: true,
                subject: { select: { id: true, name: true, slug: true } },
                provider: {
                  select: { id: true, name: true, slug: true, city: true, district: true },
                },
              },
            },
          },
        })
      : [],
  ]);

  const upcomingSessions: Array<{
    id: string;
    enrollmentId: string | null;
    isTrial: boolean;
    startAt: Date;
    endAt: Date;
    status: string;
    tutor: { id: string; displayName: string };
    program: (typeof privateUpcoming)[number]["program"];
  }> = [];

  const trialByEnrollment = new Map(
    activeEnrollmentsRaw.map((e) => [e.id, e.isTrial])
  );

  for (const ps of privateUpcoming) {
    upcomingSessions.push({
      id: ps.id,
      enrollmentId: ps.enrollmentId,
      isTrial: ps.enrollmentId ? (trialByEnrollment.get(ps.enrollmentId) ?? false) : false,
      startAt: ps.startAt,
      endAt: ps.endAt,
      status: ps.status,
      tutor: ps.tutor,
      program: ps.program,
    });
  }

  const groupSessionsByProgram = new Map<string, typeof groupProgramSessions>();
  for (const gs of groupProgramSessions) {
    const list = groupSessionsByProgram.get(gs.programId) ?? [];
    list.push(gs);
    groupSessionsByProgram.set(gs.programId, list);
  }

  const seenUpcomingSessionIds = new Set(upcomingSessions.map((s) => s.id));
  for (const enrollment of groupEnrollments) {
    const ordered = groupSessionsByProgram.get(enrollment.programId) ?? [];
    for (const gs of ordered) {
      if (gs.endAt.getTime() <= now.getTime()) {
        continue;
      }
      if (seenUpcomingSessionIds.has(gs.id)) {
        continue;
      }
      if (
        schedulingService.doesEnrollmentCoverGroupSession(
          enrollment,
          gs,
          ordered,
          now
        )
      ) {
        seenUpcomingSessionIds.add(gs.id);
        upcomingSessions.push({
          id: gs.id,
          enrollmentId: enrollment.id,
          isTrial: enrollment.isTrial,
          startAt: gs.startAt,
          endAt: gs.endAt,
          status: gs.status,
          tutor: gs.tutor,
          program: gs.program,
        });
      }
    }
  }

  upcomingSessions.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

  // Timeline & stats
  const timeline = reportsRaw.map((rep) => ({
    id: rep.id,
    sessionId: rep.sessionId,
    enrollmentId: rep.enrollmentId,
    sessionDate: rep.session.startAt,
    startAt: rep.session.startAt,
    endAt: rep.session.endAt,
    sessionStatus: rep.session.status,
    attendance: rep.attendance,
    comprehensionScore: rep.comprehensionScore,
    homework: rep.homework,
    parentNote: rep.parentNote,
    topicSummary: rep.session.topicSummary,
    classNotes: rep.session.classNotes,
    program: rep.session.program,
    tutor: rep.session.tutor,
    createdAt: rep.createdAt,
    updatedAt: rep.updatedAt,
  }));

  let attended = 0;
  let nonExcusedCount = 0;
  let completedSessions = 0;
  let scoreSum = 0;
  let scoreCount = 0;

  const subjectBuckets = new Map<
    string,
    {
      subjectId: string;
      subjectName: string;
      subjectSlug: string;
      totalSessions: number;
      attended: number;
      nonExcusedCount: number;
      scoreSum: number;
      scoreCount: number;
    }
  >();

  for (const item of timeline) {
    if (item.sessionStatus === "COMPLETED") {
      completedSessions++;
    }
    const isAttended =
      item.attendance === "PRESENT" || item.attendance === "LATE";
    const isNonExcused = item.attendance !== "EXCUSED";

    if (isAttended) attended++;
    if (isNonExcused) nonExcusedCount++;
    if (item.comprehensionScore !== null) {
      scoreSum += item.comprehensionScore;
      scoreCount++;
    }

    const subj = item.program.subject;
    const bucket = subjectBuckets.get(subj.id) ?? {
      subjectId: subj.id,
      subjectName: subj.name,
      subjectSlug: subj.slug,
      totalSessions: 0,
      attended: 0,
      nonExcusedCount: 0,
      scoreSum: 0,
      scoreCount: 0,
    };
    bucket.totalSessions++;
    if (isAttended) bucket.attended++;
    if (isNonExcused) bucket.nonExcusedCount++;
    if (item.comprehensionScore !== null) {
      bucket.scoreSum += item.comprehensionScore;
      bucket.scoreCount++;
    }
    subjectBuckets.set(subj.id, bucket);
  }

  const attendanceRate =
    nonExcusedCount > 0
      ? Math.round((attended / nonExcusedCount) * 1000) / 10
      : 0;
  const avgComprehension =
    scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 100) / 100 : null;

  const bySubject = Array.from(subjectBuckets.values()).map((b) => ({
    subjectId: b.subjectId,
    subjectName: b.subjectName,
    subjectSlug: b.subjectSlug,
    totalSessions: b.totalSessions,
    attendanceRate:
      b.nonExcusedCount > 0
        ? Math.round((b.attended / b.nonExcusedCount) * 1000) / 10
        : 0,
    avgComprehension:
      b.scoreCount > 0
        ? Math.round((b.scoreSum / b.scoreCount) * 100) / 100
        : null,
  }));

  return {
    child,
    upcomingSessions,
    activeEnrollments,
    stats: {
      attendanceRate,
      totalRecordedSessions: timeline.length,
      completedSessions,
      avgComprehension,
      bySubject,
    },
    timeline,
  };
}
