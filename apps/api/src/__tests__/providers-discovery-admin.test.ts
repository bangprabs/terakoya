import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";

const app = createApp();
const runId = crypto.randomUUID().slice(0, 8);

const createdEmails: string[] = [];
const createdSubjectIds: string[] = [];
const uploadedFilesToClean: string[] = [];

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64"
);

// Minimal valid PDF buffer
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

async function registerProviderOwner(params: {
  prefix: string;
  fullName: string;
  providerName: string;
  city: string;
  district: string;
}) {
  const email = testEmail(params.prefix);
  const res = await request(app).post("/api/v1/auth/register").send({
    fullName: params.fullName,
    email,
    password: "Password123!",
    phone: "081234567890",
    role: "PROVIDER_OWNER",
    providerName: params.providerName,
    city: params.city,
    district: params.district,
  });
  expect(res.status).toBe(201);
  return {
    token: res.body.data.accessToken as string,
    userId: res.body.data.user.id as string,
    providerId: res.body.data.user.providerId as string,
    tutorId: res.body.data.user.tutorId as string,
    email,
  };
}

async function createAdminAndLogin(prefix: string) {
  const email = testEmail(prefix);
  const admin = await prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash("AdminPass123!", 4),
      fullName: "Admin Terakoya Test",
      role: "PLATFORM_ADMIN",
    },
  });
  const loginRes = await request(app).post("/api/v1/auth/login").send({
    email,
    password: "AdminPass123!",
  });
  expect(loginRes.status).toBe(200);
  return {
    id: admin.id,
    token: loginRes.body.data.accessToken as string,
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
    id: res.body.data.user.id as string,
    token: res.body.data.accessToken as string,
    email,
  };
}

beforeAll(async () => {
  const existing = await prisma.platformSetting.findUnique({
    where: { id: "default" },
  });
  if (existing) {
    originalPlatformSetting = {
      platformFeePercent: existing.platformFeePercent,
      invoiceExpiryHours: existing.invoiceExpiryHours,
      manualVerificationHours: existing.manualVerificationHours,
    };
  }
});

