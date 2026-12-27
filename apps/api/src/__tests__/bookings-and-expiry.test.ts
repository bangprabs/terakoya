import crypto from "crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { prisma } from "../lib/prisma";
import { releaseExpiredInvoices } from "../modules/bookings/expiry.service";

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

function nextWeekdayDateKey(targetDayOfWeek: number, minDaysAhead = 10): string {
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

  const publishRes = await request(app)
    .patch("/api/v1/provider/profile")
    .set("Authorization", `Bearer ${res.body.data.accessToken}`)
    .send({ isPublished: true });
  expect(publishRes.status).toBe(200);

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
    fullName: `Ortu ${prefix}`,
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

async function createChild(token: string, fullName: string, level = "SD") {
  const res = await request(app)
    .post("/api/v1/children")
    .set("Authorization", `Bearer ${token}`)
    .send({ fullName, level });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

async function createTutor(
  ownerToken: string,
  prefix: string,
  displayName: string
) {
  const email = testEmail(prefix);
  const createRes = await request(app)
    .post("/api/v1/provider/tutors")
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({
      fullName: displayName,
      displayName,
      email,
      password: "Password123!",
      canManageAvailability: true,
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

async function createAdminUser() {
  const email = testEmail("admin");
  const bcrypt = await import("bcryptjs");
  const passwordHash = await bcrypt.hash("AdminPass123!", 10);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      fullName: "Admin Platform Test",
      role: "PLATFORM_ADMIN",
    },
  });
  const loginRes = await request(app).post("/api/v1/auth/login").send({
    email,
    password: "AdminPass123!",
  });
  expect(loginRes.status).toBe(200);
  return { userId: user.id, token: loginRes.body.data.accessToken as string };
}

let providerA: Awaited<ReturnType<typeof registerProviderOwner>>;
let providerB: Awaited<ReturnType<typeof registerProviderOwner>>;
let tutorA: Awaited<ReturnType<typeof createTutor>>;
let tutorPrivate: Awaited<ReturnType<typeof createTutor>>;
let parentA: Awaited<ReturnType<typeof registerParent>>;
let parentB: Awaited<ReturnType<typeof registerParent>>;
let admin: Awaited<ReturnType<typeof createAdminUser>>;
let childA1: string;
let childA2: string;
let childB1: string;
let subjectId: string;

beforeAll(async () => {
  providerA = await registerProviderOwner("bk-owner-a", `Terakoya A ${runId}`);
  providerB = await registerProviderOwner("bk-owner-b", `Terakoya B ${runId}`);
  tutorA = await createTutor(providerA.token, "bk-tutor-a", "Kak Dina");
  tutorPrivate = await createTutor(providerA.token, "bk-tutor-p", "Kak Raka");
  parentA = await registerParent("bk-parent-a");
  parentB = await registerParent("bk-parent-b");
  admin = await createAdminUser();

  childA1 = await createChild(parentA.token, "Alya Putri", "SD");
  childA2 = await createChild(parentA.token, "Bima Putra", "SMP");
  childB1 = await createChild(parentB.token, "Citra Dewi", "SD");

  const subject = await prisma.subject.create({
    data: {
      name: `Booking Math ${runId}`,
      slug: `booking-math-${runId}`,
      isActive: true,
    },
  });
  subjectId = subject.id;
  createdSubjectIds.push(subject.id);

  // Set private tutor availability Mon-Sat 09:00-20:00 WIB
  const availRes = await request(app)
    .put(`/api/v1/tutors/${tutorPrivate.tutorId}/availability`)
    .set("Authorization", `Bearer ${providerA.token}`)
    .send({
      slots: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startMinute: 9 * 60,
        endMinute: 20 * 60,
        isActive: true,
      })),
    });
  expect(availRes.status).toBe(200);
});

