import crypto from "crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { prisma } from "../lib/prisma";
import { schedulingService } from "../modules/scheduling/scheduling.service";

const app = createApp();
const runId = crypto.randomUUID().slice(0, 8);

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

const createdEmails: string[] = [];
const createdSubjectIds: string[] = [];

function testEmail(prefix: string): string {
  const email = `${prefix}-${runId}@terakoya.test`;
  createdEmails.push(email.toLowerCase());
  return email;
}

function toJakartaDateKey(date: Date): string {
  const shifted = new Date(date.getTime() + JAKARTA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function jakartaDateTimeToUtc(dateKey: string, minuteOfDay: number): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minuteOfDay) - JAKARTA_OFFSET_MS);
}

function nextWeekdayDateKey(targetDayOfWeek: number, minDaysAhead = 7): string {
  const baseKey = addDaysToDateKey(toJakartaDateKey(new Date()), minDaysAhead);
  const [y, m, d] = baseKey.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const delta = (targetDayOfWeek - dow + 7) % 7;
  return addDaysToDateKey(baseKey, delta);
}

async function registerProviderOwner(prefix: string, providerName: string) {
  const email = testEmail(prefix);
  const res = await request(app).post("/api/v1/auth/register").send({
    fullName: `Pemilik ${providerName}`,
    email,
    password: "Password123!",
    phone: "081234567890",
    role: "PROVIDER_OWNER",
    providerName,
    city: "Bandung",
    district: "Coblong",
  });
  expect(res.status).toBe(201);
  return {
    token: res.body.data.accessToken as string,
    userId: res.body.data.user.id as string,
    providerId: res.body.data.user.providerId as string,
    ownerTutorId: res.body.data.user.tutorId as string,
  };
}

async function registerParent(prefix: string) {
  const email = testEmail(prefix);
  const res = await request(app).post("/api/v1/auth/register").send({
    fullName: "Orang Tua Test",
    email,
    password: "Password123!",
    role: "PARENT",
  });
  expect(res.status).toBe(201);
  return {
    token: res.body.data.accessToken as string,
    userId: res.body.data.user.id as string,
  };
}

async function createTutorUnderProvider(params: {
  ownerToken: string;
  prefix: string;
  displayName: string;
  canManageAvailability: boolean;
}) {
  const email = testEmail(params.prefix);
  const createRes = await request(app)
    .post("/api/v1/provider/tutors")
    .set("Authorization", `Bearer ${params.ownerToken}`)
    .send({
      fullName: params.displayName,
      displayName: params.displayName,
      email,
      password: "Password123!",
      canManageAvailability: params.canManageAvailability,
    });
  expect(createRes.status).toBe(201);

  const loginRes = await request(app).post("/api/v1/auth/login").send({
    email,
    password: "Password123!",
  });
  expect(loginRes.status).toBe(200);

  return {
    tutorId: createRes.body.data.id as string,
    userId: createRes.body.data.userId as string,
    token: loginRes.body.data.accessToken as string,
  };
}

let providerA: Awaited<ReturnType<typeof registerProviderOwner>>;
let providerB: Awaited<ReturnType<typeof registerProviderOwner>>;
let restrictedTutor: Awaited<ReturnType<typeof createTutorUnderProvider>>;
let allowedTutor: Awaited<ReturnType<typeof createTutorUnderProvider>>;
let parentUser: Awaited<ReturnType<typeof registerParent>>;
let childId: string;
let subjectId: string;
let groupProgramId: string;
let privateProgramId: string;

