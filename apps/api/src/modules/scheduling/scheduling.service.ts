import type { Prisma, PrismaClient } from "@prisma/client";
import type { ScheduleRuleInput } from "@terakoya/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";
import type { AuthUser } from "../../middleware/auth";
import { releaseExpiredInvoices } from "../bookings/expiry.service";

export type DbClient = Prisma.TransactionClient | PrismaClient;

export const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const MAX_PRIVATE_SLOT_QUERY_DAYS = 62;
const DEFAULT_SLOT_STEP_MINUTES = 30;
const MAX_BLACKOUT_SKIP_WEEKS = 104;

export interface TimeInterval {
  startAt: Date;
  endAt: Date;
}

interface MinuteWindow {
  startMinute: number;
  endMinute: number;
}

interface DaySegment {
  dateKey: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

interface EnrollmentSeatRecord {
  id: string;
  programId: string;
  status: string;
  isTrial: boolean;
  trialSessionId: string | null;
  totalSessions: number;
  consumedSessions: number;
  startAt: Date | null;
  expiresAt: Date | null;
  invoice: {
    status: string;
    expiresAt: Date;
  } | null;
}

interface SessionTimingRecord {
  id: string;
  programId: string;
  startAt: Date;
  endAt: Date;
  status: string;
}

export function isValidCalendarDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    return false;
  }
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function toJakartaDateKey(date: Date): string {
  const shifted = new Date(date.getTime() + JAKARTA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function diffDaysBetweenDateKeys(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const [ty, tm, td] = toKey.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / DAY_MS);
}

export function dayOfWeekOfDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function jakartaDateTimeToUtc(
  dateKey: string,
  minuteOfDay: number
): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minuteOfDay) - JAKARTA_OFFSET_MS);
}

export function parseDateInputToJakartaKey(input: string | Date): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      if (!isValidCalendarDateKey(trimmed)) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Tanggal kalender tidak valid.",
          400
        );
      }
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError("VALIDATION_ERROR", "Format tanggal tidak valid.", 400);
    }
    return toJakartaDateKey(parsed);
  }

  if (Number.isNaN(input.getTime())) {
    throw new AppError("VALIDATION_ERROR", "Format tanggal tidak valid.", 400);
  }
  return toJakartaDateKey(input);
}

export function normalizeBlackoutDate(input: string | Date): Date {
  const key = parseDateInputToJakartaKey(input);
  return new Date(`${key}T00:00:00.000Z`);
}

function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function splitIntervalIntoJakartaDays(
  startAt: Date,
  endAt: Date
): DaySegment[] {
  if (endAt.getTime() <= startAt.getTime()) {
    return [];
  }

  const segments: DaySegment[] = [];
  let cursorKey = toJakartaDateKey(startAt);
  const lastMs = endAt.getTime() - 1;
  const endKey = toJakartaDateKey(new Date(lastMs));

  while (cursorKey <= endKey) {
    const dayStartMs = jakartaDateTimeToUtc(cursorKey, 0).getTime();
    const segStartMs = Math.max(startAt.getTime(), dayStartMs);
    const segEndMs = Math.min(endAt.getTime(), dayStartMs + DAY_MS);

    if (segEndMs > segStartMs) {
      const startMinute = (segStartMs - dayStartMs) / MINUTE_MS;
      const endMinute = (segEndMs - dayStartMs) / MINUTE_MS;
      segments.push({
        dateKey: cursorKey,
        dayOfWeek: dayOfWeekOfDateKey(cursorKey),
        startMinute,
        endMinute,
      });
    }

    cursorKey = addDaysToDateKey(cursorKey, 1);
  }

  return segments;
}

function mergeMinuteWindowsByDay(
  rows: Array<{ dayOfWeek: number; startMinute: number; endMinute: number }>
): Map<number, MinuteWindow[]> {
  const byDay = new Map<number, MinuteWindow[]>();
  for (const row of rows) {
    const list = byDay.get(row.dayOfWeek) ?? [];
    list.push({ startMinute: row.startMinute, endMinute: row.endMinute });
    byDay.set(row.dayOfWeek, list);
  }

  for (const [day, list] of byDay.entries()) {
    list.sort((a, b) => a.startMinute - b.startMinute);
    const merged: MinuteWindow[] = [];
    for (const win of list) {
      const prev = merged[merged.length - 1];
      if (prev && win.startMinute <= prev.endMinute) {
        prev.endMinute = Math.max(prev.endMinute, win.endMinute);
      } else {
        merged.push({ ...win });
      }
    }
    byDay.set(day, merged);
  }

  return byDay;
}