afterAll(async () => {
  const users = await prisma.user.findMany({
    where: { email: { in: createdEmails } },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);

  const providers = await prisma.provider.findMany({
    where: { ownerId: { in: userIds } },
    select: { id: true },
  });
  const providerIds = providers.map((p) => p.id);

  const children = await prisma.child.findMany({
    where: { parentId: { in: userIds } },
    select: { id: true },
  });
  const childIds = children.map((c) => c.id);

  if (providerIds.length > 0 || userIds.length > 0) {
    const enrollments = await prisma.enrollment.findMany({
      where: {
        OR: [
          { providerId: { in: providerIds } },
          { parentId: { in: userIds } },
          { childId: { in: childIds } },
        ],
      },
      select: { id: true },
    });
    const enrollmentIds = enrollments.map((e) => e.id);

    const invoices = await prisma.invoice.findMany({
      where: { enrollmentId: { in: enrollmentIds } },
      select: { id: true },
    });
    const invoiceIds = invoices.map((i) => i.id);

    await prisma.notification.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.sessionAttendanceReport.deleteMany({
      where: {
        OR: [
          { enrollmentId: { in: enrollmentIds } },
          { childId: { in: childIds } },
        ],
      },
    });
    await prisma.receipt.deleteMany({
      where: { invoiceId: { in: invoiceIds } },
    });
    await prisma.paymentWebhookEvent.deleteMany({
      where: { invoiceId: { in: invoiceIds } },
    });
    await prisma.ledgerEntry.deleteMany({
      where: {
        OR: [
          { invoiceId: { in: invoiceIds } },
          { providerId: { in: providerIds } },
        ],
      },
    });
    await prisma.slotReservation.deleteMany({
      where: {
        OR: [
          { enrollmentId: { in: enrollmentIds } },
          { childId: { in: childIds } },
        ],
      },
    });
    await prisma.invoice.deleteMany({
      where: { id: { in: invoiceIds } },
    });
    await prisma.classSession.deleteMany({
      where: {
        OR: [
          { enrollmentId: { in: enrollmentIds } },
          { program: { providerId: { in: providerIds } } },
        ],
      },
    });
    await prisma.enrollment.deleteMany({
      where: { id: { in: enrollmentIds } },
    });
  }

  if (providerIds.length > 0) {
    await prisma.program.deleteMany({
      where: { providerId: { in: providerIds } },
    });
  }
  if (childIds.length > 0) {
    await prisma.child.deleteMany({ where: { id: { in: childIds } } });
  }
  if (providerIds.length > 0) {
    await prisma.provider.deleteMany({ where: { id: { in: providerIds } } });
  }
  if (createdSubjectIds.length > 0) {
    await prisma.subject.deleteMany({
      where: { id: { in: createdSubjectIds } },
    });
  }
  if (userIds.length > 0) {
    await prisma.refreshToken.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
});

describe("Task 5: Bookings, Rolling Enrollment, Trial Accounting & Lazy Expiry", () => {
  it("creates rolling group enrollment with UNPAID invoice (~24h expiry, TRK-INV-...) and decrements seats only within sessionsPerPackage window", async () => {
    const createProg = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: providerA.ownerTutorId,
        subjectId,
        title: "Matematika Grup Rolling",
        level: "SD",
        type: "GROUP",
        maxStudents: 3,
        durationMinutes: 60,
        packagePrice: 300000,
        sessionsPerPackage: 3,
        trialEnabled: true,
        trialPrice: 0,
        scheduleRules: [
          { dayOfWeek: 1, startMinute: 15 * 60, endMinute: 16 * 60 },
        ],
      });
    expect(createProg.status).toBe(201);
    const programId = createProg.body.data.id as string;

    const beforeSessions = await request(app).get(
      `/api/v1/public/programs/${programId}/sessions`
    );
    expect(beforeSessions.status).toBe(200);
    expect(beforeSessions.body.data.length).toBeGreaterThanOrEqual(5);
    const sessionsBefore = beforeSessions.body.data as Array<{
      id: string;
      remainingSeats: number;
    }>;

    const beforeMs = Date.now();
    const bookRes = await request(app)
      .post("/api/v1/bookings/group")
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({
        childId: childA1,
        programId,
        startSessionId: sessionsBefore[0].id,
      });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.success).toBe(true);
    const { enrollment, invoice } = bookRes.body.data;
    expect(enrollment.status).toBe("PENDING_PAYMENT");
    expect(enrollment.isTrial).toBe(false);
    expect(enrollment.totalSessions).toBe(3);
    expect(enrollment.price).toBe(300000);

    expect(invoice).toBeTruthy();
    expect(invoice.status).toBe("UNPAID");
    expect(invoice.amount).toBe(300000);
    expect(invoice.invoiceNumber).toMatch(/^TRK-INV-\d{8}-[0-9A-Z]{4}$/);

    const expiresMs = new Date(invoice.expiresAt).getTime();
    const hoursAhead = (expiresMs - beforeMs) / (60 * 60 * 1000);
    expect(hoursAhead).toBeGreaterThan(23.5);
    expect(hoursAhead).toBeLessThan(24.5);

    const afterSessions = await request(app).get(
      `/api/v1/public/programs/${programId}/sessions`
    );
    expect(afterSessions.status).toBe(200);
    const sessionsAfter = afterSessions.body.data as Array<{
      id: string;
      remainingSeats: number;
    }>;
    // First 3 sessions in window decremented; 4th and 5th untouched
    expect(sessionsAfter[0].remainingSeats).toBe(2);
    expect(sessionsAfter[1].remainingSeats).toBe(2);
    expect(sessionsAfter[2].remainingSeats).toBe(2);
    expect(sessionsAfter[3].remainingSeats).toBe(3);
    expect(sessionsAfter[4].remainingSeats).toBe(3);
  });

  it("handles group free trial (ACTIVE immediately, no invoice, single-session seat only, rejects duplicate with 409 TRIAL_ALREADY_USED)", async () => {
    const createProg = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: tutorA.tutorId,
        subjectId,
        title: "Grup Trial Gratis",
        level: "SD",
        type: "GROUP",
        maxStudents: 2,
        durationMinutes: 60,
        packagePrice: 250000,
        sessionsPerPackage: 4,
        trialEnabled: true,
        trialPrice: 0,
        scheduleRules: [
          { dayOfWeek: 2, startMinute: 16 * 60, endMinute: 17 * 60 },
        ],
      });
    expect(createProg.status).toBe(201);
    const programId = createProg.body.data.id as string;

    const sessRes = await request(app).get(
      `/api/v1/public/programs/${programId}/sessions`
    );
    expect(sessRes.status).toBe(200);
    const [s0, s1, s2] = sessRes.body.data as Array<{
      id: string;
      remainingSeats: number;
    }>;

    const trialRes = await request(app)
      .post("/api/v1/bookings/group")
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({
        childId: childA1,
        programId,
        startSessionId: s1.id,
        isTrial: true,
      });

    expect(trialRes.status).toBe(201);
    expect(trialRes.body.data.enrollment.status).toBe("ACTIVE");
    expect(trialRes.body.data.enrollment.isTrial).toBe(true);
    expect(trialRes.body.data.enrollment.trialSessionId).toBe(s1.id);
    expect(trialRes.body.data.enrollment.totalSessions).toBe(1);
    expect(trialRes.body.data.invoice).toBeNull();

    const invoiceCount = await prisma.invoice.count({
      where: { enrollmentId: trialRes.body.data.enrollment.id },
    });
    expect(invoiceCount).toBe(0);

    const afterSess = await request(app).get(
      `/api/v1/public/programs/${programId}/sessions`
    );
    const byId = new Map<string, number>(
      (afterSess.body.data as Array<{ id: string; remainingSeats: number }>).map(
        (s) => [s.id, s.remainingSeats]
      )
    );
    expect(byId.get(s0.id)).toBe(2);
    expect(byId.get(s1.id)).toBe(1); // Only chosen trial date consumed
    expect(byId.get(s2.id)).toBe(2);

    // Second trial for same (childId, programId) must fail with 409 TRIAL_ALREADY_USED
    const dupRes = await request(app)
      .post("/api/v1/bookings/group")
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({
        childId: childA1,
        programId,
        startSessionId: s2.id,
        isTrial: true,
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe("TRIAL_ALREADY_USED");

    // Post-trial full-package upgrade sets renewedFromId
    const upgradeRes = await request(app)
      .post(`/api/v1/enrollments/${trialRes.body.data.enrollment.id}/renew`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({});
    expect(upgradeRes.status).toBe(201);
    expect(upgradeRes.body.data.enrollment.renewedFromId).toBe(
      trialRes.body.data.enrollment.id
    );
    expect(upgradeRes.body.data.enrollment.isTrial).toBe(false);
    expect(upgradeRes.body.data.enrollment.status).toBe("PENDING_PAYMENT");
    expect(upgradeRes.body.data.enrollment.totalSessions).toBe(4);
    expect(upgradeRes.body.data.invoice.status).toBe("UNPAID");
    expect(upgradeRes.body.data.invoice.amount).toBe(250000);
  });

  it("creates paid private 4x package skipping tutor blackout date and blocks conflicting bookings on any of the 4 slots", async () => {
    const createProg = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: tutorPrivate.tutorId,
        subjectId,
        title: "Privat Matematika 1-on-1",
        level: "SD",
        type: "PRIVATE",
        durationMinutes: 60,
        trialEnabled: true,
        trialPrice: 0,
        packageOptions: [
          { label: "Paket 4 Sesi", sessionCount: 4, price: 480000 },
          { label: "Paket 8 Sesi", sessionCount: 8, price: 900000 },
        ],
      });
    expect(createProg.status).toBe(201);
    const programId = createProg.body.data.id as string;
    const pkg4 = (
      createProg.body.data.packageOptions as Array<{
        id: string;
        sessionCount: number;
      }>
    ).find((p) => p.sessionCount === 4)!;

    // Pick a Wednesday >= 14 days ahead, blackout week +1
    const baseDate = nextWeekdayDateKey(3, 14);
    const blackoutDate = addDaysToDateKey(baseDate, 7);
    const blackoutRes = await request(app)
      .post(`/api/v1/tutors/${tutorPrivate.tutorId}/blackouts`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ date: blackoutDate, reason: "Cuti keluarga" });
    expect(blackoutRes.status).toBe(201);

    const startAt = jakartaDateTimeToUtc(baseDate, 10 * 60);
    const bookRes = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({
        childId: childA1,
        programId,
        packageOptionId: pkg4.id,
        startAt: startAt.toISOString(),
      });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.data.enrollment.status).toBe("PENDING_PAYMENT");
    expect(bookRes.body.data.enrollment.totalSessions).toBe(4);
    expect(bookRes.body.data.invoice.status).toBe("UNPAID");
    expect(bookRes.body.data.invoice.amount).toBe(480000);

    const reservations = bookRes.body.data.slotReservations as Array<{
      id: string;
      startAt: string;
      endAt: string;
      expiresAt: string;
      status: string;
    }>;
    expect(reservations).toHaveLength(4);
    const expectedDates = [
      baseDate,
      addDaysToDateKey(baseDate, 14), // skipped +7 blackout
      addDaysToDateKey(baseDate, 21),
      addDaysToDateKey(baseDate, 28),
    ];
    expect(
      reservations.map((r) => toJakartaDateKey(new Date(r.startAt)))
    ).toEqual(expectedDates);
    expect(
      reservations.every(
        (r) =>
          r.status === "HELD" && r.expiresAt === bookRes.body.data.invoice.expiresAt
      )
    ).toBe(true);

    // Another parent booking the 3rd reserved slot gets 409 SCHEDULE_CONFLICT
    const conflictRes = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({
        childId: childB1,
        programId,
        packageOptionId: pkg4.id,
        startAt: jakartaDateTimeToUtc(expectedDates[2], 10 * 60).toISOString(),
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe("SCHEDULE_CONFLICT");

    // Child conflict: same child trying to book overlapping time gets 409 CHILD_SCHEDULE_CONFLICT
    const altTutorRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerB.token}`)
      .send({
        tutorId: providerB.ownerTutorId,
        subjectId,
        title: "Privat Provider B",
        level: "SD",
        type: "PRIVATE",
        durationMinutes: 60,
        packageOptions: [{ label: "1 Sesi", sessionCount: 1, price: 100000 }],
      });
    expect(altTutorRes.status).toBe(201);
    await request(app)
      .put(`/api/v1/tutors/${providerB.ownerTutorId}/availability`)
      .set("Authorization", `Bearer ${providerB.token}`)
      .send({
        slots: [
          {
            dayOfWeek: 3,
            startMinute: 9 * 60,
            endMinute: 18 * 60,
            isActive: true,
          },
        ],
      });
    const childConflictRes = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({
        childId: childA1,
        programId: altTutorRes.body.data.id,
        packageOptionId: altTutorRes.body.data.packageOptions[0].id,
        startAt: startAt.toISOString(),
      });
    expect(childConflictRes.status).toBe(409);
    expect(childConflictRes.body.error.code).toBe("CHILD_SCHEDULE_CONFLICT");

    // Free private trial materializes 1 SCHEDULED ClassSession with no invoice
    const trialDate = addDaysToDateKey(baseDate, 3); // Saturday
    const trialStartAt = jakartaDateTimeToUtc(trialDate, 14 * 60);
    const privTrialRes = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({
        childId: childB1,
        programId,
        isTrial: true,
        startAt: trialStartAt.toISOString(),
      });
    expect(privTrialRes.status).toBe(201);
    expect(privTrialRes.body.data.enrollment.status).toBe("ACTIVE");
    expect(privTrialRes.body.data.invoice).toBeNull();
    expect(privTrialRes.body.data.sessions).toHaveLength(1);
    expect(privTrialRes.body.data.sessions[0].status).toBe("SCHEDULED");

    // Post-trial private upgrade with packageOptionId
    const privUpgradeRes = await request(app)
      .post(`/api/v1/enrollments/${privTrialRes.body.data.enrollment.id}/renew`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({
        packageOptionId: pkg4.id,
        startAt: jakartaDateTimeToUtc(
          addDaysToDateKey(trialDate, 7),
          14 * 60
        ).toISOString(),
      });
    expect(privUpgradeRes.status).toBe(201);
    expect(privUpgradeRes.body.data.enrollment.renewedFromId).toBe(
      privTrialRes.body.data.enrollment.id
    );
    expect(privUpgradeRes.body.data.slotReservations).toHaveLength(4);
    expect(privUpgradeRes.body.data.invoice.status).toBe("UNPAID");
  });

  it("Review Focus #1: serializes simultaneous bookings for the last group seat and same private slot (strictly one 201 and one 409)", async () => {
    // Group maxStudents = 1 race
    const groupRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: providerA.ownerTutorId,
        subjectId,
        title: "Kelas Grup 1 Kursi",
        level: "SD",
        type: "GROUP",
        maxStudents: 1,
        durationMinutes: 60,
        packagePrice: 200000,
        sessionsPerPackage: 2,
        trialEnabled: false,
        scheduleRules: [
          { dayOfWeek: 4, startMinute: 18 * 60, endMinute: 19 * 60 },
        ],
      });
    expect(groupRes.status).toBe(201);
    const groupProgId = groupRes.body.data.id as string;

    const groupSessions = await request(app).get(
      `/api/v1/public/programs/${groupProgId}/sessions`
    );
    const firstSessionId = groupSessions.body.data[0].id as string;

    const [g1, g2] = await Promise.all([
      request(app)
        .post("/api/v1/bookings/group")
        .set("Authorization", `Bearer ${parentA.token}`)
        .send({
          childId: childA2,
          programId: groupProgId,
          startSessionId: firstSessionId,
        }),
      request(app)
        .post("/api/v1/bookings/group")
        .set("Authorization", `Bearer ${parentB.token}`)
        .send({
          childId: childB1,
          programId: groupProgId,
          startSessionId: firstSessionId,
        }),
    ]);

    const groupStatuses = [g1.status, g2.status].sort();
    expect(groupStatuses).toEqual([201, 409]);

    // Private same-slot race
    const privRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: tutorPrivate.tutorId,
        subjectId,
        title: "Privat Balapan Slot",
        level: "SD",
        type: "PRIVATE",
        durationMinutes: 60,
        packageOptions: [{ label: "1 Sesi", sessionCount: 1, price: 120000 }],
      });
    expect(privRes.status).toBe(201);
    const privProgId = privRes.body.data.id as string;
    const privPkgId = privRes.body.data.packageOptions[0].id as string;

    const raceDate = nextWeekdayDateKey(5, 20); // Friday
    const raceStartAt = jakartaDateTimeToUtc(raceDate, 17 * 60).toISOString();

    const [p1, p2] = await Promise.all([
      request(app)
        .post("/api/v1/bookings/private")
        .set("Authorization", `Bearer ${parentA.token}`)
        .send({
          childId: childA2,
          programId: privProgId,
          packageOptionId: privPkgId,
          startAt: raceStartAt,
        }),
      request(app)
        .post("/api/v1/bookings/private")
        .set("Authorization", `Bearer ${parentB.token}`)
        .send({
          childId: childB1,
          programId: privProgId,
          packageOptionId: privPkgId,
          startAt: raceStartAt,
        }),
    ]);

    const privStatuses = [p1.status, p2.status].sort();
    expect(privStatuses).toEqual([201, 409]);
  });

  it("Review Focus #4: releases expired UNPAID & AWAITING_VERIFICATION invoices lazily and lets new bookings claim the freed seat/slot", async () => {
    // 1. Group seat zombie expiry
    const groupRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: tutorA.tutorId,
        subjectId,
        title: "Grup Zombie Expiry",
        level: "SD",
        type: "GROUP",
        maxStudents: 1,
        durationMinutes: 60,
        packagePrice: 180000,
        sessionsPerPackage: 2,
        scheduleRules: [
          { dayOfWeek: 6, startMinute: 10 * 60, endMinute: 11 * 60 },
        ],
      });
    expect(groupRes.status).toBe(201);
    const groupProgId = groupRes.body.data.id as string;
    const sessList = await request(app).get(
      `/api/v1/public/programs/${groupProgId}/sessions`
    );
    const sessionId = sessList.body.data[0].id as string;

    const firstGroupBook = await request(app)
      .post("/api/v1/bookings/group")
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({
        childId: childA1,
        programId: groupProgId,
        startSessionId: sessionId,
      });
    expect(firstGroupBook.status).toBe(201);
    const oldGroupInvId = firstGroupBook.body.data.invoice.id as string;
    const oldGroupEnrId = firstGroupBook.body.data.enrollment.id as string;

    // Backdate invoice expiresAt into the past
    const pastDate = new Date(Date.now() - 60_000);
    await prisma.invoice.update({
      where: { id: oldGroupInvId },
      data: { expiresAt: pastDate },
    });

    // Public session listing lazily frees the seat
    const refreshedSess = await request(app).get(
      `/api/v1/public/programs/${groupProgId}/sessions`
    );
    expect(refreshedSess.status).toBe(200);
    expect(refreshedSess.body.data[0].remainingSeats).toBe(1);

    const oldGroupInv = await prisma.invoice.findUnique({
      where: { id: oldGroupInvId },
    });
    const oldGroupEnr = await prisma.enrollment.findUnique({
      where: { id: oldGroupEnrId },
    });
    expect(oldGroupInv?.status).toBe("EXPIRED");
    expect(oldGroupEnr?.status).toBe("EXPIRED");

    // New booking succeeds
    const secondGroupBook = await request(app)
      .post("/api/v1/bookings/group")
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({
        childId: childB1,
        programId: groupProgId,
        startSessionId: sessionId,
      });
    expect(secondGroupBook.status).toBe(201);

    // 2. Private slot zombie expiry triggered directly by booking + AWAITING_VERIFICATION status
    const privRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: tutorPrivate.tutorId,
        subjectId,
        title: "Privat Zombie Expiry",
        level: "SD",
        type: "PRIVATE",
        durationMinutes: 60,
        packageOptions: [{ label: "2 Sesi", sessionCount: 2, price: 240000 }],
      });
    expect(privRes.status).toBe(201);
    const privProgId = privRes.body.data.id as string;
    const privPkgId = privRes.body.data.packageOptions[0].id as string;

    const slotDate = nextWeekdayDateKey(1, 25); // Monday
    const slotStartAt = jakartaDateTimeToUtc(slotDate, 13 * 60).toISOString();

    const firstPrivBook = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({
        childId: childA2,
        programId: privProgId,
        packageOptionId: privPkgId,
        startAt: slotStartAt,
      });
    expect(firstPrivBook.status).toBe(201);
    const oldPrivInvId = firstPrivBook.body.data.invoice.id as string;
    const oldPrivEnrId = firstPrivBook.body.data.enrollment.id as string;

    // Backdate and move invoice to AWAITING_VERIFICATION
    await prisma.invoice.update({
      where: { id: oldPrivInvId },
      data: {
        status: "AWAITING_VERIFICATION",
        expiresAt: new Date(Date.now() - 120_000),
      },
    });

    // Directly booking the same slot triggers releaseExpiredInvoices atomically
    const secondPrivBook = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({
        childId: childB1,
        programId: privProgId,
        packageOptionId: privPkgId,
        startAt: slotStartAt,
      });
    expect(secondPrivBook.status).toBe(201);

    const oldPrivInv = await prisma.invoice.findUnique({
      where: { id: oldPrivInvId },
    });
    const oldPrivEnr = await prisma.enrollment.findUnique({
      where: { id: oldPrivEnrId },
    });
    const oldReservations = await prisma.slotReservation.findMany({
      where: { enrollmentId: oldPrivEnrId },
    });
    expect(oldPrivInv?.status).toBe("EXPIRED");
    expect(oldPrivEnr?.status).toBe("EXPIRED");
    expect(oldReservations).toHaveLength(0);

    // Calling releaseExpiredInvoices when nothing is expired returns 0
    const noneExpired = await releaseExpiredInvoices();
    expect(noneExpired).toBe(0);
  });

  it("supports parent cancellation releasing slots, provider cancellation of active private sessions, cross-parent 403, and role-scoped enrollment listing", async () => {
    const privRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({
        tutorId: tutorPrivate.tutorId,
        subjectId,
        title: "Privat Cancel & List",
        level: "SD",
        type: "PRIVATE",
        durationMinutes: 60,
        trialEnabled: true,
        trialPrice: 0,
        packageOptions: [{ label: "1 Sesi", sessionCount: 1, price: 150000 }],
      });
    expect(privRes.status).toBe(201);
    const privProgId = privRes.body.data.id as string;
    const privPkgId = privRes.body.data.packageOptions[0].id as string;

    const cancelDate = nextWeekdayDateKey(2, 22);
    const cancelStartAt = jakartaDateTimeToUtc(cancelDate, 11 * 60).toISOString();

    // Cross-parent booking rejected with 403 FORBIDDEN
    const crossBook = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({
        childId: childA1,
        programId: privProgId,
        packageOptionId: privPkgId,
        startAt: cancelStartAt,
      });
    expect(crossBook.status).toBe(403);
    expect(crossBook.body.error.code).toBe("FORBIDDEN");

    const bookRes = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({
        childId: childA2,
        programId: privProgId,
        packageOptionId: privPkgId,
        startAt: cancelStartAt,
      });
    expect(bookRes.status).toBe(201);
    const enrId = bookRes.body.data.enrollment.id as string;
    const invId = bookRes.body.data.invoice.id as string;

    // Cross-parent cancel rejected with 403
    const crossCancel = await request(app)
      .post(`/api/v1/enrollments/${enrId}/cancel`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({});
    expect(crossCancel.status).toBe(403);

    // Owner parent cancels PENDING_PAYMENT enrollment -> releases slot
    const parentCancel = await request(app)
      .post(`/api/v1/enrollments/${enrId}/cancel`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({});
    expect(parentCancel.status).toBe(200);
    expect(parentCancel.body.data.status).toBe("CANCELLED");

    const cancelledInv = await prisma.invoice.findUnique({
      where: { id: invId },
    });
    expect(cancelledInv?.status).toBe("CANCELLED");
    const heldRes = await prisma.slotReservation.findMany({
      where: { enrollmentId: enrId },
    });
    expect(heldRes).toHaveLength(0);

    // Slot is immediately bookable again (using free trial for childB1)
    const rebookTrial = await request(app)
      .post("/api/v1/bookings/private")
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({
        childId: childB1,
        programId: privProgId,
        isTrial: true,
        startAt: cancelStartAt,
      });
    expect(rebookTrial.status).toBe(201);
    const activeTrialId = rebookTrial.body.data.enrollment.id as string;
    const trialSessionId = rebookTrial.body.data.sessions[0].id as string;

    // Parent cannot cancel an ACTIVE enrollment
    const parentCancelActive = await request(app)
      .post(`/api/v1/enrollments/${activeTrialId}/cancel`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({ reason: "Berubah pikiran" });
    expect(parentCancelActive.status).toBe(409);

    // Provider owner must provide reason
    const ownerCancelNoReason = await request(app)
      .post(`/api/v1/enrollments/${activeTrialId}/cancel`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({});
    expect(ownerCancelNoReason.status).toBe(400);

    // Provider owner cancels ACTIVE enrollment -> cancels future unattended private session
    const ownerCancel = await request(app)
      .post(`/api/v1/enrollments/${activeTrialId}/cancel`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ reason: "Tutor sakit mendadak" });
    expect(ownerCancel.status).toBe(200);
    expect(ownerCancel.body.data.status).toBe("CANCELLED");
    expect(ownerCancel.body.data.cancelReason).toBe("Tutor sakit mendadak");

    const cancelledSess = await prisma.classSession.findUnique({
      where: { id: trialSessionId },
    });
    expect(cancelledSess?.status).toBe("CANCELLED");

    // Role-scoped GET /api/v1/enrollments
    const parentAList = await request(app)
      .get(`/api/v1/enrollments?programId=${privProgId}`)
      .set("Authorization", `Bearer ${parentA.token}`);
    expect(parentAList.status).toBe(200);
    expect(parentAList.body.data).toHaveLength(1);
    expect(parentAList.body.data[0].childId).toBe(childA2);

    const providerAList = await request(app)
      .get(`/api/v1/enrollments?programId=${privProgId}&status=CANCELLED`)
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(providerAList.status).toBe(200);
    expect(providerAList.body.data).toHaveLength(2);

    const providerBList = await request(app)
      .get(`/api/v1/enrollments?programId=${privProgId}`)
      .set("Authorization", `Bearer ${providerB.token}`);
    expect(providerBList.status).toBe(200);
    expect(providerBList.body.data).toHaveLength(0);

    const adminList = await request(app)
      .get(`/api/v1/enrollments?programId=${privProgId}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data).toHaveLength(2);

    const tutorList = await request(app)
      .get("/api/v1/enrollments")
      .set("Authorization", `Bearer ${tutorA.token}`);
    expect(tutorList.status).toBe(403);
  });
});
