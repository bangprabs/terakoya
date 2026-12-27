import crypto from "crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { prisma } from "../lib/prisma";

const app = createApp();
const runId = crypto.randomUUID().slice(0, 8);
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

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

function dayOfWeekOfDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function jakartaDateTimeToUtc(dateKey: string, minuteOfDay: number): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minuteOfDay) - JAKARTA_OFFSET_MS);
}

function nextWeekdayDateKey(
  targetDayOfWeek: number,
  minDaysAhead = 7
): string {
  const baseKey = addDaysToDateKey(toJakartaDateKey(new Date()), minDaysAhead);
  const dow = dayOfWeekOfDateKey(baseKey);
  const delta = (targetDayOfWeek - dow + 7) % 7;
  return addDaysToDateKey(baseKey, delta);
}

async function createAdminUser(prefix = "admin") {
  const email = testEmail(`${prefix}-${crypto.randomBytes(2).toString("hex")}`);
  const bcrypt = await import("bcryptjs");
  const passwordHash = await bcrypt.hash("AdminPass123!", 10);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      fullName: `Admin ${runId}`,
      role: "PLATFORM_ADMIN",
    },
  });
  const loginRes = await request(app).post("/api/v1/auth/login").send({
    email,
    password: "AdminPass123!",
  });
  expect(loginRes.status).toBe(200);
  return {
    id: user.id,
    token: loginRes.body.data.accessToken as string,
  };
}