function isSegmentWithinAvailability(
  segment: DaySegment,
  availByDay: Map<number, MinuteWindow[]>
): boolean {
  const windows = availByDay.get(segment.dayOfWeek) ?? [];
  return windows.some(
    (w) =>
      segment.startMinute >= w.startMinute && segment.endMinute <= w.endMinute
  );
}

function doesSegmentOverlapRules(
  segment: DaySegment,
  rulesByDay: Map<number, MinuteWindow[]>
): boolean {
  const rules = rulesByDay.get(segment.dayOfWeek) ?? [];
  return rules.some((r) =>
    intervalsOverlap(
      segment.startMinute,
      segment.endMinute,
      r.startMinute,
      r.endMinute
    )
  );
}

function buildRulesByDay(
  rules: Array<{ dayOfWeek: number; startMinute: number; endMinute: number }>
): Map<number, MinuteWindow[]> {
  const byDay = new Map<number, MinuteWindow[]>();
  for (const rule of rules) {
    const list = byDay.get(rule.dayOfWeek) ?? [];
    list.push({ startMinute: rule.startMinute, endMinute: rule.endMinute });
    byDay.set(rule.dayOfWeek, list);
  }
  return byDay;
}

export function isEnrollmentHoldingSeat(
  enrollment: EnrollmentSeatRecord,
  now: Date
): boolean {
  if (enrollment.status === "ACTIVE") {
    return true;
  }
  if (enrollment.status !== "PENDING_PAYMENT") {
    return false;
  }
  if (enrollment.invoice) {
    if (enrollment.invoice.status === "PAID") {
      return true;
    }
    if (
      enrollment.invoice.status === "EXPIRED" ||
      enrollment.invoice.status === "CANCELLED" ||
      enrollment.invoice.status === "REFUNDED"
    ) {
      return false;
    }
    return enrollment.invoice.expiresAt.getTime() > now.getTime();
  }
  if (enrollment.expiresAt) {
    return enrollment.expiresAt.getTime() > now.getTime();
  }
  return true;
}

export function doesEnrollmentCoverGroupSession(
  enrollment: EnrollmentSeatRecord,
  targetSession: SessionTimingRecord,
  orderedSessionsForProgram: SessionTimingRecord[],
  now: Date
): boolean {
  if (!isEnrollmentHoldingSeat(enrollment, now)) {
    return false;
  }
  if (enrollment.isTrial) {
    return enrollment.trialSessionId === targetSession.id;
  }

  const remaining = enrollment.totalSessions - enrollment.consumedSessions;
  if (remaining <= 0) {
    return false;
  }

  let eligibleSessions: SessionTimingRecord[];
  if (enrollment.startAt !== null) {
    const startMs = enrollment.startAt.getTime();
    if (targetSession.startAt.getTime() < startMs) {
      return false;
    }
    eligibleSessions = orderedSessionsForProgram.filter(
      (s) => s.startAt.getTime() >= startMs
    );
  } else {
    const nowMs = now.getTime();
    if (targetSession.endAt.getTime() <= nowMs) {
      return false;
    }
    eligibleSessions = orderedSessionsForProgram.filter(
      (s) => s.endAt.getTime() > nowMs
    );
  }

  const idx = eligibleSessions.findIndex((s) => s.id === targetSession.id);
  return idx >= 0 && idx < remaining;
}

function getIntervalBounds(intervals: TimeInterval[]): {
  minStart: Date;
  maxEnd: Date;
} {
  let minMs = intervals[0].startAt.getTime();
  let maxMs = intervals[0].endAt.getTime();
  for (let i = 1; i < intervals.length; i++) {
    minMs = Math.min(minMs, intervals[i].startAt.getTime());
    maxMs = Math.max(maxMs, intervals[i].endAt.getTime());
  }
  return { minStart: new Date(minMs), maxEnd: new Date(maxMs) };
}

function hasInternalIntervalOverlap(intervals: TimeInterval[]): boolean {
  if (intervals.length < 2) {
    return false;
  }
  const sorted = [...intervals].sort(
    (a, b) => a.startAt.getTime() - b.startAt.getTime()
  );
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startAt.getTime() < sorted[i - 1].endAt.getTime()) {
      return true;
    }
  }
  return false;
}

