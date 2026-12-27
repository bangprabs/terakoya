import crypto from "crypto";
import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { prisma } from "../lib/prisma";
import { optionalAuth } from "../middleware/auth";

const app = createApp();
const runId = crypto.randomUUID().slice(0, 8);

const createdEmails: string[] = [];
const createdProviderIds: string[] = [];
const createdSubjectIds: string[] = [];

function testEmail(prefix: string): string {
  const email = `${prefix}-${runId}@terakoya.test`;
  createdEmails.push(email.toLowerCase());
  return email;
}

async function createMinimalEnrollment(params: {
  parentId: string;
  childId: string;
  status: "ACTIVE" | "PENDING_PAYMENT";
}) {
  const ownerEmail = testEmail(`fixture-owner-${params.status.toLowerCase()}`);
  const owner = await prisma.user.create({
    data: {
      email: ownerEmail,
      passwordHash: await bcrypt.hash("Password123!", 4),
      fullName: "Fixture Owner",
      role: "PROVIDER_OWNER",
    },
  });

  const provider = await prisma.provider.create({
    data: {
      ownerId: owner.id,
      name: `Fixture Bimbel ${runId}`,
      slug: `fixture-bimbel-${runId}-${crypto.randomBytes(2).toString("hex")}`,
      city: "Bandung",
      district: "Coblong",
    },
  });
  createdProviderIds.push(provider.id);

  const tutor = await prisma.tutor.create({
    data: {
      providerId: provider.id,
      userId: owner.id,
      displayName: owner.fullName,
      isOwnerTutor: true,
    },
  });

  const subject = await prisma.subject.create({
    data: {
      name: `Fixture Mapel ${runId}-${crypto.randomBytes(2).toString("hex")}`,
      slug: `fixture-mapel-${runId}-${crypto.randomBytes(2).toString("hex")}`,
    },
  });
  createdSubjectIds.push(subject.id);

  const program = await prisma.program.create({
    data: {
      providerId: provider.id,
      tutorId: tutor.id,
      subjectId: subject.id,
      title: "Matematika SD",
      level: "SD",
      type: "GROUP",
      packagePrice: 200000,
      sessionsPerPackage: 8,
    },
  });

  return prisma.enrollment.create({
    data: {
      providerId: provider.id,
      programId: program.id,
      parentId: params.parentId,
      childId: params.childId,
      status: params.status,
      totalSessions: 8,
      price: 200000,
    },
  });
}