async function createSubject(label: string) {
  const slug = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${runId}-${crypto
    .randomBytes(2)
    .toString("hex")}`;
  const subject = await prisma.subject.create({
    data: {
      name: `${label} ${runId} ${crypto.randomBytes(2).toString("hex")}`,
      slug,
      isActive: true,
    },
  });
  createdSubjectIds.push(subject.id);
  return subject;
}

async function registerParent(prefix: string, fullName: string) {
  const email = testEmail(prefix);
  const res = await request(app).post("/api/v1/auth/register").send({
    fullName,
    email,
    password: "Password123!",
    phone: "081234567890",
    role: "PARENT",
  });
  expect(res.status).toBe(201);
  return {
    id: res.body.data.user.id as string,
    token: res.body.data.accessToken as string,
  };
}

async function createChild(token: string, fullName: string, level = "SD") {
  const res = await request(app)
    .post("/api/v1/children")
    .set("Authorization", `Bearer ${token}`)
    .send({ fullName, level });
  expect(res.status).toBe(201);
  return res.body.data as { id: string; fullName: string };
}

async function registerProviderOwner(prefix: string, providerName: string) {
  const email = testEmail(prefix);
  const res = await request(app).post("/api/v1/auth/register").send({
    fullName: `Pemilik ${providerName}`,
    email,
    password: "Password123!",
    phone: "081234567891",
    role: "PROVIDER_OWNER",
    providerName,
    city: "Sleman",
    district: "Depok",
  });
  expect(res.status).toBe(201);
  const token = res.body.data.accessToken as string;
  const pubRes = await request(app)
    .patch("/api/v1/provider/profile")
    .set("Authorization", `Bearer ${token}`)
    .send({ isPublished: true });
  expect(pubRes.status).toBe(200);
  return {
    userId: res.body.data.user.id as string,
    providerId: res.body.data.user.providerId as string,
    tutorId: res.body.data.user.tutorId as string,
    token,
  };
}

async function addProviderTutor(ownerToken: string, prefix: string, name: string) {
  const email = testEmail(prefix);
  const createRes = await request(app)
    .post("/api/v1/provider/tutors")
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({
      fullName: name,
      displayName: name,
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
    userId: createRes.body.data.userId as string,
    tutorId: createRes.body.data.id as string,
    token: loginRes.body.data.accessToken as string,
  };
}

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

      await prisma.review.deleteMany({
        where: {
          OR: [
            { parentId: { in: userIds } },
            { providerId: { in: providerIds } },
          ],
        },
      });
      await prisma.notification.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.sessionAttendanceReport.deleteMany({
        where: {
          OR: [
            { enrollment: { parentId: { in: userIds } } },
            { enrollment: { providerId: { in: providerIds } } },
          ],
        },
      });
      await prisma.ledgerEntry.deleteMany({
        where: { providerId: { in: providerIds } },
      });
      await prisma.payoutRequest.deleteMany({
        where: { providerId: { in: providerIds } },
      });
      await prisma.receipt.deleteMany({
        where: {
          invoice: {
            OR: [
              { parentId: { in: userIds } },
              { providerId: { in: providerIds } },
            ],
          },
        },
      });
      await prisma.paymentWebhookEvent.deleteMany({
        where: {
          invoice: {
            OR: [
              { parentId: { in: userIds } },
              { providerId: { in: providerIds } },
            ],
          },
        },
      });
      await prisma.invoice.deleteMany({
        where: {
          OR: [
            { parentId: { in: userIds } },
            { providerId: { in: providerIds } },
          ],
        },
      });
      await prisma.classSession.deleteMany({
        where: {
          OR: [
            { program: { providerId: { in: providerIds } } },
            { enrollment: { parentId: { in: userIds } } },
          ],
        },
      });
      await prisma.slotReservation.deleteMany({
        where: {
          OR: [
            { enrollment: { parentId: { in: userIds } } },
            { program: { providerId: { in: providerIds } } },
          ],
        },
      });
      await prisma.enrollment.deleteMany({
        where: {
          OR: [
            { parentId: { in: userIds } },
            { providerId: { in: providerIds } },
          ],
        },
      });
      await prisma.program.deleteMany({
        where: { providerId: { in: providerIds } },
      });
      await prisma.provider.deleteMany({
        where: { id: { in: providerIds } },
      });
      await prisma.child.deleteMany({
        where: { parentId: { in: userIds } },
      });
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
});

describe("Task 7: monitoring, tutor reporting, rescheduling, reviews, notifications & OpenAPI", () => {
  it("supports tutor session roster, fast reporting with idempotent quota updates, auto-completion, parent monitoring, and notifications", async () => {
    const subject = await createSubject("Matematika");
    const owner = await registerProviderOwner("owner-rep", "Les Ibu Ani");
    const tutor = await addProviderTutor(owner.token, "tutor-rep", "Kak Dini");
    const parent = await registerParent("parent-rep", "Bapak Hendra");
    const otherParent = await registerParent("other-rep", "Ibu Maya");
    const child = await createChild(parent.token, "Bima", "SD");
    const child2 = await createChild(otherParent.token, "Citra", "SD");
    const admin = await createAdminUser();

    const dateKey1 = nextWeekdayDateKey(1, 3);
    const dateKey2 = addDaysToDateKey(dateKey1, 7);
    const startAt1 = jakartaDateTimeToUtc(dateKey1, 16 * 60);
    const endAt1 = jakartaDateTimeToUtc(dateKey1, 17 * 60);
    const startAt2 = jakartaDateTimeToUtc(dateKey2, 16 * 60);
    const endAt2 = jakartaDateTimeToUtc(dateKey2, 17 * 60);

    const progRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        tutorId: tutor.tutorId,
        subjectId: subject.id,
        title: "Matematika SD Ceria",
        level: "SD",
        type: "GROUP",
        maxStudents: 6,
        durationMinutes: 60,
        packagePrice: 200000,
        sessionsPerPackage: 2,
        scheduleRules: [{ dayOfWeek: 1, startMinute: 16 * 60, endMinute: 17 * 60 }],
      });
    expect(progRes.status).toBe(201);
    const programId = progRes.body.data.id as string;

    const session1 = await prisma.classSession.create({
      data: { programId, tutorId: tutor.tutorId, startAt: startAt1, endAt: endAt1, status: "SCHEDULED" },
    });
    const session2 = await prisma.classSession.create({
      data: { programId, tutorId: tutor.tutorId, startAt: startAt2, endAt: endAt2, status: "SCHEDULED" },
    });

    const enrollment1 = await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId,
        parentId: parent.id,
        childId: child.id,
        status: "ACTIVE",
        totalSessions: 2,
        consumedSessions: 0,
        price: 200000,
        startAt: startAt1,
      },
    });
    const enrollment2 = await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId,
        parentId: otherParent.id,
        childId: child2.id,
        status: "ACTIVE",
        totalSessions: 2,
        consumedSessions: 0,
        price: 200000,
        startAt: startAt1,
      },
    });

    // Tutor cannot use scope=provider
    const forbiddenScope = await request(app)
      .get("/api/v1/tutor/sessions?scope=provider")
      .set("Authorization", `Bearer ${tutor.token}`);
    expect(forbiddenScope.status).toBe(403);

    // Provider owner can fetch scope=provider
    const ownerSessions = await request(app)
      .get("/api/v1/tutor/sessions?scope=provider")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(ownerSessions.status).toBe(200);
    expect(ownerSessions.body.data.some((s: { id: string }) => s.id === session1.id)).toBe(true);

    // Tutor fetches roster in 1 view
    const tutorSessions = await request(app)
      .get(`/api/v1/tutor/sessions?from=${dateKey1}&to=${dateKey2}`)
      .set("Authorization", `Bearer ${tutor.token}`);
    expect(tutorSessions.status).toBe(200);
    const fetchedS1 = tutorSessions.body.data.find((s: { id: string }) => s.id === session1.id);
    expect(fetchedS1).toBeDefined();
    expect(fetchedS1.roster.map((r: { childId: string }) => r.childId)).toEqual(
      expect.arrayContaining([child.id, child2.id])
    );

    // Submit session 1 report: Bima PRESENT, Citra EXCUSED (EXCUSED must not consume quota)
    const reportRes1 = await request(app)
      .post(`/api/v1/sessions/${session1.id}/report`)
      .set("Authorization", `Bearer ${tutor.token}`)
      .send({
        topicSummary: "Pecahan senilai dan penyederhanaan",
        classNotes: "Kelas aktif berdiskusi",
        reports: [
          {
            childId: child.id,
            enrollmentId: enrollment1.id,
            attendance: "PRESENT",
            comprehensionScore: 5,
            homework: "Kerjakan halaman 12 no 1-5",
            parentNote: "Bima sangat fokus hari ini.",
          },
          {
            childId: child2.id,
            enrollmentId: enrollment2.id,
            attendance: "EXCUSED",
            parentNote: "Izin sakit demam.",
          },
        ],
      });
    expect(reportRes1.status).toBe(200);
    expect(reportRes1.body.data.session.status).toBe("COMPLETED");

    // Re-submit report edit: MUST NOT double-increment consumedSessions
    const reportEditRes = await request(app)
      .post(`/api/v1/sessions/${session1.id}/report`)
      .set("Authorization", `Bearer ${tutor.token}`)
      .send({
        topicSummary: "Pecahan senilai & desimal",
        classNotes: "Kelas aktif berdiskusi",
        reports: [
          {
            childId: child.id,
            enrollmentId: enrollment1.id,
            attendance: "PRESENT",
            comprehensionScore: 4,
            homework: "Kerjakan halaman 12 no 1-5",
            parentNote: "Bima sangat fokus hari ini.",
          },
        ],
      });
    expect(reportEditRes.status).toBe(200);

    const e1AfterFirst = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollment1.id } });
    const e2AfterFirst = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollment2.id } });
    expect(e1AfterFirst.consumedSessions).toBe(1);
    expect(e1AfterFirst.status).toBe("ACTIVE");
    expect(e2AfterFirst.consumedSessions).toBe(0);

    // Submit session 2 report -> Bima reaches 2/2 -> Enrollment auto-transitions to COMPLETED
    const reportRes2 = await request(app)
      .post(`/api/v1/sessions/${session2.id}/report`)
      .set("Authorization", `Bearer ${tutor.token}`)
      .send({
        topicSummary: "Operasi penjumlahan pecahan",
        reports: [
          {
            childId: child.id,
            enrollmentId: enrollment1.id,
            attendance: "LATE",
            comprehensionScore: 5,
            parentNote: "Sempat terlambat 10 menit namun cepat mengejar materi.",
          },
        ],
      });
    expect(reportRes2.status).toBe(200);
    const e1AfterSecond = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollment1.id } });
    expect(e1AfterSecond.consumedSessions).toBe(2);
    expect(e1AfterSecond.status).toBe("COMPLETED");

    // Parent monitoring check
    const monMonth = dateKey1.slice(0, 7);
    const monRes = await request(app)
      .get(`/api/v1/children/${child.id}/monitoring?programId=${programId}&month=${monMonth}`)
      .set("Authorization", `Bearer ${parent.token}`);
    expect(monRes.status).toBe(200);
    expect(monRes.body.data.child.id).toBe(child.id);
    expect(monRes.body.data.stats.totalRecordedSessions).toBeGreaterThanOrEqual(1);
    expect(monRes.body.data.stats.attendanceRate).toBe(100);
    expect(monRes.body.data.stats.avgComprehension).toBeGreaterThanOrEqual(4);
    expect(monRes.body.data.stats.bySubject.length).toBe(1);
    expect(monRes.body.data.timeline[0].topicSummary).toBeDefined();

    // Cross-parent monitoring forbidden
    const crossMon = await request(app)
      .get(`/api/v1/children/${child.id}/monitoring`)
      .set("Authorization", `Bearer ${otherParent.token}`);
    expect(crossMon.status).toBe(403);

    // Admin can view monitoring
    const adminMon = await request(app)
      .get(`/api/v1/children/${child.id}/monitoring`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminMon.status).toBe(200);

    // Parent received unread SESSION_REPORT notifications, mark one read, then read-all
    const notifRes = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${parent.token}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.unreadCount).toBeGreaterThanOrEqual(2);
    const firstNotifId = notifRes.body.data.items[0].id as string;
    expect(
      notifRes.body.data.items.some((n: { type: string }) => n.type === "SESSION_REPORT")
    ).toBe(true);

    const readOne = await request(app)
      .patch(`/api/v1/notifications/${firstNotifId}/read`)
      .set("Authorization", `Bearer ${parent.token}`);
    expect(readOne.status).toBe(200);
    expect(readOne.body.data.isRead).toBe(true);

    // Cross-user notification read is forbidden
    const crossNotif = await request(app)
      .patch(`/api/v1/notifications/${firstNotifId}/read`)
      .set("Authorization", `Bearer ${otherParent.token}`);
    expect(crossNotif.status).toBe(403);

    const readAll = await request(app)
      .post("/api/v1/notifications/read-all")
      .set("Authorization", `Bearer ${parent.token}`);
    expect(readAll.status).toBe(200);

    const afterReadAll = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${parent.token}`);
    expect(afterReadAll.body.data.unreadCount).toBe(0);
  });

  it("cancels group and private sessions without consuming quota and notifies parents", async () => {
    const subject = await createSubject("Bahasa Inggris");
    const owner = await registerProviderOwner("owner-cancel", "English House");
    const parent = await registerParent("parent-cancel", "Ibu Dewi");
    const child = await createChild(parent.token, "Fajar", "SD");

    const groupDateKey = nextWeekdayDateKey(2, 5);
    const groupRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        tutorId: owner.tutorId,
        subjectId: subject.id,
        title: "English Fun Group",
        level: "SD",
        type: "GROUP",
        maxStudents: 5,
        durationMinutes: 60,
        packagePrice: 250000,
        sessionsPerPackage: 4,
        scheduleRules: [{ dayOfWeek: 2, startMinute: 15 * 60, endMinute: 16 * 60 }],
      });
    expect(groupRes.status).toBe(201);
    const groupProgramId = groupRes.body.data.id as string;

    const privRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        tutorId: owner.tutorId,
        subjectId: subject.id,
        title: "English Private",
        level: "SD",
        type: "PRIVATE",
        durationMinutes: 60,
        packageOptions: [{ label: "4 Sesi", sessionCount: 4, price: 400000 }],
      });
    expect(privRes.status).toBe(201);
    const privProgramId = privRes.body.data.id as string;

    const gSession = await prisma.classSession.create({
      data: {
        programId: groupProgramId,
        tutorId: owner.tutorId,
        startAt: jakartaDateTimeToUtc(groupDateKey, 15 * 60),
        endAt: jakartaDateTimeToUtc(groupDateKey, 16 * 60),
        status: "SCHEDULED",
      },
    });
    const gEnroll = await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId: groupProgramId,
        parentId: parent.id,
        childId: child.id,
        status: "ACTIVE",
        totalSessions: 4,
        consumedSessions: 0,
        price: 250000,
        startAt: gSession.startAt,
      },
    });

    const pEnroll = await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId: privProgramId,
        parentId: parent.id,
        childId: child.id,
        status: "ACTIVE",
        totalSessions: 4,
        consumedSessions: 0,
        price: 400000,
        startAt: new Date(Date.now() + 2 * DAY_MS),
      },
    });
    const pSession = await prisma.classSession.create({
      data: {
        programId: privProgramId,
        tutorId: owner.tutorId,
        enrollmentId: pEnroll.id,
        startAt: new Date(Date.now() + 2 * DAY_MS),
        endAt: new Date(Date.now() + 2 * DAY_MS + HOUR_MS),
        status: "SCHEDULED",
      },
    });

    const cancelG = await request(app)
      .post(`/api/v1/sessions/${gSession.id}/cancel`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ reason: "Tutor ada rapat mendadak." });
    expect(cancelG.status).toBe(200);
    expect(cancelG.body.data.session.status).toBe("CANCELLED");

    const cancelP = await request(app)
      .post(`/api/v1/sessions/${pSession.id}/cancel`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ reason: "Ruang kelas sedang direnovasi." });
    expect(cancelP.status).toBe(200);
    expect(cancelP.body.data.makeupRequired).toBe(true);

    const gAfter = await prisma.enrollment.findUniqueOrThrow({ where: { id: gEnroll.id } });
    const pAfter = await prisma.enrollment.findUniqueOrThrow({ where: { id: pEnroll.id } });
    expect(gAfter.consumedSessions).toBe(0);
    expect(pAfter.consumedSessions).toBe(0);

    const notifRes = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${parent.token}`);
    expect(
      notifRes.body.data.items.filter((n: { type: string }) => n.type === "SESSION_CANCELLED").length
    ).toBeGreaterThanOrEqual(2);
  });

  it("enforces 12-hour cutoff for parent private reschedule and handles tutor override", async () => {
    const subject = await createSubject("IPA");
    const owner = await registerProviderOwner("owner-priv-rs", "Bimbel Sains");
    const parent = await registerParent("parent-priv-rs", "Bapak Andi");
    const child = await createChild(parent.token, "Riko", "SMP");

    // Open full availability for every day 08:00 - 21:00
    const availRes = await request(app)
      .put(`/api/v1/tutors/${owner.tutorId}/availability`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        slots: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startMinute: 8 * 60,
          endMinute: 21 * 60,
          isActive: true,
        })),
      });
    expect(availRes.status).toBe(200);

    const progRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        tutorId: owner.tutorId,
        subjectId: subject.id,
        title: "IPA Privat SMP",
        level: "SMP",
        type: "PRIVATE",
        durationMinutes: 60,
        packageOptions: [{ label: "4 Sesi", sessionCount: 4, price: 400000 }],
      });
    expect(progRes.status).toBe(201);
    const programId = progRes.body.data.id as string;

    const enrollment = await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId,
        parentId: parent.id,
        childId: child.id,
        status: "ACTIVE",
        totalSessions: 4,
        consumedSessions: 0,
        price: 400000,
        startAt: new Date(Date.now() + 6 * HOUR_MS),
      },
    });

    const soonSession = await prisma.classSession.create({
      data: {
        programId,
        tutorId: owner.tutorId,
        enrollmentId: enrollment.id,
        startAt: new Date(Date.now() + 6 * HOUR_MS),
        endAt: new Date(Date.now() + 7 * HOUR_MS),
        status: "SCHEDULED",
      },
    });

    const targetDate = nextWeekdayDateKey(3, 5);
    const targetStart = jakartaDateTimeToUtc(targetDate, 10 * 60);

    // Parent < 12h -> 400 RESCHEDULE_CUTOFF_PASSED
    const tooLate = await request(app)
      .post(`/api/v1/sessions/${soonSession.id}/reschedule`)
      .set("Authorization", `Bearer ${parent.token}`)
      .send({ newStartAt: targetStart.toISOString(), reason: "Ada acara keluarga" });
    expect(tooLate.status).toBe(400);
    expect(tooLate.body.error.code).toBe("RESCHEDULE_CUTOFF_PASSED");

    // Tutor CAN reschedule even < 12h
    const tutorOverride = await request(app)
      .post(`/api/v1/sessions/${soonSession.id}/reschedule`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ newStartAt: targetStart.toISOString(), reason: "Digeser ke pagi" });
    expect(tutorOverride.status).toBe(200);
    expect(tutorOverride.body.data.session.status).toBe("RESCHEDULED");

    // Now session is > 12h away -> Parent CAN reschedule into another free slot
    const parentTargetStart = jakartaDateTimeToUtc(targetDate, 14 * 60);
    const parentOk = await request(app)
      .post(`/api/v1/sessions/${soonSession.id}/reschedule`)
      .set("Authorization", `Bearer ${parent.token}`)
      .send({ newStartAt: parentTargetStart.toISOString(), reason: "Lebih cocok siang" });
    expect(parentOk.status).toBe(200);
    expect(parentOk.body.data.session.status).toBe("RESCHEDULED");
    expect(new Date(parentOk.body.data.session.startAt).getTime()).toBe(parentTargetStart.getTime());

    // Tutor received notification from parent reschedule
    const ownerNotifs = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(
      ownerNotifs.body.data.items.some((n: { type: string }) => n.type === "SESSION_RESCHEDULED")
    ).toBe(true);
  });

  it("reschedules group session non-blockingly with excludeProgramId, warns conflicted child, auto-marks EXCUSED, and notifies parents", async () => {
    const subject = await createSubject("Calistung");
    const owner = await registerProviderOwner("owner-grp-rs", "Rumah Calistung");
    const otherOwner = await registerProviderOwner("owner-other-cls", "Sanggar Seni");
    const parentA = await registerParent("parent-grp-a", "Ibu Sari");
    const parentB = await registerParent("parent-grp-b", "Ibu Lilis");
    const childA = await createChild(parentA.token, "Dira", "PAUD_TK");
    const childB = await createChild(parentB.token, "Eko", "PAUD_TK");

    const wedKey = nextWeekdayDateKey(3, 6);
    const grpRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        tutorId: owner.tutorId,
        subjectId: subject.id,
        title: "Calistung Sore",
        level: "PAUD_TK",
        type: "GROUP",
        maxStudents: 5,
        durationMinutes: 60,
        packagePrice: 200000,
        sessionsPerPackage: 4,
        scheduleRules: [{ dayOfWeek: 3, startMinute: 16 * 60, endMinute: 17 * 60 }],
      });
    expect(grpRes.status).toBe(201);
    const grpProgramId = grpRes.body.data.id as string;

    // Move slightly later on the SAME day (16:30-17:30 overlaps 16:00-17:00 weekly rule)
    const oldStart = jakartaDateTimeToUtc(wedKey, 16 * 60);
    const newStart = jakartaDateTimeToUtc(wedKey, 16 * 60 + 30);

    // Reuse the real auto-generated rolling group session on Wednesday
    const grpSession = await prisma.classSession.findFirstOrThrow({
      where: {
        programId: grpProgramId,
        startAt: oldStart,
      },
    });

    const enrollA = await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId: grpProgramId,
        parentId: parentA.id,
        childId: childA.id,
        status: "ACTIVE",
        totalSessions: 4,
        consumedSessions: 0,
        price: 200000,
        startAt: oldStart,
      },
    });
    await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId: grpProgramId,
        parentId: parentB.id,
        childId: childB.id,
        status: "ACTIVE",
        totalSessions: 4,
        consumedSessions: 0,
        price: 200000,
        startAt: oldStart,
      },
    });

    // Give childA an overlapping private class at 16:45-17:45 with another provider
    const otherProgRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${otherOwner.token}`)
      .send({
        tutorId: otherOwner.tutorId,
        subjectId: subject.id,
        title: "Privat Melukis",
        level: "PAUD_TK",
        type: "PRIVATE",
        durationMinutes: 60,
        packageOptions: [{ label: "1 Sesi", sessionCount: 1, price: 100000 }],
      });
    expect(otherProgRes.status).toBe(201);
    const otherEnroll = await prisma.enrollment.create({
      data: {
        providerId: otherOwner.providerId,
        programId: otherProgRes.body.data.id,
        parentId: parentA.id,
        childId: childA.id,
        status: "ACTIVE",
        totalSessions: 1,
        consumedSessions: 0,
        price: 100000,
        startAt: newStart,
      },
    });
    await prisma.classSession.create({
      data: {
        programId: otherProgRes.body.data.id,
        tutorId: otherOwner.tutorId,
        enrollmentId: otherEnroll.id,
        startAt: jakartaDateTimeToUtc(wedKey, 16 * 60 + 45),
        endAt: jakartaDateTimeToUtc(wedKey, 17 * 60 + 45),
        status: "SCHEDULED",
      },
    });

    // Parent cannot reschedule group session
    const parentForbidden = await request(app)
      .post(`/api/v1/sessions/${grpSession.id}/reschedule`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({ newStartAt: newStart.toISOString() });
    expect(parentForbidden.status).toBe(403);

    // Owner reschedules group session non-blockingly even though it overlaps its own rule & childA
    const resched = await request(app)
      .post(`/api/v1/sessions/${grpSession.id}/reschedule`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ newStartAt: newStart.toISOString(), reason: "Mundur 30 menit" });
    expect(resched.status).toBe(200);
    expect(resched.body.data.session.status).toBe("RESCHEDULED");
    expect(resched.body.data.warnings.length).toBe(1);
    expect(resched.body.data.warnings[0].childId).toBe(childA.id);

    const excusedReport = await prisma.sessionAttendanceReport.findUnique({
      where: { sessionId_childId: { sessionId: grpSession.id, childId: childA.id } },
    });
    expect(excusedReport?.attendance).toBe("EXCUSED");

    const enrollAAfter = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollA.id } });
    expect(enrollAAfter.consumedSessions).toBe(0);

    // Both parents notified
    const notifA = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${parentA.token}`);
    const notifB = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${parentB.token}`);
    expect(notifA.body.data.items.some((n: { type: string }) => n.type === "SESSION_RESCHEDULED")).toBe(true);
    expect(notifB.body.data.items.some((n: { type: string }) => n.type === "SESSION_RESCHEDULED")).toBe(true);

    // Add a PENDING_PAYMENT child C whose schedule also conflicts at 16:30-17:30, then reschedule to 16:30 -> verify copy does NOT say "Izin"
    const parentC = await registerParent("parent-grp-c", "Ibu Wati");
    const childC = await createChild(parentC.token, "Rina", "PAUD_TK");
    await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId: grpProgramId,
        parentId: parentC.id,
        childId: childC.id,
        status: "PENDING_PAYMENT",
        totalSessions: 4,
        consumedSessions: 0,
        price: 200000,
        startAt: oldStart,
        expiresAt: new Date(Date.now() + HOUR_MS),
      },
    });
    const otherEnrollC = await prisma.enrollment.create({
      data: {
        providerId: otherOwner.providerId,
        programId: otherProgRes.body.data.id,
        parentId: parentC.id,
        childId: childC.id,
        status: "ACTIVE",
        totalSessions: 1,
        consumedSessions: 0,
        price: 100000,
        startAt: newStart,
      },
    });
    await prisma.classSession.create({
      data: {
        programId: otherProgRes.body.data.id,
        tutorId: otherOwner.tutorId,
        enrollmentId: otherEnrollC.id,
        startAt: jakartaDateTimeToUtc(wedKey, 16 * 60 + 45),
        endAt: jakartaDateTimeToUtc(wedKey, 17 * 60 + 45),
        status: "SCHEDULED",
      },
    });

    const reschedPendingConflict = await request(app)
      .post(`/api/v1/sessions/${grpSession.id}/reschedule`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        newStartAt: jakartaDateTimeToUtc(wedKey, 16 * 60 + 20).toISOString(),
        reason: "Mundur 20 menit",
      });
    expect(reschedPendingConflict.status).toBe(200);
    expect(
      reschedPendingConflict.body.data.warnings.some((w: { childId: string }) => w.childId === childC.id)
    ).toBe(true);
    const reportForPendingC = await prisma.sessionAttendanceReport.findUnique({
      where: { sessionId_childId: { sessionId: grpSession.id, childId: childC.id } },
    });
    expect(reportForPendingC).toBeNull();
    const notifC = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${parentC.token}`);
    const latestNotifC = notifC.body.data.items.find(
      (n: { type: string }) => n.type === "SESSION_RESCHEDULED"
    );
    expect(latestNotifC).toBeDefined();
    expect(latestNotifC.body).not.toMatch(/dicatat Izin/i);
    expect(latestNotifC.body).toMatch(/pembayaran/i);

    // Reschedule again to a non-conflicting time (19:00-20:00) -> stale auto-EXCUSED report for childA must be deleted
    const reschedClear = await request(app)
      .post(`/api/v1/sessions/${grpSession.id}/reschedule`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        newStartAt: jakartaDateTimeToUtc(wedKey, 19 * 60).toISOString(),
        reason: "Pindah ke malam agar semua bisa ikut",
      });
    expect(reschedClear.status).toBe(200);
    expect(reschedClear.body.data.warnings.length).toBe(0);
    const excusedAfterClear = await prisma.sessionAttendanceReport.findUnique({
      where: { sessionId_childId: { sessionId: grpSession.id, childId: childA.id } },
    });
    expect(excusedAfterClear).toBeNull();
  });

  it("rejects report update with mismatched enrollmentId and rejects EXCUSED -> PRESENT when quota would exceed totalSessions", async () => {
    const subject = await createSubject("Fisika");
    const owner = await registerProviderOwner("owner-rep-guard", "Bimbel Guard");
    const parent = await registerParent("parent-rep-guard", "Bapak Rudi");
    const child = await createChild(parent.token, "Tegar", "SMA");

    const progRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        tutorId: owner.tutorId,
        subjectId: subject.id,
        title: "Fisika Grup Guard",
        level: "SMA",
        type: "GROUP",
        maxStudents: 5,
        durationMinutes: 60,
        packagePrice: 200000,
        sessionsPerPackage: 1,
        scheduleRules: [{ dayOfWeek: 4, startMinute: 16 * 60, endMinute: 17 * 60 }],
      });
    expect(progRes.status).toBe(201);
    const programId = progRes.body.data.id as string;

    const thuKey = nextWeekdayDateKey(4, 4);
    const startAt = jakartaDateTimeToUtc(thuKey, 16 * 60);
    const session = await prisma.classSession.findFirstOrThrow({
      where: { programId, startAt },
    });

    const enrollOriginal = await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId,
        parentId: parent.id,
        childId: child.id,
        status: "ACTIVE",
        totalSessions: 1,
        consumedSessions: 0,
        price: 200000,
        startAt,
      },
    });
    const enrollRenewal = await prisma.enrollment.create({
      data: {
        providerId: owner.providerId,
        programId,
        parentId: parent.id,
        childId: child.id,
        status: "ACTIVE",
        totalSessions: 1,
        consumedSessions: 0,
        price: 200000,
        startAt: new Date(startAt.getTime() + 7 * DAY_MS),
      },
    });

    // Initial report: EXCUSED on enrollOriginal (consumedSessions stays 0)
    const initial = await request(app)
      .post(`/api/v1/sessions/${session.id}/report`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        topicSummary: "Kinematika dasar",
        reports: [
          {
            childId: child.id,
            enrollmentId: enrollOriginal.id,
            attendance: "EXCUSED",
            parentNote: "Izin acara sekolah.",
          },
        ],
      });
    expect(initial.status).toBe(200);

    // Updating the same (sessionId, childId) report with a different enrollmentId must fail 400
    const mismatchRes = await request(app)
      .post(`/api/v1/sessions/${session.id}/report`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        topicSummary: "Kinematika dasar revisi",
        reports: [
          {
            childId: child.id,
            enrollmentId: enrollRenewal.id,
            attendance: "PRESENT",
          },
        ],
      });
    expect(mismatchRes.status).toBe(400);
    expect(mismatchRes.body.error.code).toBe("VALIDATION_ERROR");

    // Verify neither enrollment quota was corrupted
    const origCheck = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollOriginal.id } });
    const renCheck = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollRenewal.id } });
    expect(origCheck.consumedSessions).toBe(0);
    expect(renCheck.consumedSessions).toBe(0);

    // Mark enrollOriginal COMPLETED at 1/1 via another session, then attempt EXCUSED -> PRESENT on original report
    await prisma.enrollment.update({
      where: { id: enrollOriginal.id },
      data: { consumedSessions: 1, status: "COMPLETED", completedAt: new Date() },
    });

    const overflowRes = await request(app)
      .post(`/api/v1/sessions/${session.id}/report`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        topicSummary: "Kinematika dasar revisi 2",
        reports: [
          {
            childId: child.id,
            enrollmentId: enrollOriginal.id,
            attendance: "PRESENT",
          },
        ],
      });
    expect(overflowRes.status).toBe(409);
    expect(overflowRes.body.error.code).toBe("ENROLLMENT_QUOTA_EXCEEDED");

    const origAfterOverflow = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollOriginal.id } });
    expect(origAfterOverflow.consumedSessions).toBe(1);
    const reportStillExcused = await prisma.sessionAttendanceReport.findUnique({
      where: { sessionId_childId: { sessionId: session.id, childId: child.id } },
    });
    expect(reportStillExcused?.attendance).toBe("EXCUSED");
  });

  it("enforces verified enrollment for reviews, updates provider rating atomically, and supports admin moderation", async () => {
    const subject = await createSubject("Kimia");
    const owner = await registerProviderOwner("owner-rev", "Bimbel Kimia");
    const enrolledParent = await registerParent("parent-rev-ok", "Ibu Ratna");
    const enrolledParent2 = await registerParent("parent-rev-ok2", "Bapak Tono");
    const unenrolledParent = await registerParent("parent-rev-no", "Ibu Nita");
    const child1 = await createChild(enrolledParent.token, "Gita", "SMA");
    const child2 = await createChild(enrolledParent2.token, "Hadi", "SMA");
    const admin = await createAdminUser();

    const progRes = await request(app)
      .post("/api/v1/provider/programs")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        tutorId: owner.tutorId,
        subjectId: subject.id,
        title: "Kimia SMA",
        level: "SMA",
        type: "PRIVATE",
        durationMinutes: 60,
        packageOptions: [{ label: "4 Sesi", sessionCount: 4, price: 500000 }],
      });
    expect(progRes.status).toBe(201);
    const programId = progRes.body.data.id as string;

    await prisma.enrollment.createMany({
      data: [
        {
          providerId: owner.providerId,
          programId,
          parentId: enrolledParent.id,
          childId: child1.id,
          status: "ACTIVE",
          totalSessions: 4,
          price: 500000,
        },
        {
          providerId: owner.providerId,
          programId,
          parentId: enrolledParent2.id,
          childId: child2.id,
          status: "COMPLETED",
          totalSessions: 4,
          consumedSessions: 4,
          price: 500000,
        },
      ],
    });

    // Unenrolled parent forbidden
    const forbidden = await request(app)
      .post(`/api/v1/providers/${owner.providerId}/reviews`)
      .set("Authorization", `Bearer ${unenrolledParent.token}`)
      .send({ rating: 5, comment: "Bagus sekali" });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe("VERIFIED_ENROLLMENT_REQUIRED");

    // First review (5)
    const rev1 = await request(app)
      .post(`/api/v1/providers/${owner.providerId}/reviews`)
      .set("Authorization", `Bearer ${enrolledParent.token}`)
      .send({ rating: 5, comment: "Pengajar sabar dan jelas." });
    expect([200, 201]).toContain(rev1.status);
    const rev1Id = rev1.body.data.id ?? rev1.body.data.review?.id;

    // Update single review to 4 (must upsert, not duplicate)
    const rev1Update = await request(app)
      .post(`/api/v1/providers/${owner.providerId}/reviews`)
      .set("Authorization", `Bearer ${enrolledParent.token}`)
      .send({ rating: 4, comment: "Pengajar sabar, materi rapi." });
    expect([200, 201]).toContain(rev1Update.status);

    // Second review (2)
    const rev2 = await request(app)
      .post(`/api/v1/providers/${owner.providerId}/reviews`)
      .set("Authorization", `Bearer ${enrolledParent2.token}`)
      .send({ rating: 2, comment: "Jadwal sempat terlambat." });
    expect([200, 201]).toContain(rev2.status);
    const rev2Id = rev2.body.data.id ?? rev2.body.data.review?.id;

    const providerAfter = await prisma.provider.findUniqueOrThrow({ where: { id: owner.providerId } });
    expect(providerAfter.reviewCount).toBe(2);
    expect(providerAfter.avgRating).toBe(3);

    // Admin lists reviews and hides review 2
    const adminList = await request(app)
      .get(`/api/v1/admin/reviews?providerId=${owner.providerId}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.length).toBe(2);

    const modRes = await request(app)
      .patch(`/api/v1/admin/reviews/${rev2Id}/moderate`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ isHidden: true, reason: "Ulasan mengandung data tidak relevan." });
    expect(modRes.status).toBe(200);

    // Public list excludes hidden review; provider rating recalculated
    const publicList = await request(app).get(`/api/v1/providers/${owner.providerId}/reviews`);
    expect(publicList.status).toBe(200);
    expect(publicList.body.data.length).toBe(1);
    expect(publicList.body.data[0].id).toBe(rev1Id);

    const providerAfterMod = await prisma.provider.findUniqueOrThrow({ where: { id: owner.providerId } });
    expect(providerAfterMod.reviewCount).toBe(1);
    expect(providerAfterMod.avgRating).toBe(4);
  });

  it("exposes valid OpenAPI 3.0.3 JSON covering core Terakoya API endpoints", async () => {
    const res = await request(app).get("/api/v1/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.0.3");
    expect(res.body.components?.securitySchemes?.bearerAuth?.type).toBe("http");

    const paths = Object.keys(res.body.paths ?? {});
    for (const expectedFragment of [
      "/auth/login",
      "/discovery/providers",
      "/bookings/group",
      "/bookings/private",
      "/invoices",
      "/tutor/sessions",
      "/sessions/{id}/report",
      "/children/{id}/monitoring",
      "/providers/{providerId}/reviews",
      "/admin/reviews",
      "/notifications",
    ]) {
      expect(paths.some((p) => p.includes(expectedFragment))).toBe(true);
    }
  });
});