function assertValidIntervals(intervals: TimeInterval[]): void {
  for (const interval of intervals) {
    if (
      Number.isNaN(interval.startAt.getTime()) ||
      Number.isNaN(interval.endAt.getTime()) ||
      interval.endAt.getTime() <= interval.startAt.getTime()
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Rentang waktu jadwal tidak valid.",
        400
      );
    }
  }
}

function assertProgramPubliclyAccessible(
  provider: { ownerId: string; isPublished: boolean },
  user: AuthUser | undefined,
  notFoundMessage: string
): void {
  const canPreviewDraft =
    user !== undefined &&
    (user.role === "PLATFORM_ADMIN" || user.id === provider.ownerId);
  if (!provider.isPublished && !canPreviewDraft) {
    throw new AppError("PROGRAM_NOT_FOUND", notFoundMessage, 404);
  }
}

export async function assertNoTutorRuleConflict(
  tx: DbClient,
  tutorId: string,
  rules: ScheduleRuleInput[],
  excludeProgramId?: string
): Promise<void> {
  if (rules.length === 0) {
    return;
  }

  for (const rule of rules) {
    if (rule.startMinute >= rule.endMinute) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Jam selesai harus setelah jam mulai.",
        400
      );
    }
  }

  const submittedByDay = buildRulesByDay(rules);
  for (const list of submittedByDay.values()) {
    list.sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < list.length; i++) {
      if (list[i].startMinute < list[i - 1].endMinute) {
        throw new AppError(
          "SCHEDULE_CONFLICT",
          "Terdapat jadwal mingguan yang bertabrakan.",
          409
        );
      }
    }
  }

  const existingRules = await tx.programScheduleRule.findMany({
    where: {
      program: {
        tutorId,
        isActive: true,
        type: "GROUP",
        ...(excludeProgramId ? { id: { not: excludeProgramId } } : {}),
      },
    },
    select: {
      dayOfWeek: true,
      startMinute: true,
      endMinute: true,
      program: { select: { id: true, title: true } },
    },
  });

  for (const newRule of rules) {
    for (const existing of existingRules) {
      if (
        existing.dayOfWeek === newRule.dayOfWeek &&
        intervalsOverlap(
          newRule.startMinute,
          newRule.endMinute,
          existing.startMinute,
          existing.endMinute
        )
      ) {
        throw new AppError(
          "SCHEDULE_CONFLICT",
          `Jadwal bertabrakan dengan program "${existing.program.title}".`,
          409
        );
      }
    }
  }

  const now = new Date();
  const [sessions, reservations] = await Promise.all([
    tx.classSession.findMany({
      where: {
        tutorId,
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
        endAt: { gt: now },
        ...(excludeProgramId ? { programId: { not: excludeProgramId } } : {}),
      },
      select: { id: true, startAt: true, endAt: true },
    }),
    tx.slotReservation.findMany({
      where: {
        tutorId,
        status: "HELD",
        endAt: { gt: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        enrollment: { status: { in: ["ACTIVE", "PENDING_PAYMENT"] } },
        ...(excludeProgramId ? { programId: { not: excludeProgramId } } : {}),
      },
      select: { id: true, startAt: true, endAt: true },
    }),
  ]);

  for (const busy of [...sessions, ...reservations]) {
    const segments = splitIntervalIntoJakartaDays(busy.startAt, busy.endAt);
    for (const seg of segments) {
      if (doesSegmentOverlapRules(seg, submittedByDay)) {
        throw new AppError(
          "SCHEDULE_CONFLICT",
          "Jadwal bertabrakan dengan sesi atau reservasi tutor yang sudah ada.",
          409
        );
      }
    }
  }
}

