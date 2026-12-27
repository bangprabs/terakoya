import crypto from "crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import type { LoginInput, RegisterInput } from "@terakoya/shared";
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../../lib/jwt";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";
import { toAuthUser, type AuthUser } from "../../middleware/auth";

const BCRYPT_COST = 10;

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function generateProviderSlug(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base || "penyedia"}-${suffix}`;
}

function signSessionTokens(authUser: AuthUser): {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
} {
  const accessToken = signAccessToken({
    sub: authUser.id,
    email: authUser.email,
    role: authUser.role,
    providerId: authUser.providerId ?? null,
    tutorId: authUser.tutorId ?? null,
  });
  const { token: refreshToken, expiresAt } = signRefreshToken(authUser.id);
  return { accessToken, refreshToken, expiresAt };
}

export async function registerUser(
  input: RegisterInput
): Promise<AuthSessionResult> {
  const email = normalizeEmail(input.email);
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    throw new AppError("EMAIL_TAKEN", "Email sudah terdaftar.", 409);
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: input.fullName.trim(),
          phone: input.phone?.trim() || null,
          role: input.role,
        },
      });

      let ownedProvider: { id: string } | null = null;
      let tutorProfile: { id: string; providerId: string; isActive: boolean } | null =
        null;

      if (input.role === "PROVIDER_OWNER") {
        const providerName = input.providerName?.trim() || user.fullName;
        const provider = await tx.provider.create({
          data: {
            ownerId: user.id,
            name: providerName,
            slug: generateProviderSlug(providerName),
            city: input.city?.trim() || "Belum diisi",
            district: input.district?.trim() || "Belum diisi",
            whatsappNumber: user.phone,
            verificationStatus: "UNVERIFIED",
            isPublished: false,
          },
          select: { id: true },
        });
        ownedProvider = provider;

        tutorProfile = await tx.tutor.create({
          data: {
            providerId: provider.id,
            userId: user.id,
            displayName: user.fullName,
            isOwnerTutor: true,
            canManageAvailability: true,
            isActive: true,
          },
          select: { id: true, providerId: true, isActive: true },
        });
      }

      const authUser = toAuthUser({
        ...user,
        ownedProvider,
        tutorProfile,
      });

      const { accessToken, refreshToken, expiresAt } =
        signSessionTokens(authUser);

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(refreshToken),
          expiresAt,
        },
      });

      return { accessToken, refreshToken, user: authUser };
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const target = Array.isArray(err.meta?.target)
        ? err.meta.target.join(",")
        : String(err.meta?.target ?? "");
      if (target.includes("email")) {
        throw new AppError("EMAIL_TAKEN", "Email sudah terdaftar.", 409);
      }
    }
    throw err;
  }
}

export async function loginUser(input: LoginInput): Promise<AuthSessionResult> {
  const email = normalizeEmail(input.email);
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      ownedProvider: { select: { id: true } },
      tutorProfile: { select: { id: true, providerId: true, isActive: true } },
    },
  });

  if (!user) {
    throw new AppError(
      "INVALID_CREDENTIALS",
      "Email atau kata sandi salah.",
      401
    );
  }

  const validPassword = await bcrypt.compare(input.password, user.passwordHash);
  if (!validPassword) {
    throw new AppError(
      "INVALID_CREDENTIALS",
      "Email atau kata sandi salah.",
      401
    );
  }

  if (!user.isActive) {
    throw new AppError("UNAUTHORIZED", "Akun tidak aktif.", 401);
  }

  const authUser = toAuthUser(user);
  const { accessToken, refreshToken, expiresAt } = signSessionTokens(authUser);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt,
    },
  });

  return { accessToken, refreshToken, user: authUser };
}

export async function refreshSession(
  refreshToken: string
): Promise<AuthSessionResult> {
  const payload = verifyRefreshToken(refreshToken);
  const tokenHash = hashToken(refreshToken);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            ownedProvider: { select: { id: true } },
            tutorProfile: {
              select: { id: true, providerId: true, isActive: true },
            },
          },
        },
      },
    });

    if (
      !existing ||
      existing.userId !== payload.sub ||
      existing.revokedAt !== null ||
      existing.expiresAt <= now ||
      !existing.user.isActive
    ) {
      throw new AppError(
        "UNAUTHORIZED",
        "Refresh token tidak valid atau sudah kedaluwarsa.",
        401
      );
    }

    const revoked = await tx.refreshToken.updateMany({
      where: {
        id: existing.id,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now },
    });

    if (revoked.count !== 1) {
      throw new AppError(
        "UNAUTHORIZED",
        "Refresh token sudah digunakan atau tidak berlaku.",
        401
      );
    }

    const authUser = toAuthUser(existing.user);
    const {
      accessToken: nextAccessToken,
      refreshToken: nextRefreshToken,
      expiresAt,
    } = signSessionTokens(authUser);

    await tx.refreshToken.create({
      data: {
        userId: existing.user.id,
        tokenHash: hashToken(nextRefreshToken),
        expiresAt,
      },
    });

    return {
      accessToken: nextAccessToken,
      refreshToken: nextRefreshToken,
      user: authUser,
    };
  });
}

export async function logoutSession(
  refreshToken: string
): Promise<{ loggedOut: true }> {
  await prisma.refreshToken.updateMany({
    where: {
      tokenHash: hashToken(refreshToken),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
  return { loggedOut: true };
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      role: true,
      isActive: true,
      ownedProvider: {
        select: {
          id: true,
          name: true,
          slug: true,
          city: true,
          district: true,
          verificationStatus: true,
          isPublished: true,
          avgRating: true,
          reviewCount: true,
        },
      },
      tutorProfile: {
        select: {
          id: true,
          providerId: true,
          displayName: true,
          isOwnerTutor: true,
          canManageAvailability: true,
          isActive: true,
          provider: {
            select: {
              id: true,
              name: true,
              slug: true,
              city: true,
              district: true,
              verificationStatus: true,
              isPublished: true,
              avgRating: true,
              reviewCount: true,
            },
          },
        },
      },
    },
  });

  if (!user || !user.isActive) {
    throw new AppError(
      "UNAUTHORIZED",
      "Sesi tidak valid atau akun tidak aktif.",
      401
    );
  }

  const authUser = toAuthUser(user);
  const tutor = user.tutorProfile
    ? {
        id: user.tutorProfile.id,
        providerId: user.tutorProfile.providerId,
        displayName: user.tutorProfile.displayName,
        isOwnerTutor: user.tutorProfile.isOwnerTutor,
        canManageAvailability: user.tutorProfile.canManageAvailability,
        isActive: user.tutorProfile.isActive,
      }
    : null;
  const provider =
    user.ownedProvider ??
    (user.role === "TUTOR" && user.tutorProfile?.isActive
      ? user.tutorProfile.provider
      : null);

  return {
    ...authUser,
    phone: user.phone,
    provider,
    tutor,
  };
}
