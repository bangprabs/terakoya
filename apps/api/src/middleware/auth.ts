import type { Request, RequestHandler } from "express";
import { USER_ROLES, type UserRole } from "@terakoya/shared";
import { verifyAccessToken } from "../lib/jwt";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/response";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  providerId?: string | null;
  tutorId?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export interface UserWithRelations {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  ownedProvider: { id: string } | null;
  tutorProfile: { id: string; providerId: string; isActive: boolean } | null;
}

function isUserRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}

export function toAuthUser(user: UserWithRelations): AuthUser {
  if (!isUserRole(user.role)) {
    throw new AppError("UNAUTHORIZED", "Peran akun tidak valid.", 401);
  }
  const activeTutor = user.tutorProfile?.isActive ? user.tutorProfile : null;
  let providerId: string | null = null;
  if (user.role === "PROVIDER_OWNER") {
    providerId = user.ownedProvider?.id ?? activeTutor?.providerId ?? null;
  } else if (user.role === "TUTOR") {
    providerId = activeTutor?.providerId ?? null;
  }

  return {
    id: user.id,
    email: user.email,
    name: user.fullName,
    role: user.role,
    providerId,
    tutorId: activeTutor?.id ?? null,
  };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

async function resolveAuthUser(userId: string): Promise<AuthUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      ownedProvider: { select: { id: true } },
      tutorProfile: { select: { id: true, providerId: true, isActive: true } },
    },
  });
  if (!user || !user.isActive) {
    return null;
  }
  return toAuthUser(user);
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next(
        new AppError("UNAUTHORIZED", "Autentikasi diperlukan.", 401)
      );
    }

    const payload = verifyAccessToken(token);
    const authUser = await resolveAuthUser(payload.sub);
    if (!authUser) {
      return next(
        new AppError(
          "UNAUTHORIZED",
          "Sesi tidak valid atau akun tidak aktif.",
          401
        )
      );
    }

    req.user = authUser;
    return next();
  } catch (err) {
    return next(err);
  }
};

export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    return next();
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return next();
  }

  try {
    const authUser = await resolveAuthUser(payload.sub);
    if (authUser) {
      req.user = authUser;
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      return next(
        new AppError("UNAUTHORIZED", "Autentikasi diperlukan.", 401)
      );
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          "FORBIDDEN",
          "Anda tidak memiliki akses ke sumber daya ini.",
          403
        )
      );
    }
    return next();
  };
}