export async function assertNoTutorSlotConflict(
  tx: DbClient,
  tutorId: string,
  intervals: TimeInterval[],
  excludeSessionId?: string,
  excludeProgramId?: string
): Promise<void> {
  if (intervals.length === 0) {
    return;
  }

  assertValidIntervals(intervals);
  if (hasInternalIntervalOverlap(intervals)) {
    throw new AppError(
      "SCHEDULE_CONFLICT",
      "Slot waktu yang dipilih saling bertabrakan.",
      409
    );
  }

  const { minStart, maxEnd } = getIntervalBounds(intervals);
  const now = new Date();

  const [sessions, reservations, groupRules] = await Promise.all([
    tx.classSession.findMany({
      where: {
        tutorId,
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
        startAt: { lt: maxEnd },
        endAt: { gt: minStart },
        ...(excludeSessionId ? { id: { not: excludeSessionId } } : {}),
      },
      select: { id: true, startAt: true, endAt: true },
    }),
    tx.slotReservation.findMany({
      where: {
        tutorId,
        status: "HELD",
        startAt: { lt: maxEnd },
        endAt: { gt: minStart },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        enrollment: { status: { in: ["ACTIVE", "PENDING_PAYMENT"] } },
      },
      select: { id: true, startAt: true, endAt: true },
    }),
    tx.programScheduleRule.findMany({
      where: {
        program: {
          tutorId,
          isActive: true,
          type: "GROUP",
          ...(excludeProgramId ? { id: { not: excludeProgramId } } : {}),
        },
      },
      select: { dayOfWeek: true, startMinute: true, endMinute: true },
    }),
  ]);

  const rulesByDay = buildRulesByDay(groupRules);

  for (const interval of intervals) {
    const startMs = interval.startAt.getTime();
    const endMs = interval.endAt.getTime();

    for (const session of sessions) {
      if (
        intervalsOverlap(
          startMs,
          endMs,
          session.startAt.getTime(),
          session.endAt.getTime()
        )
      ) {
        throw new AppError(
          "SCHEDULE_CONFLICT",
          "Slot waktu bertabrakan dengan jadwal mengajar tutor.",
          409
        );
      }
    }

    for (const reservation of reservations) {
      if (
        intervalsOverlap(
          startMs,
          endMs,
          reservation.startAt.getTime(),
          reservation.endAt.getTime()
        )
      ) {
        throw new AppError(
          "SCHEDULE_CONFLICT",
          "Slot waktu sedang ditahan oleh pendaftaran lain.",
          409
        );
      }
    }

    const segments = splitIntervalIntoJakartaDays(
      interval.startAt,
      interval.endAt
    );
    for (const seg of segments) {
      if (doesSegmentOverlapRules(seg, rulesByDay)) {
        throw new AppError(
          "SCHEDULE_CONFLICT",
          "Slot waktu bertabrakan dengan jadwal kelas grup rutin tutor.",
          409
        );
      }
    }
  }
}

export async function assertNoChildConflict(
  tx: DbClient,
  childId: string,
  intervals: TimeInterval[],
  excludeSessionId?: string
): Promise<void> {
  if (intervals.length === 0) {
    return;
  }

  assertValidIntervals(intervals);
  if (hasInternalIntervalOverlap(intervals)) {
    throw new AppError(
      "CHILD_SCHEDULE_CONFLICT",
      "Jadwal anak saling bertabrakan.",
      409
    );
  }

  const { minStart, maxEnd } = getIntervalBounds(intervals);
  const now = new Date();

  const [privateSessions, reservations, groupEnrollments] = await Promise.all([
    tx.classSession.findMany({
      where: {
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
        startAt: { lt: maxEnd },
        endAt: { gt: minStart },
        ...(excludeSessionId ? { id: { not: excludeSessionId } } : {}),
        enrollment: {
          childId,
          status: { in: ["ACTIVE", "PENDING_PAYMENT"] },
        },
      },
      select: {
        id: true,
        startAt: true,
        endAt: true,
        enrollment: {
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
          },
        },
      },
    }),
    tx.slotReservation.findMany({
      where: {
        childId,
        status: "HELD",
        startAt: { lt: maxEnd },
        endAt: { gt: minStart },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        enrollment: { status: { in: ["ACTIVE", "PENDING_PAYMENT"] } },
      },
      select: { id: true, startAt: true, endAt: true },
    }),
    tx.enrollment.findMany({
      where: {
        childId,
        status: { in: ["ACTIVE", "PENDING_PAYMENT"] },
        program: { type: "GROUP" },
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
      },
    }),
  ]);

  const busyIntervals: TimeInterval[] = [];

  for (const ps of privateSessions) {
    if (ps.enrollment && isEnrollmentHoldingSeat(ps.enrollment, now)) {
      busyIntervals.push({ startAt: ps.startAt, endAt: ps.endAt });
    }
  }

  for (const res of reservations) {
    busyIntervals.push({ startAt: res.startAt, endAt: res.endAt });
  }

  const activeGroupEnrollments = groupEnrollments.filter((e) =>
    isEnrollmentHoldingSeat(e, now)
  );
  if (activeGroupEnrollments.length > 0) {
    const programIds = Array.from(
      new Set(activeGroupEnrollments.map((e) => e.programId))
    );
    const programSessions = await tx.classSession.findMany({
      where: {
        programId: { in: programIds },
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
    });

    const sessionsByProgram = new Map<string, SessionTimingRecord[]>();
    for (const s of programSessions) {
      const list = sessionsByProgram.get(s.programId) ?? [];
      list.push(s);
      sessionsByProgram.set(s.programId, list);
    }

    for (const enrollment of activeGroupEnrollments) {
      const ordered = sessionsByProgram.get(enrollment.programId) ?? [];
      for (const session of ordered) {
        if (session.id === excludeSessionId) {
          continue;
        }
        if (
          session.startAt.getTime() < maxEnd.getTime() &&
          session.endAt.getTime() > minStart.getTime() &&
          doesEnrollmentCoverGroupSession(enrollment, session, ordered, now)
        ) {
          busyIntervals.push({ startAt: session.startAt, endAt: session.endAt });
        }
      }
    }
  }

  for (const interval of intervals) {
    const startMs = interval.startAt.getTime();
    const endMs = interval.endAt.getTime();
    for (const busy of busyIntervals) {
      if (
        intervalsOverlap(
          startMs,
          endMs,
          busy.startAt.getTime(),
          busy.endAt.getTime()
        )
      ) {
        throw new AppError(
          "CHILD_SCHEDULE_CONFLICT",
          "Anak sudah memiliki jadwal kelas lain pada waktu tersebut.",
          409
        );
      }
    }
  }
}