beforeAll(async () => {
  providerA = await registerProviderOwner("owner-a", "Rumah Belajar A");
  providerB = await registerProviderOwner("owner-b", "Rumah Belajar B");

  // Publish providerA so public program schedule endpoints are publicly accessible
  const pubRes = await request(app)
    .patch("/api/v1/provider/profile")
    .set("Authorization", `Bearer ${providerA.token}`)
    .send({ isPublished: true });
  expect(pubRes.status).toBe(200);

  restrictedTutor = await createTutorUnderProvider({
    ownerToken: providerA.token,
    prefix: "tutor-locked",
    displayName: "Kak Terkunci",
    canManageAvailability: false,
  });

  allowedTutor = await createTutorUnderProvider({
    ownerToken: providerA.token,
    prefix: "tutor-open",
    displayName: "Kak Mandiri",
    canManageAvailability: true,
  });

  parentUser = await registerParent("parent-sched");
  const childRes = await request(app)
    .post("/api/v1/children")
    .set("Authorization", `Bearer ${parentUser.token}`)
    .send({
      fullName: "Budi Santoso",
      level: "SD",
    });
  expect(childRes.status).toBe(201);
  childId = childRes.body.data.id;

  const subject = await prisma.subject.create({
    data: {
      name: `Matematika Sched ${runId}`,
      slug: `matematika-sched-${runId}`,
      isActive: true,
    },
  });
  subjectId = subject.id;
  createdSubjectIds.push(subject.id);
});