afterAll(async () => {
  for (const filePath of uploadedFilesToClean) {
    await fs.rm(filePath, { force: true });
  }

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

    if (providerIds.length > 0) {
      await prisma.review.deleteMany({
        where: { providerId: { in: providerIds } },
      });
      await prisma.verificationDocument.deleteMany({
        where: { providerId: { in: providerIds } },
      });
      await prisma.program.deleteMany({
        where: { providerId: { in: providerIds } },
      });
    }

    await prisma.notification.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.refreshToken.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.tutor.deleteMany({
      where: {
        OR: [
          { userId: { in: userIds } },
          ...(providerIds.length > 0 ? [{ providerId: { in: providerIds } }] : []),
        ],
      },
    });
    await prisma.provider.deleteMany({
      where: { ownerId: { in: userIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
  }

  if (createdSubjectIds.length > 0) {
    await prisma.subject.deleteMany({
      where: { id: { in: createdSubjectIds } },
    });
  }

  if (originalPlatformSetting) {
    await prisma.platformSetting.upsert({
      where: { id: "default" },
      update: originalPlatformSetting,
      create: { id: "default", ...originalPlatformSetting },
    });
  } else {
    await prisma.platformSetting.deleteMany({ where: { id: "default" } });
  }
});

describe("provider profiles, uploads, verification, tutor team, admin config & discovery", () => {
  it("supports provider profile update, publishing, slug collision (409), photos, verification docs, and secure downloads", async () => {
    const admin = await createAdminAndLogin("admin-verify");
    const parent = await registerParent("parent-verify-check");
    const ownerA = await registerProviderOwner({
      prefix: "owner-a",
      fullName: "Bu Ratna",
      providerName: `Terakoya Ratna ${runId}`,
      city: "Yogyakarta",
      district: "Depok",
    });
    const ownerB = await registerProviderOwner({
      prefix: "owner-b",
      fullName: "Pak Hendra",
      providerName: `Terakoya Hendra ${runId}`,
      city: "Yogyakarta",
      district: "Mlati",
    });

    const slugA = `ratna-belajar-${runId}`;
    const slugB = `hendra-privat-${runId}`;

    // Draft provider should not appear in public discovery or public showcase
    const hiddenShowcase = await request(app).get(
      `/api/v1/public/providers/${slugA}`
    );
    expect(hiddenShowcase.status).toBe(404);

    // Update profile A and publish it
    const patchARes = await request(app)
      .patch("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .send({
        name: `Bimbel Ratna ${runId}`,
        slug: slugA,
        city: "Yogyakarta",
        district: "Depok",
        address: "Jl. Kaliurang Km 5 No. 12",
        mapsUrl: "https://maps.google.com/?q=-7.76,110.38",
        description: "Pendampingan calistung dan matematika menyenangkan.",
        educationBackground: "S1 Pendidikan Matematika UNY",
        teachingMethod: "Latihan bertahap dengan alat peraga konkret.",
        whatsappNumber: "081234560001",
        bankName: "BCA",
        bankAccountNumber: "1234567890",
        bankAccountHolder: "Ratna Sari",
        isPublished: true,
      });
    expect(patchARes.status).toBe(200);
    expect(patchARes.body.success).toBe(true);
    expect(patchARes.body.data).toMatchObject({
      id: ownerA.providerId,
      slug: slugA,
      city: "Yogyakarta",
      district: "Depok",
      educationBackground: "S1 Pendidikan Matematika UNY",
      bankName: "BCA",
      bankAccountNumber: "1234567890",
      isPublished: true,
      verificationStatus: "UNVERIFIED",
    });

    // Reject javascript: mapsUrl
    const badUrlRes = await request(app)
      .patch("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .send({ mapsUrl: "javascript:alert(1)" });
    expect(badUrlRes.status).toBe(400);

    // Duplicate slug on B returns 409 SLUG_TAKEN
    const dupSlugRes = await request(app)
      .patch("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${ownerB.token}`)
      .send({ slug: slugA });
    expect(dupSlugRes.status).toBe(409);
    expect(dupSlugRes.body.error.code).toBe("SLUG_TAKEN");

    // Set unique slug on B (kept unpublished for preview test first)
    const patchBRes = await request(app)
      .patch("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${ownerB.token}`)
      .send({
        name: `Privat Hendra ${runId}`,
        slug: slugB,
        city: "Bandung",
        district: "Coblong",
        description: "Bahasa Inggris aktif untuk SMP dan SMA.",
        isPublished: false,
      });
    expect(patchBRes.status).toBe(200);

    // Unpublished provider B is visible to its owner and admin, NOT public/parent
    const parentPreviewB = await request(app)
      .get(`/api/v1/public/providers/${slugB}`)
      .set("Authorization", `Bearer ${parent.token}`);
    expect(parentPreviewB.status).toBe(404);

    const ownerPreviewB = await request(app)
      .get(`/api/v1/public/providers/${slugB}`)
      .set("Authorization", `Bearer ${ownerB.token}`);
    expect(ownerPreviewB.status).toBe(200);

    const adminPreviewB = await request(app)
      .get(`/api/v1/public/providers/${slugB}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminPreviewB.status).toBe(200);

    // Published provider A immediately appears in discovery as UNVERIFIED
    const discUnverified = await request(app)
      .get("/api/v1/discovery/providers")
      .query({ q: runId });
    expect(discUnverified.status).toBe(200);
    expect(discUnverified.body.data).toHaveLength(1);
    expect(discUnverified.body.data[0]).toMatchObject({
      slug: slugA,
      verificationStatus: "UNVERIFIED",
    });
    expect(discUnverified.body.data[0].bankAccountNumber).toBeUndefined();

    // Photo upload: PNG succeeds and serves from /uploads/providers/...
    const photoRes = await request(app)
      .post("/api/v1/provider/photos")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .attach("file", TINY_PNG, {
        filename: "ruang-belajar.png",
        contentType: "image/png",
      });
    expect(photoRes.status).toBe(201);
    expect(photoRes.body.data.url).toMatch(/^\/uploads\/providers\/.+\.png$/);
    expect(photoRes.body.data.photos).toContain(photoRes.body.data.url);

    const photoFilename = path.basename(photoRes.body.data.url as string);
    uploadedFilesToClean.push(
      path.resolve(env.UPLOAD_DIR, "providers", photoFilename)
    );

    const staticPhotoRes = await request(app).get(photoRes.body.data.url);
    expect(staticPhotoRes.status).toBe(200);

    // Photo upload rejects PDF (image-only endpoint)
    const pdfPhotoRes = await request(app)
      .post("/api/v1/provider/photos")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .attach("file", TINY_PDF, {
        filename: "doc.pdf",
        contentType: "application/pdf",
      });
    expect(pdfPhotoRes.status).toBe(400);
    expect(pdfPhotoRes.body.error.code).toBe("INVALID_FILE");

    // Unsafe uploads to verification-documents (.html and >5MB) write NO file to disk
    const verificationDir = path.resolve(env.UPLOAD_DIR, "verification");
    const filesBefore = await fs
      .readdir(verificationDir)
      .catch(() => [] as string[]);

    const htmlDocRes = await request(app)
      .post("/api/v1/provider/verification-documents")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .field("documentType", "IJAZAH")
      .attach("file", Buffer.from("<script>alert(1)</script>"), {
        filename: "evil.html",
        contentType: "text/html",
      });
    expect(htmlDocRes.status).toBe(400);
    expect(htmlDocRes.body.error.code).toBe("INVALID_FILE");

    const hugeBuffer = Buffer.alloc(5 * 1024 * 1024 + 10, 0x41);
    const hugeDocRes = await request(app)
      .post("/api/v1/provider/verification-documents")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .field("documentType", "KTP")
      .attach("file", hugeBuffer, {
        filename: "huge.png",
        contentType: "image/png",
      });
    expect(hugeDocRes.status).toBe(400);
    expect(hugeDocRes.body.error.code).toBe("INVALID_FILE");

    // Spoofed Content-Type payloads (HTML bytes labeled image/png or application/pdf) must be rejected
    const spoofedPngDocRes = await request(app)
      .post("/api/v1/provider/verification-documents")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .field("documentType", "IJAZAH")
      .attach("file", Buffer.from("<html><body>fake png</body></html>"), {
        filename: "fake.png",
        contentType: "image/png",
      });
    expect(spoofedPngDocRes.status).toBe(400);
    expect(spoofedPngDocRes.body.error.code).toBe("INVALID_FILE");

    const spoofedPdfDocRes = await request(app)
      .post("/api/v1/provider/verification-documents")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .field("documentType", "SERTIFIKAT")
      .attach("file", Buffer.from("not actually a pdf file"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      });
    expect(spoofedPdfDocRes.status).toBe(400);
    expect(spoofedPdfDocRes.body.error.code).toBe("INVALID_FILE");

    const spoofedPhotoRes = await request(app)
      .post("/api/v1/provider/photos")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .attach("file", Buffer.from("<script>alert(1)</script>"), {
        filename: "fake-photo.png",
        contentType: "image/png",
      });
    expect(spoofedPhotoRes.status).toBe(400);
    expect(spoofedPhotoRes.body.error.code).toBe("INVALID_FILE");

    const filesAfterUnsafe = await fs
      .readdir(verificationDir)
      .catch(() => [] as string[]);
    expect(filesAfterUnsafe).toEqual(filesBefore);

    // Valid verification document upload on A transitions status -> PENDING_VERIFICATION
    const docResA = await request(app)
      .post("/api/v1/provider/verification-documents")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .field("documentType", "IJAZAH")
      .attach("file", TINY_PNG, {
        filename: "ijazah-ratna.png",
        contentType: "image/png",
      });
    expect(docResA.status).toBe(201);
    expect(docResA.body.data.verificationStatus).toBe("PENDING_VERIFICATION");
    const docIdA: string = docResA.body.data.document.id;
    expect(docResA.body.data.document.docType).toBe("IJAZAH");
    expect(docResA.body.data.document.fileUrl).toBe(
      `/api/v1/verification-documents/${docIdA}/file`
    );

    const storedDocA = await prisma.verificationDocument.findUniqueOrThrow({
      where: { id: docIdA },
    });
    uploadedFilesToClean.push(
      path.resolve(env.UPLOAD_DIR, storedDocA.fileKey)
    );

    // Public static route cannot access verification doc
    const publicLeakAttempt = await request(app).get(
      `/uploads/${storedDocA.fileKey}`
    );
    expect(publicLeakAttempt.status).toBe(404);

    // Owner A & Admin can download verification doc; Owner B & Parent get 403
    const ownerADownload = await request(app)
      .get(`/api/v1/verification-documents/${docIdA}/file`)
      .set("Authorization", `Bearer ${ownerA.token}`);
    expect(ownerADownload.status).toBe(200);
    expect(ownerADownload.headers["content-type"]).toContain("image/png");
    expect(ownerADownload.headers["x-content-type-options"]).toBe("nosniff");

    const adminDownload = await request(app)
      .get(`/api/v1/verification-documents/${docIdA}/file`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminDownload.status).toBe(200);

    const unauthDownload = await request(app).get(
      `/api/v1/verification-documents/${docIdA}/file`
    );
    expect(unauthDownload.status).toBe(401);

    const ownerBDownload = await request(app)
      .get(`/api/v1/verification-documents/${docIdA}/file`)
      .set("Authorization", `Bearer ${ownerB.token}`);
    expect(ownerBDownload.status).toBe(403);
    expect(ownerBDownload.body.error.code).toBe("FORBIDDEN");

    const parentDownload = await request(app)
      .get(`/api/v1/verification-documents/${docIdA}/file`)
      .set("Authorization", `Bearer ${parent.token}`);
    expect(parentDownload.status).toBe(403);
    expect(parentDownload.body.error.code).toBe("FORBIDDEN");

    // Provider B also submits verification doc (PDF) so Admin can reject it
    const docResB = await request(app)
      .post("/api/v1/provider/verification-documents")
      .set("Authorization", `Bearer ${ownerB.token}`)
      .field("documentType", "SERTIFIKAT")
      .attach("file", TINY_PDF, {
        filename: "sertifikat-hendra.pdf",
        contentType: "application/pdf",
      });
    expect(docResB.status).toBe(201);
    const storedDocB = await prisma.verificationDocument.findUniqueOrThrow({
      where: { id: docResB.body.data.document.id },
    });
    uploadedFilesToClean.push(
      path.resolve(env.UPLOAD_DIR, storedDocB.fileKey)
    );

    // Admin lists pending verifications
    const pendingList = await request(app)
      .get("/api/v1/admin/verifications")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(pendingList.status).toBe(200);
    const pendingIds = pendingList.body.data.map((p: { id: string }) => p.id);
    expect(pendingIds).toContain(ownerA.providerId);
    expect(pendingIds).toContain(ownerB.providerId);

    // Non-admin cannot access admin endpoints
    const ownerAdminAttempt = await request(app)
      .get("/api/v1/admin/verifications")
      .set("Authorization", `Bearer ${ownerA.token}`);
    expect(ownerAdminAttempt.status).toBe(403);

    // Reject without reason returns 400
    const rejectNoReason = await request(app)
      .post(`/api/v1/admin/verifications/${ownerB.providerId}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "REJECT", reason: "   " });
    expect(rejectNoReason.status).toBe(400);

    // Admin approves A -> VERIFIED + verifiedAt + Notification
    const approveRes = await request(app)
      .post(`/api/v1/admin/verifications/${ownerA.providerId}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ decision: "APPROVE" });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.verificationStatus).toBe("VERIFIED");
    expect(approveRes.body.data.verifiedAt).toEqual(expect.any(String));

    const notifA = await prisma.notification.findFirst({
      where: { userId: ownerA.userId, type: "VERIFICATION_DECISION" },
    });
    expect(notifA).not.toBeNull();

    // Admin rejects B with reason -> REJECTED + rejectionReason + Notification
    const rejectRes = await request(app)
      .post(`/api/v1/admin/verifications/${ownerB.providerId}/decision`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        decision: "REJECT",
        reason: "Foto sertifikat kurang jelas, mohon unggah ulang.",
      });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.verificationStatus).toBe("REJECTED");
    expect(rejectRes.body.data.rejectionReason).toBe(
      "Foto sertifikat kurang jelas, mohon unggah ulang."
    );

    const notifB = await prisma.notification.findFirst({
      where: { userId: ownerB.userId, type: "VERIFICATION_DECISION" },
    });
    expect(notifB).not.toBeNull();
    expect(notifB?.body).toContain("kurang jelas");

    // Re-uploading a verification doc clears previous rejectionReason & returns to PENDING_VERIFICATION
    const reuploadB = await request(app)
      .post("/api/v1/provider/verification-documents")
      .set("Authorization", `Bearer ${ownerB.token}`)
      .field("documentType", "KTP")
      .attach("file", TINY_PNG, {
        filename: "ktp-jelas.png",
        contentType: "image/png",
      });
    expect(reuploadB.status).toBe(201);
    const storedDocB2 = await prisma.verificationDocument.findUniqueOrThrow({
      where: { id: reuploadB.body.data.document.id },
    });
    uploadedFilesToClean.push(
      path.resolve(env.UPLOAD_DIR, storedDocB2.fileKey)
    );

    const profileBRes = await request(app)
      .get("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${ownerB.token}`);
    expect(profileBRes.status).toBe(200);
    expect(profileBRes.body.data.verificationStatus).toBe(
      "PENDING_VERIFICATION"
    );
    expect(profileBRes.body.data.rejectionReason).toBeNull();

    // Re-uploading a verification doc on a VERIFIED provider clears verifiedAt and verifiedById
    const reuploadA = await request(app)
      .post("/api/v1/provider/verification-documents")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .field("documentType", "SERTIFIKAT")
      .attach("file", TINY_PDF, {
        filename: "sertifikat-baru.pdf",
        contentType: "application/pdf",
      });
    expect(reuploadA.status).toBe(201);
    expect(reuploadA.body.data.verificationStatus).toBe("PENDING_VERIFICATION");
    const storedDocA2 = await prisma.verificationDocument.findUniqueOrThrow({
      where: { id: reuploadA.body.data.document.id },
    });
    uploadedFilesToClean.push(
      path.resolve(env.UPLOAD_DIR, storedDocA2.fileKey)
    );

    const providerAAfterReupload = await prisma.provider.findUniqueOrThrow({
      where: { id: ownerA.providerId },
      select: {
        verificationStatus: true,
        verifiedAt: true,
        verifiedById: true,
        rejectionReason: true,
      },
    });
    expect(providerAAfterReupload).toEqual({
      verificationStatus: "PENDING_VERIFICATION",
      verifiedAt: null,
      verifiedById: null,
      rejectionReason: null,
    });
  });

  it("manages provider tutors, allows TUTOR login, and enforces strict IDOR and role boundaries", async () => {
    const ownerA = await registerProviderOwner({
      prefix: "tutor-owner-a",
      fullName: "Owner A",
      providerName: `Bimbel Tutor A ${runId}`,
      city: "Jakarta Selatan",
      district: "Tebet",
    });
    const ownerB = await registerProviderOwner({
      prefix: "tutor-owner-b",
      fullName: "Owner B",
      providerName: `Bimbel Tutor B ${runId}`,
      city: "Jakarta Selatan",
      district: "Pancoran",
    });

    const tutorEmail = testEmail("new-tutor");
    const addTutorRes = await request(app)
      .post("/api/v1/provider/tutors")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .send({
        fullName: "Kak Dini",
        email: `  ${tutorEmail.toUpperCase()}  `,
        password: "TutorPassword123!",
        phone: "081277778888",
        bio: "Alumni Pendidikan Bahasa Inggris.",
        education: "S1 Pendidikan Bahasa Inggris",
        specialties: "Speaking, Grammar SD-SMP",
        canManageAvailability: true,
      });
    expect(addTutorRes.status).toBe(201);
    const createdTutorId: string = addTutorRes.body.data.id;
    expect(addTutorRes.body.data).toMatchObject({
      providerId: ownerA.providerId,
      email: tutorEmail.toLowerCase(),
      displayName: "Kak Dini",
      isOwnerTutor: false,
      canManageAvailability: true,
      isActive: true,
    });
    expect(addTutorRes.body.data.passwordHash).toBeUndefined();

    // Tutor can log in with role TUTOR
    const tutorLogin = await request(app).post("/api/v1/auth/login").send({
      email: tutorEmail,
      password: "TutorPassword123!",
    });
    expect(tutorLogin.status).toBe(200);
    expect(tutorLogin.body.data.user.role).toBe("TUTOR");
    expect(tutorLogin.body.data.user.providerId).toBe(ownerA.providerId);
    expect(tutorLogin.body.data.user.tutorId).toBe(createdTutorId);
    const tutorToken: string = tutorLogin.body.data.accessToken;

    // Owner A lists tutors (solo owner tutor + new tutor)
    const listRes = await request(app)
      .get("/api/v1/provider/tutors")
      .set("Authorization", `Bearer ${ownerA.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);

    // Owner B cannot update Owner A's tutor (IDOR -> 403)
    const idorPatch = await request(app)
      .patch(`/api/v1/provider/tutors/${createdTutorId}`)
      .set("Authorization", `Bearer ${ownerB.token}`)
      .send({ bio: "Hacked" });
    expect(idorPatch.status).toBe(403);
    expect(idorPatch.body.error.code).toBe("FORBIDDEN");

    // TUTOR cannot edit provider profile or add another tutor (403)
    const tutorProfilePatch = await request(app)
      .patch("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${tutorToken}`)
      .send({ name: "Nama Bajakan" });
    expect(tutorProfilePatch.status).toBe(403);
    expect(tutorProfilePatch.body.error.code).toBe("FORBIDDEN");

    const tutorAddAttempt = await request(app)
      .post("/api/v1/provider/tutors")
      .set("Authorization", `Bearer ${tutorToken}`)
      .send({
        fullName: "Tutor Liar",
        email: testEmail("unauthorized-tutor"),
        password: "Password123!",
      });
    expect(tutorAddAttempt.status).toBe(403);
    expect(tutorAddAttempt.body.error.code).toBe("FORBIDDEN");

    // Owner cannot deactivate own solo isOwnerTutor profile
    const deactivateOwnerTutor = await request(app)
      .patch(`/api/v1/provider/tutors/${ownerA.tutorId}`)
      .set("Authorization", `Bearer ${ownerA.token}`)
      .send({ isActive: false });
    expect(deactivateOwnerTutor.status).toBe(400);

    // Owner A toggles canManageAvailability and isActive on Kak Dini
    const updateTutorRes = await request(app)
      .patch(`/api/v1/provider/tutors/${createdTutorId}`)
      .set("Authorization", `Bearer ${ownerA.token}`)
      .send({
        specialties: "Reading & Writing",
        canManageAvailability: false,
        isActive: false,
      });
    expect(updateTutorRes.status).toBe(200);
    expect(updateTutorRes.body.data).toMatchObject({
      specialties: "Reading & Writing",
      canManageAvailability: false,
      isActive: false,
    });

    // Deactivated tutor can no longer log in or call authenticated endpoints
    const deactivatedLogin = await request(app).post("/api/v1/auth/login").send({
      email: tutorEmail,
      password: "TutorPassword123!",
    });
    expect(deactivatedLogin.status).toBe(401);
  });

  it("filters discovery, ranks VERIFIED ahead of UNVERIFIED, and returns sanitized public showcase", async () => {
    const admin = await createAdminAndLogin("admin-disc");
    const parent = await registerParent("parent-reviewer");
    const hiddenParent = await registerParent("parent-hidden-reviewer");

    // Create subjects via Admin
    const mathSubRes = await request(app)
      .post("/api/v1/admin/subjects")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        name: `Matematika Disk ${runId}`,
        description: "Berhitung dan logika",
      });
    expect(mathSubRes.status).toBe(201);
    createdSubjectIds.push(mathSubRes.body.data.id);

    const engSubRes = await request(app)
      .post("/api/v1/admin/subjects")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        name: `Bahasa Inggris Disk ${runId}`,
        description: "Conversation dan grammar",
      });
    expect(engSubRes.status).toBe(201);
    createdSubjectIds.push(engSubRes.body.data.id);

    // Update subject via Admin
    const patchSubRes = await request(app)
      .patch(`/api/v1/admin/subjects/${engSubRes.body.data.id}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ description: "Grammar, reading, dan speaking" });
    expect(patchSubRes.status).toBe(200);
    expect(patchSubRes.body.data.description).toBe(
      "Grammar, reading, dan speaking"
    );

    // Duplicate subject returns 409
    const dupSubRes = await request(app)
      .post("/api/v1/admin/subjects")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ name: `Matematika Disk ${runId}` });
    expect(dupSubRes.status).toBe(409);

    // Inactive subject is visible to admin but excluded from public /subjects
    const inactiveSubRes = await request(app)
      .post("/api/v1/admin/subjects")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ name: `Mapel Nonaktif ${runId}`, isActive: false });
    expect(inactiveSubRes.status).toBe(201);
    createdSubjectIds.push(inactiveSubRes.body.data.id);

    // Public subjects endpoint returns active subjects only
    const publicSubjects = await request(app).get("/api/v1/subjects");
    expect(publicSubjects.status).toBe(200);
    const subjectIds = publicSubjects.body.data.map((s: { id: string }) => s.id);
    expect(subjectIds).toContain(mathSubRes.body.data.id);
    expect(subjectIds).toContain(engSubRes.body.data.id);
    expect(subjectIds).not.toContain(inactiveSubRes.body.data.id);

    // Create Admin settings and update them
    const getSettingsRes = await request(app)
      .get("/api/v1/admin/settings")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(getSettingsRes.status).toBe(200);
    expect(getSettingsRes.body.data.platformFeePercent).toBeGreaterThanOrEqual(0);

    const badSettingsRes = await request(app)
      .patch("/api/v1/admin/settings")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ platformFeePercent: 50, invoiceExpiryHours: 0 });
    expect(badSettingsRes.status).toBe(400);

    const patchSettingsRes = await request(app)
      .patch("/api/v1/admin/settings")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ platformFeePercent: 7.5, invoiceExpiryHours: 36 });
    expect(patchSettingsRes.status).toBe(200);
    expect(patchSettingsRes.body.data).toMatchObject({
      platformFeePercent: 7.5,
      invoiceExpiryHours: 36,
    });

    // Three providers in the same city:
    // - Verified (rating 4.0)
    // - Unverified (rating 5.0)
    // - Pending verification (rating 3.0)
    const verifiedOwner = await registerProviderOwner({
      prefix: "disc-verified",
      fullName: "Bu Maya",
      providerName: `Terakoya Maya Verified ${runId}`,
      city: "Semarang",
      district: "Tembalang",
    });
    const unverifiedOwner = await registerProviderOwner({
      prefix: "disc-unverified",
      fullName: "Pak Joko",
      providerName: `Terakoya Joko Unverified ${runId}`,
      city: "Semarang",
      district: "Banyumanik",
    });
    const pendingOwner = await registerProviderOwner({
      prefix: "disc-pending",
      fullName: "Bu Rina",
      providerName: `Terakoya Rina Pending ${runId}`,
      city: "Semarang",
      district: "Candisari",
    });

    const verifiedSlug = `maya-verified-${runId}`;
    const unverifiedSlug = `joko-unverified-${runId}`;
    const pendingSlug = `rina-pending-${runId}`;

    await request(app)
      .patch("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${verifiedOwner.token}`)
      .send({
        slug: verifiedSlug,
        city: "Semarang",
        district: "Tembalang",
        bankName: "MANDIRI",
        bankAccountNumber: "9988776655",
        bankAccountHolder: "Maya Putri",
        isPublished: true,
      });

    await request(app)
      .patch("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${unverifiedOwner.token}`)
      .send({
        slug: unverifiedSlug,
        city: "Semarang",
        district: "Banyumanik",
        isPublished: true,
      });

    await request(app)
      .patch("/api/v1/provider/profile")
      .set("Authorization", `Bearer ${pendingOwner.token}`)
      .send({
        slug: pendingSlug,
        city: "Semarang",
        district: "Candisari",
        isPublished: true,
      });

    // Mark verifiedOwner as VERIFIED & set ratings + programs + reviews + private doc
    await prisma.provider.update({
      where: { id: verifiedOwner.providerId },
      data: {
        verificationStatus: "VERIFIED",
        verifiedAt: new Date(),
        avgRating: 4.0,
        reviewCount: 1,
      },
    });
    await prisma.provider.update({
      where: { id: unverifiedOwner.providerId },
      data: { avgRating: 5.0, reviewCount: 1 },
    });
    await prisma.provider.update({
      where: { id: pendingOwner.providerId },
      data: {
        verificationStatus: "PENDING_VERIFICATION",
        avgRating: 3.0,
        reviewCount: 1,
      },
    });

    await prisma.verificationDocument.create({
      data: {
        providerId: verifiedOwner.providerId,
        docType: "IJAZAH",
        fileKey: "verification/secret-never-leak.png",
        fileUrl: "/api/v1/verification-documents/secret/file",
        originalName: "secret.png",
        mimeType: "image/png",
        sizeBytes: 100,
      },
    });

    await prisma.program.create({
      data: {
        providerId: verifiedOwner.providerId,
        tutorId: verifiedOwner.tutorId,
        subjectId: mathSubRes.body.data.id,
        title: `Matematika Ceria ${runId}`,
        level: "SD",
        type: "GROUP",
        maxStudents: 8,
        packagePrice: 250000,
        sessionsPerPackage: 8,
        scheduleRules: {
          create: [{ dayOfWeek: 2, startMinute: 900, endMinute: 960 }],
        },
      },
    });

    await prisma.program.create({
      data: {
        providerId: unverifiedOwner.providerId,
        tutorId: unverifiedOwner.tutorId,
        subjectId: engSubRes.body.data.id,
        title: `English Fun ${runId}`,
        level: "SMP",
        type: "PRIVATE",
        maxStudents: 1,
        packagePrice: 0,
        sessionsPerPackage: 4,
        packageOptions: {
          create: [{ label: "Paket 4 Sesi", sessionCount: 4, price: 400000 }],
        },
      },
    });

    await prisma.review.create({
      data: {
        providerId: verifiedOwner.providerId,
        parentId: parent.id,
        rating: 4,
        comment: "Pengajar sabar dan laporan jelas.",
        isHidden: false,
      },
    });
    await prisma.review.create({
      data: {
        providerId: verifiedOwner.providerId,
        parentId: hiddenParent.id,
        rating: 1,
        comment: "ULASAN_DISEMBUNYIKAN_MOD",
        isHidden: true,
      },
    });

    // Default sort (recommended) uses binary verification ranking:
    // VERIFIED ranks ahead of all non-VERIFIED; among non-VERIFIED, higher-rated UNVERIFIED ranks ahead of lower-rated PENDING_VERIFICATION
    const recRes = await request(app)
      .get("/api/v1/discovery/providers")
      .query({ city: "Semarang", q: runId });
    expect(recRes.status).toBe(200);
    expect(recRes.body.meta.total).toBe(3);
    expect(recRes.body.data.map((p: { slug: string }) => p.slug)).toEqual([
      verifiedSlug,
      unverifiedSlug,
      pendingSlug,
    ]);

    // Sort by rating puts unverified (5.0) ahead of verified (4.0) ahead of pending (3.0)
    const ratingRes = await request(app)
      .get("/api/v1/discovery/providers")
      .query({ city: "Semarang", q: runId, sort: "rating" });
    expect(ratingRes.status).toBe(200);
    expect(ratingRes.body.data.map((p: { slug: string }) => p.slug)).toEqual([
      unverifiedSlug,
      verifiedSlug,
      pendingSlug,
    ]);

    // Sort by price_asc puts 250000 ahead of 400000, with no-program provider (null) last
    const priceAscRes = await request(app)
      .get("/api/v1/discovery/providers")
      .query({ city: "Semarang", q: runId, sort: "price_asc" });
    expect(priceAscRes.status).toBe(200);
    expect(priceAscRes.body.data.map((p: { slug: string }) => p.slug)).toEqual([
      verifiedSlug,
      unverifiedSlug,
      pendingSlug,
    ]);

    // Filter by verifiedOnly=true
    const verOnlyRes = await request(app)
      .get("/api/v1/discovery/providers")
      .query({ city: "Semarang", q: runId, verifiedOnly: "true" });
    expect(verOnlyRes.status).toBe(200);
    expect(verOnlyRes.body.data.map((p: { slug: string }) => p.slug)).toEqual([
      verifiedSlug,
    ]);

    // Filter by verifiedOnly=false does NOT falsely coerce to true
    const verFalseRes = await request(app)
      .get("/api/v1/discovery/providers")
      .query({ city: "Semarang", q: runId, verifiedOnly: "false" });
    expect(verFalseRes.status).toBe(200);
    expect(verFalseRes.body.data).toHaveLength(3);

    // Filter by district
    const districtRes = await request(app)
      .get("/api/v1/discovery/providers")
      .query({ district: "Banyumanik", q: runId });
    expect(districtRes.status).toBe(200);
    expect(districtRes.body.data.map((p: { slug: string }) => p.slug)).toEqual([
      unverifiedSlug,
    ]);

    // Filter by subjectId & level & type & maxPrice
    const mathFilterRes = await request(app)
      .get("/api/v1/discovery/providers")
      .query({
        subjectId: mathSubRes.body.data.id,
        level: "SD",
        type: "GROUP",
        maxPrice: 300000,
      });
    expect(mathFilterRes.status).toBe(200);
    expect(mathFilterRes.body.data.map((p: { slug: string }) => p.slug)).toEqual([
      verifiedSlug,
    ]);

    // Filter by minPrice matching PRIVATE packageOptions
    const privPriceRes = await request(app)
      .get("/api/v1/discovery/providers")
      .query({ q: runId, minPrice: 350000 });
    expect(privPriceRes.status).toBe(200);
    expect(privPriceRes.body.data.map((p: { slug: string }) => p.slug)).toEqual([
      unverifiedSlug,
    ]);

    // Public showcase returns sanitized profile without leaking private fields
    const showcaseRes = await request(app).get(
      `/api/v1/public/providers/${verifiedSlug}`
    );
    expect(showcaseRes.status).toBe(200);
    expect(showcaseRes.body.data).toMatchObject({
      slug: verifiedSlug,
      verificationStatus: "VERIFIED",
      avgRating: 4.0,
      reviewCount: 1,
    });
    expect(showcaseRes.body.data.programs).toHaveLength(1);
    expect(showcaseRes.body.data.programs[0].scheduleRules).toHaveLength(1);
    expect(showcaseRes.body.data.tutors).toHaveLength(1);
    expect(showcaseRes.body.data.reviews).toHaveLength(1);
    expect(showcaseRes.body.data.reviews[0].parent.fullName).toBe(
      "Orang Tua Test"
    );

    // Ensure sensitive fields never leak
    const rawJson = JSON.stringify(showcaseRes.body.data);
    expect(showcaseRes.body.data.bankAccountNumber).toBeUndefined();
    expect(showcaseRes.body.data.bankName).toBeUndefined();
    expect(showcaseRes.body.data.bankAccountHolder).toBeUndefined();
    expect(showcaseRes.body.data.verificationDocuments).toBeUndefined();
    expect(showcaseRes.body.data.owner).toBeUndefined();
    expect(rawJson).not.toContain("9988776655");
    expect(rawJson).not.toContain(verifiedOwner.email);
    expect(rawJson).not.toContain("secret-never-leak.png");
    expect(rawJson).not.toContain(parent.email);
    expect(rawJson).not.toContain("ULASAN_DISEMBUNYIKAN_MOD");
  });
});