export async function ensureRollingGroupSessions(
  tx: DbClient,
  programId: string,
  horizonWeeks = 8
): Promise<void> {
  const weeks = Math.max(1, Math.min(52, Math.floor(horizonWeeks)));
  const program = await tx.program.findUnique({
    where: { id: programId },
    select: {
      id: true,
      tutorId: true,
      type: true,
      isActive: true,
      scheduleRules: {
        select: { dayOfWeek: true, startMinute: true, endMinute: true },
      },
    },
  });

  if (
    !program ||
    program.type !== "GROUP" ||
    !program.isActive ||
    program.scheduleRules.length === 0
  ) {
    return;
  }

  const now = new Date();
  const todayKey = toJakartaDateKey(now);
  const totalDays = weeks * 7;
  const endKey = addDaysToDateKey(todayKey, totalDays);
  const windowEnd = new Date(now.getTime() + totalDays * DAY_MS);

  const [blackouts, existingSessions] = await Promise.all([
    tx.tutorBlackoutDate.findMany({
      where: {
        tutorId: program.tutorId,
        date: {
          gte: new Date(`${todayKey}T00:00:00.000Z`),
          lte: new Date(`${endKey}T00:00:00.000Z`),
        },
      },
      select: { date: true },
    }),
    tx.classSession.findMany({
      where: {
        programId: program.id,
        startAt: {
          gte: jakartaDateTimeToUtc(todayKey, 0),
          lte: windowEnd,
        },
      },
      select: { startAt: true },
    }),
  ]);

  const blackoutKeys = new Set(blackouts.map((b) => toJakartaDateKey(b.date)));
  const existingStarts = new Set(
    existingSessions.map((s) => s.startAt.getTime())
  );

  const rulesByDay = buildRulesByDay(program.scheduleRules);
  const toCreate: Prisma.ClassSessionCreateManyInput[] = [];

  for (let offset = 0; offset <= totalDays; offset++) {
    const dateKey = addDaysToDateKey(todayKey, offset);
    if (blackoutKeys.has(dateKey)) {
      continue;
    }
    const dayOfWeek = dayOfWeekOfDateKey(dateKey);
    const rules = rulesByDay.get(dayOfWeek);
    if (!rules || rules.length === 0) {
      continue;
    }
    for (const rule of rules) {
      const startAt = jakartaDateTimeToUtc(dateKey, rule.startMinute);
      const endAt = jakartaDateTimeToUtc(dateKey, rule.endMinute);
      if (
        startAt.getTime() <= now.getTime() ||
        startAt.getTime() > windowEnd.getTime()
      ) {
        continue;
      }
      if (existingStarts.has(startAt.getTime())) {
        continue;
      }
      existingStarts.add(startAt.getTime());
      toCreate.push({
        programId: program.id,
        tutorId: program.tutorId,
        startAt,
        endAt,
        status: "SCHEDULED",
      });
    }
  }

  if (toCreate.length > 0) {
    await tx.classSession.createMany({ data: toCreate });
  }
}