afterAll(async () => {
  const users = await prisma.user.findMany({
    where: { email: { in: createdEmails } },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);

  if (userIds.length > 0 || createdProviderIds.length > 0) {
    await prisma.enrollment.deleteMany({
      where: {
        OR: [
          { parentId: { in: userIds } },
          { providerId: { in: createdProviderIds } },
        ],
      },
    });
  }

  if (createdProviderIds.length > 0) {
    await prisma.program.deleteMany({
      where: { providerId: { in: createdProviderIds } },
    });
  }

  if (createdSubjectIds.length > 0) {
    await prisma.subject.deleteMany({
      where: { id: { in: createdSubjectIds } },
    });
  }

  if (userIds.length > 0) {
    await prisma.child.deleteMany({
      where: { parentId: { in: userIds } },
    });
    await prisma.refreshToken.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.provider.deleteMany({
      where: { ownerId: { in: userIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
  }
});

describe("authentication (4 roles) & JWT refresh rotation", () => {
  it("registers and logs in a PARENT, serves /auth/me, rejects duplicate email and wrong password", async () => {
    const email = testEmail("parent-main");

    const regRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Budi Santoso",
      email: `  ${email.toUpperCase()}  `,
      password: "Password123!",
      phone: "081234567890",
      role: "PARENT",
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.accessToken).toEqual(expect.any(String));
    expect(regRes.body.data.refreshToken).toEqual(expect.any(String));
    expect(regRes.body.data.user).toMatchObject({
      email: email.toLowerCase(),
      name: "Budi Santoso",
      role: "PARENT",
      providerId: null,
      tutorId: null,
    });
    expect(regRes.body.data.user.passwordHash).toBeUndefined();

    const dupRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Budi Duplikat",
      email: email.toUpperCase(),
      password: "Password123!",
      role: "PARENT",
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.success).toBe(false);
    expect(dupRes.body.error.code).toBe("EMAIL_TAKEN");

    const badPassRes = await request(app).post("/api/v1/auth/login").send({
      email,
      password: "WrongPassword!",
    });
    expect(badPassRes.status).toBe(401);
    expect(badPassRes.body.success).toBe(false);
    expect(badPassRes.body.error.code).toBe("INVALID_CREDENTIALS");

    const loginRes = await request(app).post("/api/v1/auth/login").send({
      email: email.toUpperCase(),
      password: "Password123!",
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.accessToken).toEqual(expect.any(String));
    expect(loginRes.body.data.refreshToken).toEqual(expect.any(String));

    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.success).toBe(true);
    expect(meRes.body.data).toMatchObject({
      id: regRes.body.data.user.id,
      email: email.toLowerCase(),
      name: "Budi Santoso",
      role: "PARENT",
      providerId: null,
      tutorId: null,
    });

    const unauthRes = await request(app).get("/api/v1/auth/me");
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.body.error.code).toBe("UNAUTHORIZED");

    const invalidTokenRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer not-a-valid-jwt");
    expect(invalidTokenRes.status).toBe(401);
    expect(invalidTokenRes.body.error.code).toBe("UNAUTHORIZED");
  });

  it("auto-creates draft Provider with unique slug and solo Tutor on PROVIDER_OWNER registration", async () => {
    const email1 = testEmail("owner-one");
    const email2 = testEmail("owner-two");

    const res1 = await request(app).post("/api/v1/auth/register").send({
      fullName: "Siti Rahma",
      email: email1,
      password: "Password123!",
      phone: "081299990001",
      role: "PROVIDER_OWNER",
      providerName: "Rumah Belajar Ceria",
      city: "Yogyakarta",
      district: "Depok",
    });

    const res2 = await request(app).post("/api/v1/auth/register").send({
      fullName: "Dewi Lestari",
      email: email2,
      password: "Password123!",
      role: "PROVIDER_OWNER",
      providerName: "Rumah Belajar Ceria",
    });

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(res1.body.data.user.providerId).toEqual(expect.any(String));
    expect(res1.body.data.user.tutorId).toEqual(expect.any(String));

    const [p1, p2, t1] = await Promise.all([
      prisma.provider.findUnique({
        where: { id: res1.body.data.user.providerId },
      }),
      prisma.provider.findUnique({
        where: { id: res2.body.data.user.providerId },
      }),
      prisma.tutor.findUnique({
        where: { id: res1.body.data.user.tutorId },
      }),
    ]);

    expect(p1).not.toBeNull();
    expect(p2).not.toBeNull();
    expect(p1?.slug).not.toBe(p2?.slug);
    expect(p1?.isPublished).toBe(false);
    expect(p1?.verificationStatus).toBe("UNVERIFIED");
    expect(p1?.city).toBe("Yogyakarta");
    expect(p1?.district).toBe("Depok");
    expect(t1?.isOwnerTutor).toBe(true);
    expect(t1?.canManageAvailability).toBe(true);
    expect(t1?.providerId).toBe(p1?.id);

    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${res1.body.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data).toMatchObject({
      role: "PROVIDER_OWNER",
      providerId: p1?.id,
      tutorId: t1?.id,
    });
    expect(meRes.body.data.provider).toMatchObject({
      id: p1?.id,
      slug: p1?.slug,
      verificationStatus: "UNVERIFIED",
      isPublished: false,
    });
    expect(meRes.body.data.tutor).toMatchObject({
      id: t1?.id,
      isOwnerTutor: true,
    });
  });

  it("rejects self-registration as PLATFORM_ADMIN or TUTOR with 400", async () => {
    const adminRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Hacker Admin",
      email: testEmail("fake-admin"),
      password: "Password123!",
      role: "PLATFORM_ADMIN",
    });
    expect(adminRes.status).toBe(400);
    expect(adminRes.body.success).toBe(false);
    expect(adminRes.body.error.code).toBe("VALIDATION_ERROR");

    const tutorRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Self Tutor",
      email: testEmail("fake-tutor"),
      password: "Password123!",
      role: "TUTOR",
    });
    expect(tutorRes.status).toBe(400);
    expect(tutorRes.body.success).toBe(false);
    expect(tutorRes.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rotates refresh tokens, rejects reuse and concurrent double-refresh, and revokes on logout", async () => {
    const email = testEmail("parent-refresh");
    const regRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Rani Wijaya",
      email,
      password: "Password123!",
      role: "PARENT",
    });
    const oldRefresh: string = regRes.body.data.refreshToken;

    const storedOld = await prisma.refreshToken.findMany({
      where: { userId: regRes.body.data.user.id },
    });
    expect(storedOld).toHaveLength(1);
    expect(storedOld[0].tokenHash).not.toBe(oldRefresh);

    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: oldRefresh });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toEqual(expect.any(String));
    expect(refreshRes.body.data.refreshToken).toEqual(expect.any(String));
    expect(refreshRes.body.data.refreshToken).not.toBe(oldRefresh);

    const reuseRes = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: oldRefresh });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.success).toBe(false);

    const newRefresh: string = refreshRes.body.data.refreshToken;
    const [raceA, raceB] = await Promise.all([
      request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: newRefresh }),
      request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: newRefresh }),
    ]);
    const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    const winningRefresh: string =
      raceA.status === 200
        ? raceA.body.data.refreshToken
        : raceB.body.data.refreshToken;

    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .send({ refreshToken: winningRefresh });
    expect(logoutRes.status).toBe(200);

    const afterLogoutRes = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: winningRefresh });
    expect(afterLogoutRes.status).toBe(401);
  });

  it("rejects inactive users on login, /auth/me, and refresh", async () => {
    const email = testEmail("inactive-user");
    const regRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Nonaktif User",
      email,
      password: "Password123!",
      role: "PARENT",
    });

    await prisma.user.update({
      where: { id: regRes.body.data.user.id },
      data: { isActive: false },
    });

    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${regRes.body.data.accessToken}`);
    expect(meRes.status).toBe(401);

    const loginRes = await request(app).post("/api/v1/auth/login").send({
      email,
      password: "Password123!",
    });
    expect(loginRes.status).toBe(401);

    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: regRes.body.data.refreshToken });
    expect(refreshRes.status).toBe(401);
  });

  it("optionalAuth ignores missing or invalid token and attaches user on valid token", async () => {
    const email = testEmail("optional-auth");
    const regRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Opt User",
      email,
      password: "Password123!",
      role: "PARENT",
    });

    const runOptional = async (authHeader?: string) => {
      const req = {
        headers: authHeader ? { authorization: authHeader } : {},
      } as Request;
      const res = {} as Response;
      const next = vi.fn();
      await optionalAuth(req, res, next);
      expect(next).toHaveBeenCalledWith();
      return req.user;
    };

    expect(await runOptional()).toBeUndefined();
    expect(await runOptional("Bearer garbage.token.here")).toBeUndefined();
    const attached = await runOptional(
      `Bearer ${regRes.body.data.accessToken}`
    );
    expect(attached).toMatchObject({
      id: regRes.body.data.user.id,
      email: email.toLowerCase(),
      role: "PARENT",
    });
  });
});

describe("multi-child management & IDOR protection", () => {
  it("allows a PARENT to create, list, update, and delete children without active enrollments", async () => {
    const parentRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Ibu Ani",
      email: testEmail("parent-children"),
      password: "Password123!",
      role: "PARENT",
    });
    const token: string = parentRes.body.data.accessToken;

    const child1Res = await request(app)
      .post("/api/v1/children")
      .set("Authorization", `Bearer ${token}`)
      .send({
        fullName: "Rafi Pratama",
        birthDate: "2016-05-10",
        level: "SD",
        schoolName: "SDN 01 Menteng",
        notes: "Suka berhitung cepat",
      });
    expect(child1Res.status).toBe(201);
    expect(child1Res.body.data.fullName).toBe("Rafi Pratama");
    expect(child1Res.body.data.level).toBe("SD");

    const child2Res = await request(app)
      .post("/api/v1/children")
      .set("Authorization", `Bearer ${token}`)
      .send({
        fullName: "Nadia Pratama",
        level: "PAUD_TK",
      });
    expect(child2Res.status).toBe(201);

    const listRes = await request(app)
      .get("/api/v1/children")
      .set("Authorization", `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);

    const patchRes = await request(app)
      .patch(`/api/v1/children/${child1Res.body.data.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        schoolName: "SDN 02 Menteng",
        notes: "Fokus soal cerita",
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.schoolName).toBe("SDN 02 Menteng");
    expect(patchRes.body.data.notes).toBe("Fokus soal cerita");

    const delRes = await request(app)
      .delete(`/api/v1/children/${child2Res.body.data.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(delRes.status).toBe(200);

    const listAfterRes = await request(app)
      .get("/api/v1/children")
      .set("Authorization", `Bearer ${token}`);
    expect(listAfterRes.body.data).toHaveLength(1);
    expect(listAfterRes.body.data[0].id).toBe(child1Res.body.data.id);
  });

  it("blocks deleting a child with ACTIVE or PENDING_PAYMENT enrollment (409)", async () => {
    const parentRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Ibu Citra",
      email: testEmail("parent-enrolled"),
      password: "Password123!",
      role: "PARENT",
    });
    const token: string = parentRes.body.data.accessToken;
    const parentId: string = parentRes.body.data.user.id;

    const childActiveRes = await request(app)
      .post("/api/v1/children")
      .set("Authorization", `Bearer ${token}`)
      .send({ fullName: "Anak Aktif", level: "SMP" });
    const childPendingRes = await request(app)
      .post("/api/v1/children")
      .set("Authorization", `Bearer ${token}`)
      .send({ fullName: "Anak Pending", level: "SMA" });

    await createMinimalEnrollment({
      parentId,
      childId: childActiveRes.body.data.id,
      status: "ACTIVE",
    });
    await createMinimalEnrollment({
      parentId,
      childId: childPendingRes.body.data.id,
      status: "PENDING_PAYMENT",
    });

    const delActive = await request(app)
      .delete(`/api/v1/children/${childActiveRes.body.data.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(delActive.status).toBe(409);
    expect(delActive.body.error.code).toBe("CHILD_HAS_ACTIVE_ENROLLMENTS");

    const delPending = await request(app)
      .delete(`/api/v1/children/${childPendingRes.body.data.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(delPending.status).toBe(409);
    expect(delPending.body.error.code).toBe("CHILD_HAS_ACTIVE_ENROLLMENTS");
  });

  it("enforces IDOR protection between parents and blocks non-PARENT roles (403)", async () => {
    const [parentA, parentB, owner] = await Promise.all([
      request(app).post("/api/v1/auth/register").send({
        fullName: "Parent A",
        email: testEmail("parent-a"),
        password: "Password123!",
        role: "PARENT",
      }),
      request(app).post("/api/v1/auth/register").send({
        fullName: "Parent B",
        email: testEmail("parent-b"),
        password: "Password123!",
        role: "PARENT",
      }),
      request(app).post("/api/v1/auth/register").send({
        fullName: "Owner X",
        email: testEmail("owner-x"),
        password: "Password123!",
        role: "PROVIDER_OWNER",
      }),
    ]);

    const childRes = await request(app)
      .post("/api/v1/children")
      .set("Authorization", `Bearer ${parentA.body.data.accessToken}`)
      .send({ fullName: "Anak Milik A", level: "SD" });
    const childId: string = childRes.body.data.id;

    const listB = await request(app)
      .get("/api/v1/children")
      .set("Authorization", `Bearer ${parentB.body.data.accessToken}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data).toEqual([]);

    const patchB = await request(app)
      .patch(`/api/v1/children/${childId}`)
      .set("Authorization", `Bearer ${parentB.body.data.accessToken}`)
      .send({ fullName: "Diubah B" });
    expect(patchB.status).toBe(403);
    expect(patchB.body.error.code).toBe("FORBIDDEN");

    const delB = await request(app)
      .delete(`/api/v1/children/${childId}`)
      .set("Authorization", `Bearer ${parentB.body.data.accessToken}`);
    expect(delB.status).toBe(403);
    expect(delB.body.error.code).toBe("FORBIDDEN");

    const ownerList = await request(app)
      .get("/api/v1/children")
      .set("Authorization", `Bearer ${owner.body.data.accessToken}`);
    expect(ownerList.status).toBe(403);
    expect(ownerList.body.error.code).toBe("FORBIDDEN");

    const ownerCreate = await request(app)
      .post("/api/v1/children")
      .set("Authorization", `Bearer ${owner.body.data.accessToken}`)
      .send({ fullName: "Anak Owner", level: "SD" });
    expect(ownerCreate.status).toBe(403);
    expect(ownerCreate.body.error.code).toBe("FORBIDDEN");

    const adminEmail = testEmail("real-admin");
    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: await bcrypt.hash("Password123!", 4),
        fullName: "Admin Platform",
        role: "PLATFORM_ADMIN",
      },
    });
    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: adminEmail,
      password: "Password123!",
    });
    const adminList = await request(app)
      .get("/api/v1/children")
      .set("Authorization", `Bearer ${adminLogin.body.data.accessToken}`);
    expect(adminList.status).toBe(403);
    expect(adminList.body.error.code).toBe("FORBIDDEN");

    const tutorEmail = testEmail("real-tutor");
    const tutorUser = await prisma.user.create({
      data: {
        email: tutorEmail,
        passwordHash: await bcrypt.hash("Password123!", 4),
        fullName: "Tutor Biasa",
        role: "TUTOR",
      },
    });
    await prisma.tutor.create({
      data: {
        providerId: owner.body.data.user.providerId,
        userId: tutorUser.id,
        displayName: "Tutor Biasa",
        isOwnerTutor: false,
      },
    });
    const tutorLogin = await request(app).post("/api/v1/auth/login").send({
      email: tutorEmail,
      password: "Password123!",
    });
    const tutorList = await request(app)
      .get("/api/v1/children")
      .set("Authorization", `Bearer ${tutorLogin.body.data.accessToken}`);
    expect(tutorList.status).toBe(403);
    expect(tutorList.body.error.code).toBe("FORBIDDEN");
  });
});
