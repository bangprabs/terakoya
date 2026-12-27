import crypto from "crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { storageService } from "../lib/storage";
import { sandboxPaymentAdapter } from "../modules/payments/sandbox.adapter";

const app = createApp();
const runId = crypto.randomUUID().slice(0, 8);
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const createdEmails: string[] = [];
const createdSubjectIds: string[] = [];
const uploadedProofKeys: string[] = [];

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64"
);

const TINY_PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

let originalPlatformSetting: {
  platformFeePercent: number;
  invoiceExpiryHours: number;
  manualVerificationHours: number;
} | null = null;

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

async function registerProviderOwner(
  prefix: string,
  providerName: string,
  withBank = true
) {
  const email = testEmail(prefix);
  const res = await request(app).post("/api/v1/auth/register").send({
    fullName: `Pemilik ${providerName}`,
    email,
    password: "Password123!",
    phone: "081234567890",
    role: "PROVIDER_OWNER",
    providerName,
    city: "Jakarta Selatan",
    district: "Tebet",
  });
  expect(res.status).toBe(201);

  const patchBody: Record<string, unknown> = { isPublished: true };
  if (withBank) {
    patchBody.bankName = "BCA";
    patchBody.bankAccountNumber = "1234567890";
    patchBody.bankAccountHolder = providerName;
  }

  const publishRes = await request(app)
    .patch("/api/v1/provider/profile")
    .set("Authorization", `Bearer ${res.body.data.accessToken}`)
    .send(patchBody);
  expect(publishRes.status).toBe(200);

  return {
    token: res.body.data.accessToken as string,
    userId: res.body.data.user.id as string,
    providerId: res.body.data.user.providerId as string,
    ownerTutorId: res.body.data.user.tutorId as string,
  };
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

  const availRes = await request(app)
    .put(`/api/v1/tutors/${createRes.body.data.id}/availability`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({
      slots: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startMinute: 8 * 60,
        endMinute: 21 * 60,
        isActive: true,
      })),
    });
  expect(availRes.status).toBe(200);

  return createRes.body.data.id as string;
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