export async function getGroupSessionRemainingSeats(
  tx: DbClient,
  sessionId: string,
  programMaxStudents: number
): Promise<number> {
  const session = await tx.classSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      programId: true,
      startAt: true,
      endAt: true,
      status: true,
    },
  });

  if (!session) {
    throw new AppError("SESSION_NOT_FOUND", "Sesi kelas tidak ditemukan.", 404);
  }
  if (session.status === "CANCELLED") {
    return 0;
  }

  const now = new Date();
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
      },
    }),
  ]);

  let occupied = 0;
  for (const enrollment of enrollments) {
    if (doesEnrollmentCoverGroupSession(enrollment, session, orderedSessions, now)) {
      occupied++;
    }
  }

  return Math.max(0, programMaxStudents - occupied);
}

export async function listUpcomingGroupSessionsWithSeats(
  programId: string,
  horizonWeeks = 8,
  user?: AuthUser
) {
  const program = await prisma.program.findUnique({
    where: { id: programId },
    select: {
      id: true,
      type: true,
      isActive: true,
      maxStudents: true,
      provider: {
        select: {
          ownerId: true,
          isPublished: true,
        },
      },
    },
  });

  if (!program || !program.isActive || program.type !== "GROUP") {
    throw new AppError(
      "PROGRAM_NOT_FOUND",
      "Program kelas grup tidak ditemukan.",
      404
    );
  }

  assertProgramPubliclyAccessible(
    program.provider,
    user,
    "Program kelas grup tidak ditemukan."
  );

  await releaseExpiredInvoices();
  await ensureRollingGroupSessions(prisma, program.id, horizonWeeks);

  const now = new Date();
  const [orderedSessions, enrollments] = await Promise.all([
    prisma.classSession.findMany({
      where: {
        programId: program.id,
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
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
    }),
    prisma.enrollment.findMany({
      where: {
        programId: program.id,
        status: { in: ["ACTIVE", "PENDING_PAYMENT"] },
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
      },
    }),
  ]);

  const upcoming = orderedSessions.filter(
    (s) => s.endAt.getTime() > now.getTime()
  );

  return upcoming.map((session) => {
    let occupied = 0;
    for (const enrollment of enrollments) {
      if (
        doesEnrollmentCoverGroupSession(
          enrollment,
          session,
          orderedSessions,
          now
        )
      ) {
        occupied++;
      }
    }
    return {
      id: session.id,
      programId: session.programId,
      tutorId: session.tutorId,
      startAt: session.startAt.toISOString(),
      endAt: session.endAt.toISOString(),
      status: session.status,
      maxStudents: program.maxStudents,
      remainingSeats: Math.max(0, program.maxStudents - occupied),
    };
  });
}

export async function getAvailablePrivateSlots(
  programId: string,
  fromDate: string,
  toDate: string,
  user?: AuthUser
): Promise<Array<{ startAt: string; endAt: string }>> {
  const fromKey = parseDateInputToJakartaKey(fromDate);
  const toKey = parseDateInputToJakartaKey(toDate);

  const spanDays = diffDaysBetweenDateKeys(fromKey, toKey);
  if (spanDays < 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Tanggal mulai tidak boleh melebihi tanggal selesai.",
      400
    );
  }
  if (spanDays > MAX_PRIVATE_SLOT_QUERY_DAYS) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Rentang pencarian slot maksimal ${MAX_PRIVATE_SLOT_QUERY_DAYS} hari.`,
      400
    );
  }

  const program = await prisma.program.findUnique({
    where: { id: programId },
    select: {
      id: true,
      tutorId: true,
      type: true,
      isActive: true,
      durationMinutes: true,
      provider: {
        select: {
          ownerId: true,
          isPublished: true,
        },
      },
    },
  });

  if (!program || !program.isActive || program.type !== "PRIVATE") {
    throw new AppError(
      "PROGRAM_NOT_FOUND",
      "Program privat tidak ditemukan.",
      404
    );
  }

  assertProgramPubliclyAccessible(
    program.provider,
    user,
    "Program privat tidak ditemukan."
  );

  await releaseExpiredInvoices();

  const rangeStartUtc = jakartaDateTimeToUtc(fromKey, 0);
  const rangeEndUtc = jakartaDateTimeToUtc(addDaysToDateKey(toKey, 1), 0);
  const now = new Date();

  const [availabilities, blackouts, groupRules, sessions, reservations] =
    await Promise.all([
      prisma.tutorAvailability.findMany({
        where: { tutorId: program.tutorId, isActive: true },
        select: { dayOfWeek: true, startMinute: true, endMinute: true },
      }),
      prisma.tutorBlackoutDate.findMany({
        where: {
          tutorId: program.tutorId,
          date: {
            gte: new Date(`${fromKey}T00:00:00.000Z`),
            lte: new Date(`${toKey}T00:00:00.000Z`),
          },
        },
        select: { date: true },
      }),
      prisma.programScheduleRule.findMany({
        where: {
          program: {
            tutorId: program.tutorId,
            isActive: true,
            type: "GROUP",
          },
        },
        select: { dayOfWeek: true, startMinute: true, endMinute: true },
      }),
      prisma.classSession.findMany({
        where: {
          tutorId: program.tutorId,
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
          startAt: { lt: rangeEndUtc },
          endAt: { gt: rangeStartUtc },
        },
        select: { startAt: true, endAt: true },
      }),
      prisma.slotReservation.findMany({
        where: {
          tutorId: program.tutorId,
          status: "HELD",
          startAt: { lt: rangeEndUtc },
          endAt: { gt: rangeStartUtc },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          enrollment: { status: { in: ["ACTIVE", "PENDING_PAYMENT"] } },
        },
        select: { startAt: true, endAt: true },
      }),
    ]);

  if (availabilities.length === 0) {
    return [];
  }

  const availByDay = mergeMinuteWindowsByDay(availabilities);
  const rulesByDay = buildRulesByDay(groupRules);
  const blackoutKeys = new Set(blackouts.map((b) => toJakartaDateKey(b.date)));
  const busyIntervals = [...sessions, ...reservations].map((item) => ({
    startMs: item.startAt.getTime(),
    endMs: item.endAt.getTime(),
  }));

  const duration = program.durationMinutes;
  const step = Math.min(DEFAULT_SLOT_STEP_MINUTES, duration);
  const result: Array<{ startAt: string; endAt: string }> = [];

  for (let offset = 0; offset <= spanDays; offset++) {
    const dateKey = addDaysToDateKey(fromKey, offset);
    if (blackoutKeys.has(dateKey)) {
      continue;
    }

    const dayOfWeek = dayOfWeekOfDateKey(dateKey);
    const windows = availByDay.get(dayOfWeek);
    if (!windows || windows.length === 0) {
      continue;
    }

    for (const win of windows) {
      for (
        let startMinute = win.startMinute;
        startMinute + duration <= win.endMinute;
        startMinute += step
      ) {
        const endMinute = startMinute + duration;
        const startAt = jakartaDateTimeToUtc(dateKey, startMinute);
        if (startAt.getTime() <= now.getTime()) {
          continue;
        }
        const endAt = jakartaDateTimeToUtc(dateKey, endMinute);

        const seg: DaySegment = {
          dateKey,
          dayOfWeek,
          startMinute,
          endMinute,
        };
        if (doesSegmentOverlapRules(seg, rulesByDay)) {
          continue;
        }

        const startMs = startAt.getTime();
        const endMs = endAt.getTime();
        const hasBusyConflict = busyIntervals.some((b) =>
          intervalsOverlap(startMs, endMs, b.startMs, b.endMs)
        );
        if (hasBusyConflict) {
          continue;
        }

        result.push({
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
        });
      }
    }
  }

  return result;
}

export async function computeRecurringPrivateIntervals(
  tx: DbClient,
  tutorId: string,
  startAt: Date,
  durationMinutes: number,
  sessionCount: number
): Promise<TimeInterval[]> {
  if (Number.isNaN(startAt.getTime())) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Waktu mulai sesi tidak valid.",
      400
    );
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) {
    throw new AppError("VALIDATION_ERROR", "Durasi sesi tidak valid.", 400);
  }
  if (!Number.isInteger(sessionCount) || sessionCount < 1) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Jumlah sesi harus minimal 1.",
      400
    );
  }

  const startKey = toJakartaDateKey(startAt);
  const [availabilities, blackouts] = await Promise.all([
    tx.tutorAvailability.findMany({
      where: { tutorId, isActive: true },
      select: { dayOfWeek: true, startMinute: true, endMinute: true },
    }),
    tx.tutorBlackoutDate.findMany({
      where: {
        tutorId,
        date: { gte: new Date(`${startKey}T00:00:00.000Z`) },
      },
      select: { date: true },
    }),
  ]);

  const availByDay = mergeMinuteWindowsByDay(availabilities);
  const blackoutKeys = new Set(blackouts.map((b) => toJakartaDateKey(b.date)));

  const intervals: TimeInterval[] = [];
  let weekOffset = 0;
  const maxIterations = sessionCount + MAX_BLACKOUT_SKIP_WEEKS;

  while (intervals.length < sessionCount) {
    if (weekOffset >= maxIterations) {
      throw new AppError(
        "SCHEDULE_CONFLICT",
        "Tidak dapat menemukan cukup slot mingguan tanpa tanggal libur tutor.",
        409
      );
    }

    const candidateStart = new Date(
      startAt.getTime() + weekOffset * 7 * DAY_MS
    );
    const candidateEnd = new Date(
      candidateStart.getTime() + durationMinutes * MINUTE_MS
    );
    const segments = splitIntervalIntoJakartaDays(candidateStart, candidateEnd);

    const hitsBlackout = segments.some((seg) => blackoutKeys.has(seg.dateKey));
    if (hitsBlackout) {
      weekOffset++;
      continue;
    }

    const withinAvailability = segments.every((seg) =>
      isSegmentWithinAvailability(seg, availByDay)
    );
    if (!withinAvailability) {
      throw new AppError(
        "OUTSIDE_AVAILABILITY",
        "Slot waktu berada di luar jam ketersediaan tutor.",
        409
      );
    }

    intervals.push({ startAt: candidateStart, endAt: candidateEnd });
    weekOffset++;
  }

  await assertNoTutorSlotConflict(tx, tutorId, intervals);

  return intervals;
}

export async function assertWithinTutorAvailability(
  tx: DbClient,
  tutorId: string,
  startAt: Date,
  endAt: Date
): Promise<void> {
  assertValidIntervals([{ startAt, endAt }]);
  const segments = splitIntervalIntoJakartaDays(startAt, endAt);
  if (segments.length === 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Rentang waktu jadwal tidak valid.",
      400
    );
  }

  const dateKeys = segments.map((s) => s.dateKey).sort();
  const minDateKey = dateKeys[0];
  const maxDateKey = dateKeys[dateKeys.length - 1];

  const [availabilities, blackouts] = await Promise.all([
    tx.tutorAvailability.findMany({
      where: { tutorId, isActive: true },
      select: { dayOfWeek: true, startMinute: true, endMinute: true },
    }),
    tx.tutorBlackoutDate.findMany({
      where: {
        tutorId,
        date: {
          gte: new Date(`${minDateKey}T00:00:00.000Z`),
          lte: new Date(`${maxDateKey}T00:00:00.000Z`),
        },
      },
      select: { date: true },
    }),
  ]);

  const blackoutKeys = new Set(blackouts.map((b) => toJakartaDateKey(b.date)));
  if (segments.some((seg) => blackoutKeys.has(seg.dateKey))) {
    throw new AppError(
      "TUTOR_BLACKOUT_DATE",
      "Tutor sedang libur pada tanggal yang dipilih.",
      409
    );
  }

  const availByDay = mergeMinuteWindowsByDay(availabilities);
  const withinAvailability = segments.every((seg) =>
    isSegmentWithinAvailability(seg, availByDay)
  );
  if (!withinAvailability) {
    throw new AppError(
      "OUTSIDE_AVAILABILITY",
      "Slot waktu berada di luar jam ketersediaan tutor.",
      409
    );
  }
}

export const schedulingService = {
  assertNoTutorRuleConflict,
  assertNoTutorSlotConflict,
  assertNoChildConflict,
  assertWithinTutorAvailability,
  ensureRollingGroupSessions,
  getGroupSessionRemainingSeats,
  getAvailablePrivateSlots,
  computeRecurringPrivateIntervals,
  doesEnrollmentCoverGroupSession,
  isEnrollmentHoldingSeat,
};
