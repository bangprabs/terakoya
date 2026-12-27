import crypto from "crypto";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import type { UserRole } from "@terakoya/shared";
import { env } from "../config/env";
import { AppError } from "./response";

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  providerId?: string | null;
  tutorId?: string | null;
  type: "access";
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  type: "refresh";
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function signAccessToken(
  payload: Omit<AccessTokenPayload, "type">
): string {
  return jwt.sign({ ...payload, type: "access" }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function signRefreshToken(userId: string): {
  token: string;
  expiresAt: Date;
} {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    { sub: userId, jti, type: "refresh" },
    env.JWT_REFRESH_SECRET,
    {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
    }
  );
  const decoded = jwt.decode(token) as JwtPayload | null;
  if (!decoded?.exp) {
    throw new AppError(
      "TOKEN_SIGN_ERROR",
      "Gagal membuat masa berlaku refresh token.",
      500
    );
  }
  return {
    token,
    expiresAt: new Date(decoded.exp * 1000),
  };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload;
    if (
      payload.type !== "access" ||
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.role !== "string"
    ) {
      throw new AppError("UNAUTHORIZED", "Access token tidak valid.", 401);
    }
    return payload as AccessTokenPayload;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "UNAUTHORIZED",
      "Access token tidak valid atau sudah kedaluwarsa.",
      401
    );
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  try {
    const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as JwtPayload;
    if (
      payload.type !== "refresh" ||
      typeof payload.sub !== "string" ||
      typeof payload.jti !== "string"
    ) {
      throw new AppError("UNAUTHORIZED", "Refresh token tidak valid.", 401);
    }
    return payload as RefreshTokenPayload;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "UNAUTHORIZED",
      "Refresh token tidak valid atau sudah kedaluwarsa.",
      401
    );
  }
}