async function createAdminUser() {
  const email = testEmail("pay-admin");
  const passwordHash = await bcrypt.hash("AdminPass123!", 4);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      fullName: "Admin Keuangan Test",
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

async function createPrivateProgram(
  ownerToken: string,
  tutorId: string,
  subjectId: string,
  title: string,
  price = 400000,
  sessionCount = 4
) {
  const res = await request(app)
    .post("/api/v1/provider/programs")
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({
      tutorId,
      subjectId,
      title,
      level: "SD",
      type: "PRIVATE",
      durationMinutes: 60,
      trialEnabled: true,
      trialPrice: 100000,
      packageOptions: [
        { label: `Paket ${sessionCount} Sesi`, sessionCount, price },
      ],
    });
  expect(res.status).toBe(201);
  return {
    programId: res.body.data.id as string,
    packageOptionId: res.body.data.packageOptions[0].id as string,
  };
}

async function bookPrivate(
  parentToken: string,
  childId: string,
  programId: string,
  packageOptionId: string,
  startAt: Date
) {
  const res = await request(app)
    .post("/api/v1/bookings/private")
    .set("Authorization", `Bearer ${parentToken}`)
    .send({
      childId,
      programId,
      packageOptionId,
      startAt: startAt.toISOString(),
    });
  expect(res.status).toBe(201);
  return {
    enrollmentId: res.body.data.enrollment.id as string,
    invoiceId: res.body.data.invoice.id as string,
    invoiceNumber: res.body.data.invoice.invoiceNumber as string,
    amount: res.body.data.invoice.amount as number,
    slotReservationIds: (res.body.data.slotReservations as Array<{ id: string }>).map(
      (r) => r.id
    ),
  };
}

function trackProofKeyFromInvoice(key: string | null | undefined) {
  if (key && !uploadedProofKeys.includes(key)) {
    uploadedProofKeys.push(key);
  }
}

let providerA: Awaited<ReturnType<typeof registerProviderOwner>>;
let providerB: Awaited<ReturnType<typeof registerProviderOwner>>;
let parentA: Awaited<ReturnType<typeof registerParent>>;
let parentB: Awaited<ReturnType<typeof registerParent>>;
let admin: Awaited<ReturnType<typeof createAdminUser>>;
let childA1: string;
let childB1: string;
let subjectId: string;
let tutorA1: string;
let tutorB1: string;
let privProgA: { programId: string; packageOptionId: string };
let privProgB: { programId: string; packageOptionId: string };

beforeAll(async () => {
  originalPlatformSetting = await prisma.platformSetting.findUnique({
    where: { id: "default" },
    select: {
      platformFeePercent: true,
      invoiceExpiryHours: true,
      manualVerificationHours: true,
    },
  });

  await prisma.platformSetting.upsert({
    where: { id: "default" },
    update: {
      platformFeePercent: 5,
      invoiceExpiryHours: 24,
      manualVerificationHours: 48,
    },
    create: {
      id: "default",
      platformFeePercent: 5,
      invoiceExpiryHours: 24,
      manualVerificationHours: 48,
    },
  });

  providerA = await registerProviderOwner("pay-owner-a", `Bimbel Alpha ${runId}`);
  providerB = await registerProviderOwner("pay-owner-b", `Bimbel Beta ${runId}`);
  parentA = await registerParent("pay-parent-a");
  parentB = await registerParent("pay-parent-b");
  admin = await createAdminUser();

  childA1 = await createChild(parentA.token, "Arka Wijaya", "SD");
  childB1 = await createChild(parentB.token, "Nadia Sari", "SMP");

  const subject = await prisma.subject.create({
    data: {
      name: `Pay Math ${runId}`,
      slug: `pay-math-${runId}`,
      isActive: true,
    },
  });
  subjectId = subject.id;
  createdSubjectIds.push(subject.id);

  tutorA1 = await createTutor(providerA.token, "pay-tutor-a1", "Kak Arif");
  tutorB1 = await createTutor(providerB.token, "pay-tutor-b1", "Kak Bella");

  privProgA = await createPrivateProgram(
    providerA.token,
    tutorA1,
    subjectId,
    "Privat Matematika SD",
    400000,
    2
  );
  privProgB = await createPrivateProgram(
    providerB.token,
    tutorB1,
    subjectId,
    "Privat Matematika SMP",
    200000,
    2
  );
});

afterAll(async () => {
  for (const key of uploadedProofKeys) {
    await storageService.deleteFile(key).catch(() => undefined);
  }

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
      select: { id: true, transferProofKey: true },
    });
    const invoiceIds = invoices.map((i) => i.id);
    for (const inv of invoices) {
      if (inv.transferProofKey) {
        await storageService.deleteFile(inv.transferProofKey).catch(() => undefined);
      }
    }

    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.sessionAttendanceReport.deleteMany({
      where: {
        OR: [
          { enrollmentId: { in: enrollmentIds } },
          { childId: { in: childIds } },
        ],
      },
    });
    await prisma.paymentWebhookEvent.deleteMany({
      where: { invoiceId: { in: invoiceIds } },
    });
    await prisma.receipt.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
    await prisma.ledgerEntry.deleteMany({
      where: {
        OR: [
          { providerId: { in: providerIds } },
          { invoiceId: { in: invoiceIds } },
        ],
      },
    });
    await prisma.payoutRequest.deleteMany({
      where: { providerId: { in: providerIds } },
    });
    await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
    await prisma.classSession.deleteMany({
      where: {
        OR: [
          { enrollmentId: { in: enrollmentIds } },
          { program: { providerId: { in: providerIds } } },
        ],
      },
    });
    await prisma.slotReservation.deleteMany({
      where: { enrollmentId: { in: enrollmentIds } },
    });
    await prisma.enrollment.deleteMany({ where: { id: { in: enrollmentIds } } });
    await prisma.programPackageOption.deleteMany({
      where: { program: { providerId: { in: providerIds } } },
    });
    await prisma.programScheduleRule.deleteMany({
      where: { program: { providerId: { in: providerIds } } },
    });
    await prisma.program.deleteMany({
      where: { providerId: { in: providerIds } },
    });
    await prisma.tutorBlackoutDate.deleteMany({
      where: { tutor: { providerId: { in: providerIds } } },
    });
    await prisma.tutorAvailability.deleteMany({
      where: { tutor: { providerId: { in: providerIds } } },
    });
    await prisma.tutor.deleteMany({
      where: { providerId: { in: providerIds } },
    });
    await prisma.verificationDocument.deleteMany({
      where: { providerId: { in: providerIds } },
    });
    await prisma.review.deleteMany({
      where: { providerId: { in: providerIds } },
    });
    await prisma.provider.deleteMany({ where: { id: { in: providerIds } } });
    await prisma.child.deleteMany({ where: { id: { in: childIds } } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  if (createdSubjectIds.length > 0) {
    await prisma.subject.deleteMany({
      where: { id: { in: createdSubjectIds } },
    });
  }

  if (originalPlatformSetting) {
    await prisma.platformSetting.update({
      where: { id: "default" },
      data: originalPlatformSetting,
    });
  }
});

describe("Hybrid payment engine, sandbox webhooks, ledger, payouts, and refunds", () => {
  it("handles VA_BCA & QRIS online payments, sandbox PAID simulation, session materialization, receipt, and 95/5 ledger split", async () => {
    const startAt = jakartaDateTimeToUtc(nextWeekdayDateKey(1, 10), 10 * 60);
    const booking = await bookPrivate(
      parentA.token,
      childA1,
      privProgA.programId,
      privProgA.packageOptionId,
      startAt
    );

    // Unrelated parent cannot view invoice
    const forbiddenDetail = await request(app)
      .get(`/api/v1/invoices/${booking.invoiceId}`)
      .set("Authorization", `Bearer ${parentB.token}`);
    expect(forbiddenDetail.status).toBe(403);

    // During UNPAID checkout, provider bank details are selectable
    const unpaidDetail = await request(app)
      .get(`/api/v1/invoices/${booking.invoiceId}`)
      .set("Authorization", `Bearer ${parentA.token}`);
    expect(unpaidDetail.status).toBe(200);
    expect(unpaidDetail.body.data.providerBankDetails).toMatchObject({
      bankName: "BCA",
      bankAccountNumber: "1234567890",
    });

    // Initiate VA_BCA charge
    const vaPayRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({ paymentMethod: "VA_BCA" });
    expect(vaPayRes.status).toBe(200);
    expect(vaPayRes.body.data.status).toBe("UNPAID");
    expect(vaPayRes.body.data.paymentMethod).toBe("VA_BCA");
    expect(vaPayRes.body.data.externalReference).toBeTruthy();
    expect(vaPayRes.body.data.paymentInstructions.virtualAccountNumber).toMatch(
      /^8808/
    );

    // Simulate FAILED keeps invoice UNPAID so parent can switch to QRIS
    const failSim = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/sandbox-simulate`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({ outcome: "FAILED" });
    expect(failSim.status).toBe(200);
    expect(failSim.body.data.invoice.status).toBe("UNPAID");

    // Switch to QRIS
    const qrisPayRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({ paymentMethod: "QRIS" });
    expect(qrisPayRes.status).toBe(200);
    expect(qrisPayRes.body.data.paymentMethod).toBe("QRIS");
    expect(qrisPayRes.body.data.paymentInstructions.qrisPayload).toBeTruthy();
    expect(qrisPayRes.body.data.paymentInstructions.qrSvgDataUrl).toMatch(
      /^data:image\/svg\+xml/
    );
    expect(qrisPayRes.body.data.paymentInstructions.qrSvg).toContain("<svg");

    // Simulate PAID via sandbox webhook
    const paidSim = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/sandbox-simulate`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({ outcome: "PAID" });
    expect(paidSim.status).toBe(200);
    expect(paidSim.body.data.invoice.status).toBe("PAID");
    expect(paidSim.body.data.invoice.platformFeePercent).toBe(5);
    expect(paidSim.body.data.invoice.platformFeeAmount).toBe(20000);
    expect(paidSim.body.data.invoice.netProviderAmount).toBe(380000);
    expect(paidSim.body.data.invoice.receipt.receiptNumber).toMatch(
      /^TRK-RCP-\d{8}-\d{4}$/
    );

    // Non-MANUAL_TRANSFER PAID invoice must NOT expose provider bank details
    const paidDetail = await request(app)
      .get(`/api/v1/invoices/${booking.invoiceId}`)
      .set("Authorization", `Bearer ${parentA.token}`);
    expect(paidDetail.status).toBe(200);
    expect(paidDetail.body.data.providerBankDetails).toBeUndefined();
    expect(paidDetail.body.data.receipt.receiptNumber).toMatch(
      /^TRK-RCP-\d{8}-\d{4}$/
    );

    // Verify enrollment ACTIVE and private ClassSessions materialized
    const enrollment = await prisma.enrollment.findUnique({
      where: { id: booking.enrollmentId },
    });
    expect(enrollment?.status).toBe("ACTIVE");
    const sessions = await prisma.classSession.findMany({
      where: { enrollmentId: booking.enrollmentId },
      orderBy: { startAt: "asc" },
    });
    expect(sessions).toHaveLength(2);
    expect(sessions.every((s) => s.status === "SCHEDULED" && s.slotReservationId)).toBe(
      true
    );

    const convertedRes = await prisma.slotReservation.findMany({
      where: { enrollmentId: booking.enrollmentId },
    });
    expect(convertedRes.every((r) => r.status === "CONVERTED")).toBe(true);

    // Verify 95% NET_PROVIDER_CREDIT and 5% PLATFORM_FEE ledger entries
    const ledger = await prisma.ledgerEntry.findMany({
      where: { invoiceId: booking.invoiceId },
      orderBy: { type: "asc" },
    });
    expect(ledger).toHaveLength(2);
    expect(ledger.find((e) => e.type === "NET_PROVIDER_CREDIT")?.amount).toBe(
      380000
    );
    expect(ledger.find((e) => e.type === "PLATFORM_FEE")?.amount).toBe(20000);

    // Sandbox simulate disabled when PAYMENT_GATEWAY !== sandbox
    const prevGateway = env.PAYMENT_GATEWAY;
    (env as { PAYMENT_GATEWAY: string }).PAYMENT_GATEWAY = "midtrans";
    try {
      const disabledRes = await request(app)
        .post(`/api/v1/invoices/${booking.invoiceId}/sandbox-simulate`)
        .set("Authorization", `Bearer ${parentA.token}`)
        .send({ outcome: "PAID" });
      expect(disabledRes.status).toBe(403);
    } finally {
      (env as { PAYMENT_GATEWAY: string }).PAYMENT_GATEWAY = prevGateway;
    }
  });

  it("enforces webhook HMAC-SHA256 signature verification and event idempotency", async () => {
    const startAt = jakartaDateTimeToUtc(nextWeekdayDateKey(2, 12), 14 * 60);
    const booking = await bookPrivate(
      parentA.token,
      childA1,
      privProgA.programId,
      privProgA.packageOptionId,
      startAt
    );

    const payRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({ paymentMethod: "EWALLET_GOPAY" });
    expect(payRes.status).toBe(200);
    const extRef = payRes.body.data.externalReference as string;

    const eventId = `evt-idem-${runId}-${Date.now()}`;
    const rawBody = JSON.stringify({
      eventId,
      eventType: "PAID",
      externalReference: extRef,
      amount: booking.amount,
    });

    // Missing signature -> 401
    const noSigRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .send(rawBody);
    expect(noSigRes.status).toBe(401);
    expect(noSigRes.body.error.code).toBe("INVALID_SIGNATURE");

    // Invalid signature -> 401
    const badSigRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .set("X-Terakoya-Signature", "0".repeat(64))
      .send(rawBody);
    expect(badSigRes.status).toBe(401);
    expect(badSigRes.body.error.code).toBe("INVALID_SIGNATURE");

    // Zero DB mutation after invalid webhooks
    const unchangedInv = await prisma.invoice.findUnique({
      where: { id: booking.invoiceId },
    });
    expect(unchangedInv?.status).toBe("UNPAID");
    expect(
      await prisma.receipt.count({ where: { invoiceId: booking.invoiceId } })
    ).toBe(0);

    // First valid signed PAID webhook
    const signature = sandboxPaymentAdapter.signWebhookPayload!(rawBody);
    const firstSummary = await request(app)
      .get("/api/v1/provider/finance/summary")
      .set("Authorization", `Bearer ${providerA.token}`);
    const balanceBefore = firstSummary.body.data.availableBalance as number;

    const firstRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .set("X-Terakoya-Signature", signature)
      .send(rawBody);
    expect(firstRes.status).toBe(200);
    expect(firstRes.body.data.duplicate).toBe(false);

    // Replay EXACT same signed PAID webhook event
    const secondRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .set("X-Terakoya-Signature", signature)
      .send(rawBody);
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.data.duplicate).toBe(true);

    // Only 1 receipt and availableBalance credited once
    expect(
      await prisma.receipt.count({ where: { invoiceId: booking.invoiceId } })
    ).toBe(1);
    const afterSummary = await request(app)
      .get("/api/v1/provider/finance/summary")
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(afterSummary.body.data.availableBalance).toBe(balanceBefore + 380000);
  });

  it("handles MANUAL_TRANSFER upload validation, proof access control, cancel lock, reject (+24h), and approve (0% fee)", async () => {
    const startAt = jakartaDateTimeToUtc(nextWeekdayDateKey(3, 14), 10 * 60);
    const booking = await bookPrivate(
      parentA.token,
      childA1,
      privProgA.programId,
      privProgA.packageOptionId,
      startAt
    );

    // Review Focus #5: .html upload must fail with 400 INVALID_FILE
    const htmlRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .field("paymentMethod", "MANUAL_TRANSFER")
      .attach("file", Buffer.from("<script>alert(1)</script>"), {
        filename: "proof.html",
        contentType: "text/html",
      });
    expect(htmlRes.status).toBe(400);
    expect(htmlRes.body.error.code).toBe("INVALID_FILE");

    // Spoofed PNG magic bytes must also fail
    const spoofRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .field("paymentMethod", "MANUAL_TRANSFER")
      .attach("file", Buffer.from("<html>not really png</html>"), {
        filename: "proof.png",
        contentType: "image/png",
      });
    expect(spoofRes.status).toBe(400);
    expect(spoofRes.body.error.code).toBe("INVALID_FILE");

    // Valid PNG upload
    const beforeUpload = Date.now();
    const uploadRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .field("paymentMethod", "MANUAL_TRANSFER")
      .attach("file", TINY_PNG, {
        filename: "bukti-transfer.png",
        contentType: "image/png",
      });
    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.data.status).toBe("AWAITING_VERIFICATION");
    expect(uploadRes.body.data.paymentMethod).toBe("MANUAL_TRANSFER");
    expect(uploadRes.body.data.providerBankDetails).toMatchObject({
      bankName: "BCA",
      bankAccountNumber: "1234567890",
    });

    const invAfterUpload = await prisma.invoice.findUnique({
      where: { id: booking.invoiceId },
    });
    trackProofKeyFromInvoice(invAfterUpload?.transferProofKey);
    const hoursUntilExpiry =
      (invAfterUpload!.expiresAt.getTime() - beforeUpload) / HOUR_MS;
    expect(hoursUntilExpiry).toBeGreaterThan(47.5);
    expect(hoursUntilExpiry).toBeLessThan(48.5);

    // Verify SlotReservation & Enrollment expiresAt synced
    const enrollment = await prisma.enrollment.findUnique({
      where: { id: booking.enrollmentId },
    });
    expect(enrollment?.expiresAt?.getTime()).toBe(
      invAfterUpload?.expiresAt.getTime()
    );
    const heldRes = await prisma.slotReservation.findMany({
      where: { enrollmentId: booking.enrollmentId },
    });
    expect(
      heldRes.every(
        (r) => r.expiresAt?.getTime() === invAfterUpload?.expiresAt.getTime()
      )
    ).toBe(true);

    // Authenticated /transfer-proof download permissions
    for (const token of [parentA.token, providerA.token, admin.token]) {
      const dl = await request(app)
        .get(`/api/v1/invoices/${booking.invoiceId}/transfer-proof`)
        .set("Authorization", `Bearer ${token}`);
      expect(dl.status).toBe(200);
      expect(dl.headers["content-type"]).toContain("image/png");
      expect(dl.headers["x-content-type-options"]).toBe("nosniff");
    }

    // Unrelated parent & provider blocked with 403
    const dlForbiddenParent = await request(app)
      .get(`/api/v1/invoices/${booking.invoiceId}/transfer-proof`)
      .set("Authorization", `Bearer ${parentB.token}`);
    expect(dlForbiddenParent.status).toBe(403);

    const dlForbiddenProvider = await request(app)
      .get(`/api/v1/invoices/${booking.invoiceId}/transfer-proof`)
      .set("Authorization", `Bearer ${providerB.token}`);
    expect(dlForbiddenProvider.status).toBe(403);

    // Static public path must NOT serve transfer-proofs
    const staticCheck = await request(app).get(
      `/uploads/${invAfterUpload!.transferProofKey}`
    );
    expect(staticCheck.status).toBe(404);

    // Parent cannot self-cancel while MANUAL_TRANSFER is AWAITING_VERIFICATION
    const cancelBlocked = await request(app)
      .post(`/api/v1/enrollments/${booking.enrollmentId}/cancel`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .send({ reason: "Ingin batal" });
    expect(cancelBlocked.status).toBe(409);
    expect(cancelBlocked.body.error.code).toBe("INVOICE_AWAITING_VERIFICATION");

    // Provider REJECT requires reason
    const rejectNoReason = await request(app)
      .post(`/api/v1/provider/invoices/${booking.invoiceId}/verify-manual`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ decision: "REJECT" });
    expect(rejectNoReason.status).toBe(400);

    // Provider REJECT returns invoice to UNPAID with fresh +24h expiresAt
    const beforeReject = Date.now();
    const rejectRes = await request(app)
      .post(`/api/v1/provider/invoices/${booking.invoiceId}/verify-manual`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ decision: "REJECT", reason: "Bukti buram, mohon unggah ulang" });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe("UNPAID");
    expect(rejectRes.body.data.rejectionReason).toBe(
      "Bukti buram, mohon unggah ulang"
    );
    const rejExpiryHours =
      (new Date(rejectRes.body.data.expiresAt).getTime() - beforeReject) / HOUR_MS;
    expect(rejExpiryHours).toBeGreaterThan(23.5);
    expect(rejExpiryHours).toBeLessThan(24.5);

    // Parent re-uploads PDF proof
    const reuploadRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentA.token}`)
      .field("paymentMethod", "MANUAL_TRANSFER")
      .attach("file", TINY_PDF, {
        filename: "bukti-transfer-baru.pdf",
        contentType: "application/pdf",
      });
    expect(reuploadRes.status).toBe(200);
    expect(reuploadRes.body.data.status).toBe("AWAITING_VERIFICATION");
    expect(reuploadRes.body.data.rejectionReason).toBeNull();

    const invAfterReupload = await prisma.invoice.findUnique({
      where: { id: booking.invoiceId },
    });
    trackProofKeyFromInvoice(invAfterReupload?.transferProofKey);

    // Provider APPROVE settles invoice with 0% platform fee
    const approveRes = await request(app)
      .post(`/api/v1/provider/invoices/${booking.invoiceId}/verify-manual`)
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ decision: "APPROVE" });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("PAID");
    expect(approveRes.body.data.platformFeePercent).toBe(0);
    expect(approveRes.body.data.platformFeeAmount).toBe(0);
    expect(approveRes.body.data.netProviderAmount).toBe(booking.amount);
    expect(approveRes.body.data.receipt.receiptNumber).toMatch(
      /^TRK-RCP-\d{8}-\d{4}$/
    );

    // Offline payment creates NO online ledger entries
    expect(
      await prisma.ledgerEntry.count({ where: { invoiceId: booking.invoiceId } })
    ).toBe(0);

    // Verify offline revenue shows up in finance summary
    const summaryRes = await request(app)
      .get("/api/v1/provider/finance/summary")
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.totalOfflineRevenue).toBeGreaterThanOrEqual(
      booking.amount
    );
  });

  it("handles CASH_ON_SITE expiry rule (min first session start, 7d) and confirm-cash with 0% fee", async () => {
    // Session 3 days from now (< 7 days)
    const startSoon = new Date(Date.now() + 3 * DAY_MS);
    const soonKey = toJakartaDateKey(startSoon);
    const soonStartUtc = jakartaDateTimeToUtc(soonKey, 15 * 60);

    const bookingSoon = await bookPrivate(
      parentB.token,
      childB1,
      privProgB.programId,
      privProgB.packageOptionId,
      soonStartUtc
    );

    const cashSoon = await request(app)
      .post(`/api/v1/invoices/${bookingSoon.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({ paymentMethod: "CASH_ON_SITE" });
    expect(cashSoon.status).toBe(200);
    expect(cashSoon.body.data.status).toBe("AWAITING_VERIFICATION");
    expect(new Date(cashSoon.body.data.expiresAt).getTime()).toBe(
      soonStartUtc.getTime()
    );

    // Confirm cash
    const confirmRes = await request(app)
      .post(`/api/v1/provider/invoices/${bookingSoon.invoiceId}/confirm-cash`)
      .set("Authorization", `Bearer ${providerB.token}`);
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe("PAID");
    expect(confirmRes.body.data.platformFeePercent).toBe(0);
    expect(confirmRes.body.data.platformFeeAmount).toBe(0);
    expect(confirmRes.body.data.receipt.receiptNumber).toMatch(
      /^TRK-RCP-\d{8}-\d{4}$/
    );

    // Session 14 days from now (> 7 days) caps expiry at ~7 days
    const farStartUtc = jakartaDateTimeToUtc(
      nextWeekdayDateKey(4, 14),
      15 * 60
    );
    const bookingFar = await bookPrivate(
      parentB.token,
      childB1,
      privProgB.programId,
      privProgB.packageOptionId,
      farStartUtc
    );
    const beforeCashFar = Date.now();
    const cashFar = await request(app)
      .post(`/api/v1/invoices/${bookingFar.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({ paymentMethod: "CASH_ON_SITE" });
    expect(cashFar.status).toBe(200);
    const farExpiryDays =
      (new Date(cashFar.body.data.expiresAt).getTime() - beforeCashFar) / DAY_MS;
    expect(farExpiryDays).toBeGreaterThan(6.9);
    expect(farExpiryDays).toBeLessThan(7.1);

    // Parent CAN still cancel CASH_ON_SITE AWAITING_VERIFICATION (only MANUAL_TRANSFER is blocked)
    const cancelCash = await request(app)
      .post(`/api/v1/enrollments/${bookingFar.enrollmentId}/cancel`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({ reason: "Pindah jadwal" });
    expect(cancelCash.status).toBe(200);
    expect(cancelCash.body.data.status).toBe("CANCELLED");
  });

  it("gates payouts behind VERIFIED status, manages pending/rejected/completed payouts, and supports refunds with negative clawback", async () => {
    // Provider A is currently UNVERIFIED and already has 2 online PAID invoices (2 x 380000 = 760000)
    const unverifiedSummary = await request(app)
      .get("/api/v1/provider/finance/summary")
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(unverifiedSummary.status).toBe(200);
    expect(unverifiedSummary.body.data.verificationStatus).toBe("UNVERIFIED");
    expect(unverifiedSummary.body.data.canRequestPayout).toBe(false);
    expect(unverifiedSummary.body.data.availableBalance).toBe(760000);

    // UNVERIFIED provider cannot request payout -> 403 PROVIDER_NOT_VERIFIED
    const blockedPayout = await request(app)
      .post("/api/v1/provider/finance/payouts")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ amount: 380000 });
    expect(blockedPayout.status).toBe(403);
    expect(blockedPayout.body.error.code).toBe("PROVIDER_NOT_VERIFIED");

    // Admin verifies provider A
    const verifyRes = await request(app)
      .post(`/api/v1/admin/verifications/${providerA.providerId}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "APPROVE" });
    expect(verifyRes.status).toBe(200);

    // Request payout exceeding balance -> 400 INSUFFICIENT_BALANCE
    const overPayout = await request(app)
      .post("/api/v1/provider/finance/payouts")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ amount: 900000 });
    expect(overPayout.status).toBe(400);
    expect(overPayout.body.error.code).toBe("INSUFFICIENT_BALANCE");

    // First payout request (PENDING) reduces availableBalance & increases pendingPayout
    const payout1 = await request(app)
      .post("/api/v1/provider/finance/payouts")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ amount: 300000 });
    expect(payout1.status).toBe(201);
    const payout1Id = payout1.body.data.id as string;

    const midSummary = await request(app)
      .get("/api/v1/provider/finance/summary")
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(midSummary.body.data.pendingPayout).toBe(300000);
    expect(midSummary.body.data.availableBalance).toBe(460000);

    // Admin lists payouts and REJECTS payout1 -> restores availableBalance
    const listAdminPayouts = await request(app)
      .get("/api/v1/admin/payouts?status=PENDING")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(listAdminPayouts.status).toBe(200);
    expect(
      listAdminPayouts.body.data.some((p: { id: string }) => p.id === payout1Id)
    ).toBe(true);

    const rejectNoReason = await request(app)
      .post(`/api/v1/admin/payouts/${payout1Id}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "REJECTED" });
    expect(rejectNoReason.status).toBe(400);

    const rejectPayout = await request(app)
      .post(`/api/v1/admin/payouts/${payout1Id}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "REJECTED", reason: "Nama rekening tidak sesuai" });
    expect(rejectPayout.status).toBe(200);
    expect(rejectPayout.body.data.status).toBe("REJECTED");

    const restoredSummary = await request(app)
      .get("/api/v1/provider/finance/summary")
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(restoredSummary.body.data.pendingPayout).toBe(0);
    expect(restoredSummary.body.data.availableBalance).toBe(760000);

    // Withdraw ALL 760000 and Admin COMPLETES with transferReference
    const payout2 = await request(app)
      .post("/api/v1/provider/finance/payouts")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ amount: 760000 });
    expect(payout2.status).toBe(201);
    const payout2Id = payout2.body.data.id as string;

    const completeNoRef = await request(app)
      .post(`/api/v1/admin/payouts/${payout2Id}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "COMPLETED" });
    expect(completeNoRef.status).toBe(400);

    const completePayout = await request(app)
      .post(`/api/v1/admin/payouts/${payout2Id}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "COMPLETED", transferReference: "TRF-BCA-20261227-01" });
    expect(completePayout.status).toBe(200);
    expect(completePayout.body.data.status).toBe("COMPLETED");
    expect(completePayout.body.data.transferReference).toBe(
      "TRF-BCA-20261227-01"
    );

    const afterPayoutSummary = await request(app)
      .get("/api/v1/provider/finance/summary")
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(afterPayoutSummary.body.data.availableBalance).toBe(0);
    expect(afterPayoutSummary.body.data.totalWithdrawn).toBe(760000);

    // Create fresh online PAID invoice to test refund & clawback
    const onlineInvoices = await prisma.invoice.findMany({
      where: {
        providerId: providerA.providerId,
        status: "PAID",
        paymentMethod: { in: ["QRIS", "EWALLET_GOPAY"] },
      },
      include: { enrollment: true },
      orderBy: { createdAt: "asc" },
    });
    expect(onlineInvoices.length).toBeGreaterThanOrEqual(2);
    const refundTarget = onlineInvoices[0];
    const ineligibleTarget = onlineInvoices[1];

    // Consumed session > 0 must block refund with 409 REFUND_NOT_ELIGIBLE
    await prisma.enrollment.update({
      where: { id: ineligibleTarget.enrollmentId },
      data: { consumedSessions: 1 },
    });
    const blockedRefund = await request(app)
      .post(`/api/v1/admin/invoices/${ineligibleTarget.id}/refund`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Uji gagal refund" });
    expect(blockedRefund.status).toBe(409);
    expect(blockedRefund.body.error.code).toBe("REFUND_NOT_ELIGIBLE");

    // Full online refund when consumedSessions === 0 invokes adapter.refund and creates negative balance clawback
    const refundSpy = vi.spyOn(sandboxPaymentAdapter, "refund");
    const refundRes = await request(app)
      .post(`/api/v1/admin/invoices/${refundTarget.id}/refund`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Orang tua pindah kota" });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.data.status).toBe("REFUNDED");
    expect(refundRes.body.data.refundReference).toBeTruthy();
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(refundSpy).toHaveBeenCalledWith(
      refundTarget.externalReference,
      refundTarget.amount,
      "Orang tua pindah kota"
    );
    refundSpy.mockRestore();

    // Enrollment cancelled and future private sessions cancelled
    const cancelledEnrollment = await prisma.enrollment.findUnique({
      where: { id: refundTarget.enrollmentId },
    });
    expect(cancelledEnrollment?.status).toBe("CANCELLED");
    const refundedSessions = await prisma.classSession.findMany({
      where: { enrollmentId: refundTarget.enrollmentId },
    });
    expect(refundedSessions.every((s) => s.status === "CANCELLED")).toBe(true);

    // Ledger reversed 95% provider credit and 5% fee
    const refundLedger = await prisma.ledgerEntry.findMany({
      where: {
        invoiceId: refundTarget.id,
        type: { in: ["REFUND_DEBIT_PROVIDER", "REFUND_REVERSAL_FEE"] },
      },
    });
    expect(refundLedger).toHaveLength(2);
    expect(
      refundLedger.find((e) => e.type === "REFUND_DEBIT_PROVIDER")?.amount
    ).toBe(-380000);
    expect(
      refundLedger.find((e) => e.type === "REFUND_REVERSAL_FEE")?.amount
    ).toBe(-20000);

    // Balance is now -380000 (clawback) -> blocks further payout requests
    const clawbackSummary = await request(app)
      .get("/api/v1/provider/finance/summary")
      .set("Authorization", `Bearer ${providerA.token}`);
    expect(clawbackSummary.body.data.availableBalance).toBe(-380000);

    const clawbackBlockedPayout = await request(app)
      .post("/api/v1/provider/finance/payouts")
      .set("Authorization", `Bearer ${providerA.token}`)
      .send({ amount: 50000 });
    expect(clawbackBlockedPayout.status).toBe(400);
    expect(clawbackBlockedPayout.body.error.code).toBe("INSUFFICIENT_BALANCE");

    // Offline invoice refund records REFUNDED bookkeeping status with NO online ledger debit
    const offlineInv = await prisma.invoice.findFirst({
      where: {
        providerId: providerB.providerId,
        paymentMethod: "CASH_ON_SITE",
        status: "PAID",
      },
    });
    expect(offlineInv).toBeTruthy();
    const offlineRefundSpy = vi.spyOn(sandboxPaymentAdapter, "refund");
    const offlineRefund = await request(app)
      .post(`/api/v1/admin/invoices/${offlineInv!.id}/refund`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Batal sebelum kelas mulai" });
    expect(offlineRefund.status).toBe(200);
    expect(offlineRefund.body.data.status).toBe("REFUNDED");
    expect(offlineRefundSpy).not.toHaveBeenCalled();
    offlineRefundSpy.mockRestore();
    expect(
      await prisma.ledgerEntry.count({ where: { invoiceId: offlineInv!.id } })
    ).toBe(0);
  });

  it("handles EXPIRED sandbox simulation releasing slot reservations and supports role-scoped invoice listing", async () => {
    const startAt = jakartaDateTimeToUtc(nextWeekdayDateKey(5, 16), 11 * 60);
    const booking = await bookPrivate(
      parentB.token,
      childB1,
      privProgB.programId,
      privProgB.packageOptionId,
      startAt
    );

    const payRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({ paymentMethod: "VA_MANDIRI" });
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.paymentInstructions.virtualAccountNumber).toMatch(
      /^8808/
    );

    const expireSim = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/sandbox-simulate`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({ outcome: "EXPIRED" });
    expect(expireSim.status).toBe(200);
    expect(expireSim.body.data.invoice.status).toBe("EXPIRED");

    const enroll = await prisma.enrollment.findUnique({
      where: { id: booking.enrollmentId },
    });
    expect(enroll?.status).toBe("EXPIRED");
    expect(
      await prisma.slotReservation.count({
        where: { enrollmentId: booking.enrollmentId },
      })
    ).toBe(0);

    // Role-scoped GET /api/v1/invoices
    const parentList = await request(app)
      .get("/api/v1/invoices?status=EXPIRED")
      .set("Authorization", `Bearer ${parentB.token}`);
    expect(parentList.status).toBe(200);
    expect(
      parentList.body.data.some(
        (i: { id: string }) => i.id === booking.invoiceId
      )
    ).toBe(true);

    const otherParentList = await request(app)
      .get("/api/v1/invoices?status=EXPIRED")
      .set("Authorization", `Bearer ${parentA.token}`);
    expect(otherParentList.status).toBe(200);
    expect(
      otherParentList.body.data.some(
        (i: { id: string }) => i.id === booking.invoiceId
      )
    ).toBe(false);
  });

  it("rejects missing rawBody, invalid/missing/non-integer webhook amounts, and mismatched gatewayProvider without settling", async () => {
    const startAt = jakartaDateTimeToUtc(nextWeekdayDateKey(6, 18), 10 * 60);
    const booking = await bookPrivate(
      parentB.token,
      childB1,
      privProgB.programId,
      privProgB.packageOptionId,
      startAt
    );

    const payRes = await request(app)
      .post(`/api/v1/invoices/${booking.invoiceId}/pay`)
      .set("Authorization", `Bearer ${parentB.token}`)
      .send({ paymentMethod: "VA_BNI" });
    expect(payRes.status).toBe(200);
    const extRef = payRes.body.data.externalReference as string;

    // Non-JSON / missing rawBody (form-urlencoded or text/plain) -> 400 INVALID_WEBHOOK_BODY
    const formRawBody = JSON.stringify({
      eventId: `evt-form-${runId}`,
      eventType: "PAID",
      externalReference: extRef,
      amount: booking.amount,
    });
    const formSig = sandboxPaymentAdapter.signWebhookPayload!(formRawBody);
    const missingRawRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .set("X-Terakoya-Signature", formSig)
      .send({ eventId: `evt-form-${runId}`, eventType: "PAID" });
    expect(missingRawRes.status).toBe(400);
    expect(missingRawRes.body.error.code).toBe("INVALID_WEBHOOK_BODY");

    // Empty body -> 400 INVALID_WEBHOOK_BODY
    const emptyBodyRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .set("X-Terakoya-Signature", formSig)
      .send("");
    expect(emptyBodyRes.status).toBe(400);
    expect(emptyBodyRes.body.error.code).toBe("INVALID_WEBHOOK_BODY");

    // Missing amount -> 400 AMOUNT_MISMATCH
    const noAmtBody = JSON.stringify({
      eventId: `evt-noamt-${runId}-${Date.now()}`,
      eventType: "PAID",
      externalReference: extRef,
    });
    const noAmtRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .set(
        "X-Terakoya-Signature",
        sandboxPaymentAdapter.signWebhookPayload!(noAmtBody)
      )
      .send(noAmtBody);
    expect(noAmtRes.status).toBe(400);
    expect(noAmtRes.body.error.code).toBe("AMOUNT_MISMATCH");

    // Non-integer amount -> 400 AMOUNT_MISMATCH
    const floatAmtBody = JSON.stringify({
      eventId: `evt-float-${runId}-${Date.now()}`,
      eventType: "PAID",
      externalReference: extRef,
      amount: booking.amount + 0.5,
    });
    const floatAmtRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .set(
        "X-Terakoya-Signature",
        sandboxPaymentAdapter.signWebhookPayload!(floatAmtBody)
      )
      .send(floatAmtBody);
    expect(floatAmtRes.status).toBe(400);
    expect(floatAmtRes.body.error.code).toBe("AMOUNT_MISMATCH");

    // Mismatched integer amount -> 400 AMOUNT_MISMATCH
    const wrongAmtBody = JSON.stringify({
      eventId: `evt-wrongamt-${runId}-${Date.now()}`,
      eventType: "PAID",
      externalReference: extRef,
      amount: booking.amount - 1000,
    });
    const wrongAmtRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .set(
        "X-Terakoya-Signature",
        sandboxPaymentAdapter.signWebhookPayload!(wrongAmtBody)
      )
      .send(wrongAmtBody);
    expect(wrongAmtRes.status).toBe(400);
    expect(wrongAmtRes.body.error.code).toBe("AMOUNT_MISMATCH");

    // Mismatched gatewayProvider -> 400 GATEWAY_MISMATCH
    await prisma.invoice.update({
      where: { id: booking.invoiceId },
      data: { gatewayProvider: "midtrans" },
    });
    const gwBody = JSON.stringify({
      eventId: `evt-gw-${runId}-${Date.now()}`,
      eventType: "PAID",
      externalReference: extRef,
      amount: booking.amount,
    });
    const gwRes = await request(app)
      .post("/api/v1/webhooks/payments/sandbox")
      .set("Content-Type", "application/json")
      .set(
        "X-Terakoya-Signature",
        sandboxPaymentAdapter.signWebhookPayload!(gwBody)
      )
      .send(gwBody);
    expect(gwRes.status).toBe(400);
    expect(gwRes.body.error.code).toBe("GATEWAY_MISMATCH");

    // Restore and verify invoice remained UNPAID with zero receipts
    const stillUnpaid = await prisma.invoice.findUnique({
      where: { id: booking.invoiceId },
    });
    expect(stillUnpaid?.status).toBe("UNPAID");
    expect(
      await prisma.receipt.count({ where: { invoiceId: booking.invoiceId } })
    ).toBe(0);
  });

  it("blocks Admin COMPLETED payout decision (409 INSUFFICIENT_BALANCE_FOR_PAYOUT) after an intervening refund reduces balance", async () => {
    // Verify provider B so it can request payouts
    const verifyB = await request(app)
      .post(`/api/v1/admin/verifications/${providerB.providerId}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "APPROVE" });
    expect(verifyB.status).toBe(200);

    // Book & pay two online invoices for provider B (2 x 200000, net 2 x 190000 = 380000)
    const start1 = jakartaDateTimeToUtc(nextWeekdayDateKey(1, 22), 13 * 60);
    const start2 = jakartaDateTimeToUtc(nextWeekdayDateKey(2, 24), 13 * 60);
    const b1 = await bookPrivate(
      parentB.token,
      childB1,
      privProgB.programId,
      privProgB.packageOptionId,
      start1
    );
    const b2 = await bookPrivate(
      parentB.token,
      childB1,
      privProgB.programId,
      privProgB.packageOptionId,
      start2
    );

    for (const b of [b1, b2]) {
      const p = await request(app)
        .post(`/api/v1/invoices/${b.invoiceId}/pay`)
        .set("Authorization", `Bearer ${parentB.token}`)
        .send({ paymentMethod: "VA_BRI" });
      expect(p.status).toBe(200);
      const s = await request(app)
        .post(`/api/v1/invoices/${b.invoiceId}/sandbox-simulate`)
        .set("Authorization", `Bearer ${parentB.token}`)
        .send({ outcome: "PAID" });
      expect(s.status).toBe(200);
    }

    // Provider B requests payout of 300000 (<= 380000)
    const payoutRes = await request(app)
      .post("/api/v1/provider/finance/payouts")
      .set("Authorization", `Bearer ${providerB.token}`)
      .send({ amount: 300000 });
    expect(payoutRes.status).toBe(201);
    const payoutId = payoutRes.body.data.id as string;

    // Intervening refund of b1 (-190000) reduces net spendable balance to 190000 (< 300000)
    const refundB1 = await request(app)
      .post(`/api/v1/admin/invoices/${b1.invoiceId}/refund`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Refund sebelum payout diproses" });
    expect(refundB1.status).toBe(200);

    // Admin cannot approve the 300000 payout now -> 409 INSUFFICIENT_BALANCE_FOR_PAYOUT
    const approveOverdrawn = await request(app)
      .post(`/api/v1/admin/payouts/${payoutId}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "COMPLETED", transferReference: "TRF-SHOULD-FAIL" });
    expect(approveOverdrawn.status).toBe(409);
    expect(approveOverdrawn.body.error.code).toBe(
      "INSUFFICIENT_BALANCE_FOR_PAYOUT"
    );

    // Payout remains PENDING and no PAYOUT_DEBIT ledger entry was created
    const stillPending = await prisma.payoutRequest.findUnique({
      where: { id: payoutId },
    });
    expect(stillPending?.status).toBe("PENDING");
    expect(
      await prisma.ledgerEntry.count({
        where: { payoutRequestId: payoutId, type: "PAYOUT_DEBIT" },
      })
    ).toBe(0);
  });
});