afterAll(async () => {
  if (createdEmails.length > 0) {
    const users = await prisma.user.findMany({
      where: { email: { in: createdEmails } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    if (userIds.length > 0) {
      const providers = await prisma.provider.findMany({
        where: { ownerId: { in: userIds } },
        select: { id: true },
      });
      const providerIds = providers.map((p) => p.id);

      await prisma.enrollment.deleteMany({
        where: {
          OR: [
            { parentId: { in: userIds } },
            ...(providerIds.length > 0
              ? [{ providerId: { in: providerIds } }]
              : []),
          ],
        },
      });
      if (providerIds.length > 0) {
        await prisma.program.deleteMany({
          where: { providerId: { in: providerIds } },
        });
      }
      await prisma.user.deleteMany({
        where: { id: { in: userIds } },
      });
    }
  }
  if (createdSubjectIds.length > 0) {
    await prisma.subject.deleteMany({
      where: { id: { in: createdSubjectIds } },
    });
  }
  await prisma.$disconnect();
});

describe("Programs (Group & Private), Tutor Availability & Conflict Engine", () => {
  it("creates a GROUP program (Mon & Thu 15:30-17:00) and generates 8 weeks of rolling sessions with remainingSeats: 6", async () => {
    const res = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: providerA.ownerTutorId,
        subjectId,
        title: "Matematika SD Kelas Grup",
        description: "Belajar konsep dasar matematika dengan menyenangkan.",
        level: "SD",
        type: "GROUP",
        maxStudents: 6,
        durationMinutes: 90,
        packagePrice: 400000,
        sessionsPerPackage: 8,
        trialEnabled: true,
        trialPrice: 0,
        scheduleRules: [
          { dayOfWeek: 1, startMinute: 930, endMinute: 1020 }, // Mon 15:30-17:00 WIB
          { dayOfWeek: 4, startMinute: 930, endMinute: 1020 }, // Thu 15:30-17:00 WIB
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.type).toBe("GROUP");
    expect(res.body.data.maxStudents).toBe(6);
    expect(res.body.data.sessionsPerPackage).toBe(8);
    expect(res.body.data.scheduleRules).toHaveLength(2);
    groupProgramId = res.body.data.id;

    const sessionsRes = await request(app).get(
      `/api/v1/public/programs/${groupProgramId}/sessions`
    );
    expect(sessionsRes.status).toBe(200);
    expect(sessionsRes.body.success).toBe(true);

    const sessions = sessionsRes.body.data as Array<{
      id: string;
      startAt: string;
      endAt: string;
      status: string;
      maxStudents: number;
      remainingSeats: number;
    }>;
    // Mon & Thu over 8 weeks = 16 upcoming sessions
    expect(sessions.length).toBe(16);

    for (const s of sessions) {
      expect(s.status).toBe("SCHEDULED");
      expect(s.maxStudents).toBe(6);
      expect(s.remainingSeats).toBe(6);
      const start = new Date(s.startAt);
      const end = new Date(s.endAt);
      const shiftedStart = new Date(start.getTime() + JAKARTA_OFFSET_MS);
      const dow = shiftedStart.getUTCDay();
      const startMinute =
        shiftedStart.getUTCHours() * 60 + shiftedStart.getUTCMinutes();
      expect([1, 4]).toContain(dow);
      expect(startMinute).toBe(930);
      expect((end.getTime() - start.getTime()) / 60000).toBe(90);
    }

    // Calling again is idempotent (no duplicated sessions)
    await schedulingService.ensureRollingGroupSessions(
      prisma,
      groupProgramId,
      8
    );
    const dbCount = await prisma.classSession.count({
      where: { programId: groupProgramId },
    });
    expect(dbCount).toBe(16);
  });

  it("rejects creating a second GROUP program overlapping Mon 16:00-17:30 for the same tutor with 409 SCHEDULE_CONFLICT", async () => {
    const res = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: providerA.ownerTutorId,
        subjectId,
        title: "Matematika SD Bentrok",
        level: "SD",
        type: "GROUP",
        maxStudents: 8,
        durationMinutes: 90,
        packagePrice: 350000,
        sessionsPerPackage: 8,
        scheduleRules: [
          { dayOfWeek: 1, startMinute: 960, endMinute: 1050 }, // Mon 16:00-17:30 overlaps 15:30-17:00
        ],
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("SCHEDULE_CONFLICT");
  });

  it("allows creating a PRIVATE program with 3 selectable package option tiers (1x, 4x, 8x)", async () => {
    const res = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: providerA.ownerTutorId,
        subjectId,
        title: "Privat Matematika 1-on-1",
        level: "SD",
        type: "PRIVATE",
        durationMinutes: 60,
        trialEnabled: true,
        trialPrice: 50000,
        packageOptions: [
          { label: "1x Pertemuan", sessionCount: 1, price: 120000 },
          { label: "Paket 4x", sessionCount: 4, price: 440000 },
          { label: "Paket 8x", sessionCount: 8, price: 800000 },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.type).toBe("PRIVATE");
    expect(res.body.data.maxStudents).toBe(1);
    expect(res.body.data.packageOptions).toHaveLength(3);
    expect(
      res.body.data.packageOptions.map((o: { sessionCount: number }) => o.sessionCount)
    ).toEqual([1, 4, 8]);
    privateProgramId = res.body.data.id;

    // Also visible in provider program list
    const listRes = await request(app)
      .get("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(2);
    const found = listRes.body.data.find(
      (p: { id: string }) => p.id === privateProgramId
    );
    expect(found).toBeDefined();
    expect(found.packageOptions).toHaveLength(3);
  });

  it("sets tutor availability + blackout date and excludes group hours and blackout dates from private-slots", async () => {
    // Availability: Monday 14:00-18:00 (840..1080) and Thursday 14:00-18:00 (840..1080)
    const availRes = await request(app)
      .put(`/api/v1/tutors/${providerA.ownerTutorId}/availability`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        slots: [
          { dayOfWeek: 1, startMinute: 840, endMinute: 1080 },
          { dayOfWeek: 4, startMinute: 840, endMinute: 1080 },
        ],
      });
    expect(availRes.status).toBe(200);
    expect(availRes.body.data).toHaveLength(2);

    const monWeek1 = nextWeekdayDateKey(1, 7);
    const monWeek2 = addDaysToDateKey(monWeek1, 7);
    const thuWeek1 = addDaysToDateKey(monWeek1, 3);

    // Add blackout on Monday Week 2 (also check Asia/Jakarta date-only normalization)
    const blackoutRes = await request(app)
      .post(`/api/v1/tutors/${providerA.ownerTutorId}/blackouts`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        date: monWeek2,
        reason: "Libur keluarga",
      });
    expect(blackoutRes.status).toBe(201);
    expect(blackoutRes.body.data.date).toBe(`${monWeek2}T00:00:00.000Z`);

    // Duplicate blackout rejected
    const dupRes = await request(app)
      .post(`/api/v1/tutors/${providerA.ownerTutorId}/blackouts`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ date: monWeek2 });
    expect(dupRes.status).toBe(409);

    const slotsRes = await request(app)
      .get(`/api/v1/public/programs/${privateProgramId}/private-slots`)
      .query({ from: monWeek1, to: monWeek2 });
    expect(slotsRes.status).toBe(200);

    const slots = slotsRes.body.data as Array<{ startAt: string; endAt: string }>;
    expect(slots.length).toBeGreaterThan(0);

    const monWeek1Slots = slots.filter(
      (s) => toJakartaDateKey(new Date(s.startAt)) === monWeek1
    );
    const monWeek2Slots = slots.filter(
      (s) => toJakartaDateKey(new Date(s.startAt)) === monWeek2
    );
    const thuWeek1Slots = slots.filter(
      (s) => toJakartaDateKey(new Date(s.startAt)) === thuWeek1
    );

    // Group class is 15:30-17:00 WIB on Mon & Thu.
    // Within 14:00-18:00 with 60-min duration and 30-min step:
    // 14:00-15:00 -> OPEN
    // 14:30-15:30 -> OPEN (touches 15:30 boundary, no overlap)
    // 15:00-16:00 .. 16:30-17:30 -> BLOCKED by group class
    // 17:00-18:00 -> OPEN (touches 17:00 boundary, no overlap)
    const expectedStartsMon1 = [
      jakartaDateTimeToUtc(monWeek1, 840).toISOString(),
      jakartaDateTimeToUtc(monWeek1, 870).toISOString(),
      jakartaDateTimeToUtc(monWeek1, 1020).toISOString(),
    ];
    expect(monWeek1Slots.map((s) => s.startAt)).toEqual(expectedStartsMon1);
    expect(thuWeek1Slots).toHaveLength(3);
    // Blackout date Monday Week 2 must have zero slots
    expect(monWeek2Slots).toHaveLength(0);

    // Ensure blackout date normalized consistently when passed as late-UTC ISO (early next morning WIB)
    const wedKey = addDaysToDateKey(monWeek1, 2);
    const prevUtcEvening = `${addDaysToDateKey(wedKey, -1)}T18:00:00.000Z`; // 01:00 WIB on wedKey
    const tzBlackoutRes = await request(app)
      .post(`/api/v1/tutors/${providerA.ownerTutorId}/blackouts`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ date: prevUtcEvening, reason: "Uji timezone WIB" });
    expect(tzBlackoutRes.status).toBe(201);
    expect(tzBlackoutRes.body.data.date).toBe(`${wedKey}T00:00:00.000Z`);

    // Delete that extra blackout
    const delBlackoutRes = await request(app)
      .delete(
        `/api/v1/tutors/${providerA.ownerTutorId}/blackouts/${tzBlackoutRes.body.data.id}`
      )
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(delBlackoutRes.status).toBe(200);
  });

  it("enforces tutor availability permissions (restricted tutor and cross-provider owner get 403)", async () => {
    // Restricted tutor (canManageAvailability: false) gets 403
    const deniedTutorPut = await request(app)
      .put(`/api/v1/tutors/${restrictedTutor.tutorId}/availability`)
      .set("Authorization", `Bearer ${restrictedTutor.token}`)
      .send({
        slots: [{ dayOfWeek: 2, startMinute: 600, endMinute: 720 }],
      });
    expect(deniedTutorPut.status).toBe(403);
    expect(deniedTutorPut.body.error.code).toBe("FORBIDDEN");

    const deniedTutorBlackout = await request(app)
      .post(`/api/v1/tutors/${restrictedTutor.tutorId}/blackouts`)
      .set("Authorization", `Bearer ${restrictedTutor.token}`)
      .send({ date: nextWeekdayDateKey(2, 10) });
    expect(deniedTutorBlackout.status).toBe(403);

    // Provider B owner gets 403 on Provider A's tutor
    const crossProviderPut = await request(app)
      .put(`/api/v1/tutors/${allowedTutor.tutorId}/availability`)
      .set("Authorization", `Bearer ${providerB.token}`)
      .send({
        slots: [{ dayOfWeek: 2, startMinute: 600, endMinute: 720 }],
      });
    expect(crossProviderPut.status).toBe(403);
    expect(crossProviderPut.body.error.code).toBe("FORBIDDEN");

    // Allowed tutor (canManageAvailability: true) succeeds on self
    const selfAllowedPut = await request(app)
      .put(`/api/v1/tutors/${allowedTutor.tutorId}/availability`)
      .set("Authorization", `Bearer ${allowedTutor.token}`)
      .send({
        slots: [{ dayOfWeek: 2, startMinute: 600, endMinute: 720 }],
      });
    expect(selfAllowedPut.status).toBe(200);

    // Owner A succeeds on restricted tutor
    const ownerOverridePut = await request(app)
      .put(`/api/v1/tutors/${restrictedTutor.tutorId}/availability`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        slots: [{ dayOfWeek: 2, startMinute: 600, endMinute: 720 }],
      });
    expect(ownerOverridePut.status).toBe(200);
  });

  it("computeRecurringPrivateIntervals skips a blackout date on week 2 and returns 4 valid slots spanning 5 calendar weeks", async () => {
    const monWeek1 = nextWeekdayDateKey(1, 7);
    const monWeek2 = addDaysToDateKey(monWeek1, 7); // already set as blackout above
    const monWeek3 = addDaysToDateKey(monWeek1, 14);
    const monWeek4 = addDaysToDateKey(monWeek1, 21);
    const monWeek5 = addDaysToDateKey(monWeek1, 28);

    const startAt = jakartaDateTimeToUtc(monWeek1, 840); // Mon 14:00-15:00 WIB (outside Mon 15:30-17:00 group)
    const intervals = await schedulingService.computeRecurringPrivateIntervals(
      prisma,
      providerA.ownerTutorId,
      startAt,
      60,
      4
    );

    expect(intervals).toHaveLength(4);
    expect(intervals.map((i) => toJakartaDateKey(i.startAt))).toEqual([
      monWeek1,
      monWeek3,
      monWeek4,
      monWeek5,
    ]);
    expect(
      intervals.some((i) => toJakartaDateKey(i.startAt) === monWeek2)
    ).toBe(false);
    // Span from first to last startAt is 28 days (5 calendar weeks)
    const spanDays =
      (intervals[3].startAt.getTime() - intervals[0].startAt.getTime()) /
      (24 * 60 * 60 * 1000);
    expect(spanDays).toBe(28);
  });

  it("tracks group seat occupancy accurately for rolling enrollments and single-session trials", async () => {
    const upcomingSessions = await prisma.classSession.findMany({
      where: { programId: groupProgramId, status: "SCHEDULED" },
      orderBy: { startAt: "asc" },
      take: 3,
    });
    expect(upcomingSessions.length).toBe(3);
    const [s1, s2] = upcomingSessions;

    // 1 active rolling enrollment starting at s1 (8 sessions)
    const rolling = await prisma.enrollment.create({
      data: {
        providerId: providerA.providerId,
        programId: groupProgramId,
        parentId: parentUser.userId,
        childId,
        status: "ACTIVE",
        isTrial: false,
        totalSessions: 8,
        consumedSessions: 0,
        price: 400000,
        startAt: s1.startAt,
      },
    });

    // 1 pending trial enrollment specifically targeting s1
    const trial = await prisma.enrollment.create({
      data: {
        providerId: providerA.providerId,
        programId: groupProgramId,
        parentId: parentUser.userId,
        childId,
        status: "PENDING_PAYMENT",
        isTrial: true,
        trialSessionId: s1.id,
        totalSessions: 1,
        price: 0,
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    });

    const s1Seats = await schedulingService.getGroupSessionRemainingSeats(
      prisma,
      s1.id,
      6
    );
    const s2Seats = await schedulingService.getGroupSessionRemainingSeats(
      prisma,
      s2.id,
      6
    );
    expect(s1Seats).toBe(4); // 6 - (1 rolling + 1 trial)
    expect(s2Seats).toBe(5); // 6 - (1 rolling)

    // Assert child conflict engine catches overlapping slot against rolling group enrollment
    await expect(
      schedulingService.assertNoChildConflict(prisma, childId, [
        {
          startAt: new Date(s2.startAt.getTime() + 15 * 60 * 1000),
          endAt: new Date(s2.endAt.getTime() + 15 * 60 * 1000),
        },
      ])
    ).rejects.toMatchObject({
      code: "CHILD_SCHEDULE_CONFLICT",
      statusCode: 409,
    });

    // Non-overlapping slot for the same child passes
    await expect(
      schedulingService.assertNoChildConflict(prisma, childId, [
        {
          startAt: new Date(s2.endAt.getTime()),
          endAt: new Date(s2.endAt.getTime() + 60 * 60 * 1000),
        },
      ])
    ).resolves.toBeUndefined();

    // Expired pending trial on s2 must NOT hold a seat or trigger child conflict
    const expiredTrial = await prisma.enrollment.create({
      data: {
        providerId: providerA.providerId,
        programId: groupProgramId,
        parentId: parentUser.userId,
        childId,
        status: "PENDING_PAYMENT",
        isTrial: true,
        trialSessionId: s2.id,
        totalSessions: 1,
        price: 50000,
        expiresAt: new Date(Date.now() - 60 * 1000),
      },
    });
    expect(
      await schedulingService.getGroupSessionRemainingSeats(prisma, s2.id, 6)
    ).toBe(5);

    // DELETE group program rejected while active enrollments exist
    const delActiveRes = await request(app)
      .delete(`/api/v1/provider/programs/${groupProgramId}`)
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(delActiveRes.status).toBe(409);

    // Clean up these temporary enrollments for subsequent DELETE check
    await prisma.enrollment.deleteMany({
      where: { id: { in: [rolling.id, trial.id, expiredTrial.id] } },
    });
  });

  it("enforces SlotReservation conflicts, outside-availability rejection, and allows touching group rules", async () => {
    // Touching rule (Mon 17:00-18:30 immediately after Mon 15:30-17:00) succeeds
    await expect(
      schedulingService.assertNoTutorRuleConflict(
        prisma,
        providerA.ownerTutorId,
        [{ dayOfWeek: 1, startMinute: 1020, endMinute: 1110 }]
      )
    ).resolves.toBeUndefined();

    // Outside tutor availability rejected (Wednesday 09:00-10:00 WIB)
    const wedKey = nextWeekdayDateKey(3, 7);
    await expect(
      schedulingService.computeRecurringPrivateIntervals(
        prisma,
        providerA.ownerTutorId,
        jakartaDateTimeToUtc(wedKey, 540),
        60,
        2
      )
    ).rejects.toMatchObject({
      code: "OUTSIDE_AVAILABILITY",
      statusCode: 409,
    });

    // Active SlotReservation blocks private-slots and assertNoTutorSlotConflict + assertNoChildConflict
    const monWeek1 = nextWeekdayDateKey(1, 7);
    const heldStart = jakartaDateTimeToUtc(monWeek1, 840); // Mon 14:00-15:00 WIB
    const heldEnd = jakartaDateTimeToUtc(monWeek1, 900);

    const tempEnrollment = await prisma.enrollment.create({
      data: {
        providerId: providerA.providerId,
        programId: privateProgramId,
        parentId: parentUser.userId,
        childId,
        status: "PENDING_PAYMENT",
        isTrial: false,
        totalSessions: 1,
        price: 120000,
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    });
    const heldReservation = await prisma.slotReservation.create({
      data: {
        enrollmentId: tempEnrollment.id,
        programId: privateProgramId,
        tutorId: providerA.ownerTutorId,
        childId,
        startAt: heldStart,
        endAt: heldEnd,
        status: "HELD",
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    });

    await expect(
      schedulingService.assertNoTutorSlotConflict(
        prisma,
        providerA.ownerTutorId,
        [{ startAt: heldStart, endAt: heldEnd }]
      )
    ).rejects.toMatchObject({
      code: "SCHEDULE_CONFLICT",
      statusCode: 409,
    });

    await expect(
      schedulingService.assertNoChildConflict(prisma, childId, [
        { startAt: heldStart, endAt: heldEnd },
      ])
    ).rejects.toMatchObject({
      code: "CHILD_SCHEDULE_CONFLICT",
      statusCode: 409,
    });

    const slotsWhileHeld = await schedulingService.getAvailablePrivateSlots(
      privateProgramId,
      monWeek1,
      monWeek1
    );
    expect(slotsWhileHeld.map((s) => s.startAt)).toEqual([
      jakartaDateTimeToUtc(monWeek1, 1020).toISOString(),
    ]);

    // Expired reservation no longer blocks slot availability
    await prisma.slotReservation.update({
      where: { id: heldReservation.id },
      data: { expiresAt: new Date(Date.now() - 60 * 1000) },
    });
    const slotsAfterExpiry = await schedulingService.getAvailablePrivateSlots(
      privateProgramId,
      monWeek1,
      monWeek1
    );
    expect(slotsAfterExpiry.map((s) => s.startAt)).toContain(
      heldStart.toISOString()
    );

    await prisma.slotReservation.delete({ where: { id: heldReservation.id } });
    await prisma.enrollment.delete({ where: { id: tempEnrollment.id } });
  });

  it("gates unpublished providers on public program schedule endpoints (404 for unauth/others, no DB write, 200 for owner preview)", async () => {
    // providerB remains unpublished (isPublished: false)
    const draftGroupRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerB.token}`)
      .send({
        tutorId: providerB.ownerTutorId,
        subjectId,
        title: "Draft Grup Provider B",
        level: "SD",
        type: "GROUP",
        maxStudents: 6,
        durationMinutes: 60,
        packagePrice: 300000,
        sessionsPerPackage: 8,
        scheduleRules: [{ dayOfWeek: 3, startMinute: 900, endMinute: 960 }],
      });
    expect(draftGroupRes.status).toBe(201);
    const draftGroupId = draftGroupRes.body.data.id as string;

    const draftPrivateRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerB.token}`)
      .send({
        tutorId: providerB.ownerTutorId,
        subjectId,
        title: "Draft Privat Provider B",
        level: "SD",
        type: "PRIVATE",
        durationMinutes: 60,
        packageOptions: [{ label: "1x", sessionCount: 1, price: 100000 }],
      });
    expect(draftPrivateRes.status).toBe(201);
    const draftPrivateId = draftPrivateRes.body.data.id as string;

    // Clear auto-generated sessions so we can verify unauthenticated requests do NOT trigger DB writes
    await prisma.classSession.deleteMany({ where: { programId: draftGroupId } });

    const unauthSessionsRes = await request(app).get(
      `/api/v1/public/programs/${draftGroupId}/sessions`
    );
    expect(unauthSessionsRes.status).toBe(404);
    expect(
      await prisma.classSession.count({ where: { programId: draftGroupId } })
    ).toBe(0);

    const otherOwnerSessionsRes = await request(app)
      .get(`/api/v1/public/programs/${draftGroupId}/sessions`)
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(otherOwnerSessionsRes.status).toBe(404);
    expect(
      await prisma.classSession.count({ where: { programId: draftGroupId } })
    ).toBe(0);

    const wedKey = nextWeekdayDateKey(3, 7);
    const unauthSlotsRes = await request(app)
      .get(`/api/v1/public/programs/${draftPrivateId}/private-slots`)
      .query({ from: wedKey, to: wedKey });
    expect(unauthSlotsRes.status).toBe(404);

    // Owner B can preview both draft endpoints (and sessions are lazily ensured)
    const ownerPreviewSessionsRes = await request(app)
      .get(`/api/v1/public/programs/${draftGroupId}/sessions`)
      .set("Authorization", `Bearer ${providerB.token}`);
    expect(ownerPreviewSessionsRes.status).toBe(200);
    expect(ownerPreviewSessionsRes.body.data.length).toBeGreaterThan(0);

    const ownerPreviewSlotsRes = await request(app)
      .get(`/api/v1/public/programs/${draftPrivateId}/private-slots`)
      .set("Authorization", `Bearer ${providerB.token}`)
      .query({ from: wedKey, to: wedKey });
    expect(ownerPreviewSlotsRes.status).toBe(200);

    // Clean up draft programs
    await request(app)
      .delete(`/api/v1/provider/programs/${draftGroupId}`)
      .set("Authorization", `Bearer ${providerB.token}`);
    await request(app)
      .delete(`/api/v1/provider/programs/${draftPrivateId}`)
      .set("Authorization", `Bearer ${providerB.token}`);
  });

  it("does not shift s9 into an 8-session rolling window when excludeSessionId is passed to assertNoChildConflict", async () => {
    const sessions = await prisma.classSession.findMany({
      where: { programId: groupProgramId, status: "SCHEDULED" },
      orderBy: { startAt: "asc" },
      take: 9,
    });
    expect(sessions).toHaveLength(9);
    const s1 = sessions[0];
    const s8 = sessions[7];
    const s9 = sessions[8];

    const rolling8 = await prisma.enrollment.create({
      data: {
        providerId: providerA.providerId,
        programId: groupProgramId,
        parentId: parentUser.userId,
        childId,
        status: "ACTIVE",
        isTrial: false,
        totalSessions: 8,
        consumedSessions: 0,
        price: 400000,
        startAt: s1.startAt,
      },
    });

    try {
      // Excluding s1 must keep s1..s8 indices anchored so s9 is NOT shifted into the 8-session window
      await expect(
        schedulingService.assertNoChildConflict(
          prisma,
          childId,
          [{ startAt: s9.startAt, endAt: s9.endAt }],
          s1.id
        )
      ).resolves.toBeUndefined();

      // s8 is still within the 8-session window and must conflict
      await expect(
        schedulingService.assertNoChildConflict(
          prisma,
          childId,
          [{ startAt: s8.startAt, endAt: s8.endAt }],
          s1.id
        )
      ).rejects.toMatchObject({
        code: "CHILD_SCHEDULE_CONFLICT",
        statusCode: 409,
      });

      // s1 itself is excluded so it does not self-conflict
      await expect(
        schedulingService.assertNoChildConflict(
          prisma,
          childId,
          [{ startAt: s1.startAt, endAt: s1.endAt }],
          s1.id
        )
      ).resolves.toBeUndefined();
    } finally {
      await prisma.enrollment.delete({ where: { id: rolling8.id } });
    }
  });

  it("soft-deactivates a program via DELETE when no active enrollments exist and blocks cross-provider access", async () => {
    const crossPatch = await request(app)
      .patch(`/api/v1/provider/programs/${privateProgramId}`)
      .set("Authorization", `Bearer ${providerB.token}`)
      .send({ title: "Bajakan" });
    expect(crossPatch.status).toBe(403);

    const delRes = await request(app)
      .delete(`/api/v1/provider/programs/${privateProgramId}`)
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.isActive).toBe(false);
  });

  it("clears future unbooked GROUP sessions on DELETE and PATCH isActive: false so the same time slot can be reused immediately", async () => {
    // Use allowedTutor to isolate from groupProgramId rules
    const slotRule = [{ dayOfWeek: 5, startMinute: 900, endMinute: 990 }]; // Fri 15:00-16:30 WIB

    const firstRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: allowedTutor.tutorId,
        subjectId,
        title: "Grup Jumat Awal",
        level: "SMP",
        type: "GROUP",
        maxStudents: 6,
        durationMinutes: 90,
        packagePrice: 350000,
        sessionsPerPackage: 8,
        scheduleRules: slotRule,
      });
    expect(firstRes.status).toBe(201);
    const firstId = firstRes.body.data.id as string;
    expect(
      await prisma.classSession.count({ where: { programId: firstId } })
    ).toBeGreaterThan(0);

    // Delete first program -> future unbooked sessions are cleaned up
    const delRes = await request(app)
      .delete(`/api/v1/provider/programs/${firstId}`)
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(delRes.status).toBe(200);
    expect(
      await prisma.classSession.count({ where: { programId: firstId } })
    ).toBe(0);

    // Re-create in the exact same time slot -> succeeds immediately
    const secondRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: allowedTutor.tutorId,
        subjectId,
        title: "Grup Jumat Pengganti",
        level: "SMP",
        type: "GROUP",
        maxStudents: 6,
        durationMinutes: 90,
        packagePrice: 360000,
        sessionsPerPackage: 8,
        scheduleRules: slotRule,
      });
    expect(secondRes.status).toBe(201);
    const secondId = secondRes.body.data.id as string;

    // Deactivate via PATCH { isActive: false } -> future unbooked sessions are also cleaned up
    const patchOffRes = await request(app)
      .patch(`/api/v1/provider/programs/${secondId}`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ isActive: false });
    expect(patchOffRes.status).toBe(200);
    expect(
      await prisma.classSession.count({ where: { programId: secondId } })
    ).toBe(0);

    // Re-create again in the exact same slot -> succeeds
    const thirdRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: allowedTutor.tutorId,
        subjectId,
        title: "Grup Jumat Ketiga",
        level: "SMP",
        type: "GROUP",
        maxStudents: 6,
        durationMinutes: 90,
        packagePrice: 370000,
        sessionsPerPackage: 8,
        scheduleRules: slotRule,
      });
    expect(thirdRes.status).toBe(201);
  });
});
