import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import {
  DAY_NAMES_ID,
  formatIdr,
  formatIndonesianDate,
} from "@terakoya/shared";
import { createApp } from "../app";
import { env, parseEnv } from "../config/env";
import { AppError } from "../lib/response";
import {
  ALLOWED_UPLOAD_MIMES,
  MAX_UPLOAD_BYTES,
  storageService,
} from "../lib/storage";

describe("shared formatting helpers", () => {
  it("formats IDR amounts with ASCII space and optional free label", () => {
    expect(formatIdr(150000)).toBe("Rp 150.000");
    expect(formatIdr(0, { freeLabel: true })).toBe("Gratis");
    expect(formatIdr(0)).toBe("Rp 0");
    expect(formatIdr(-50000)).toBe("-Rp 50.000");
  });

  it("formats Indonesian dates in Asia/Jakarta and exposes day names", () => {
    expect(formatIndonesianDate("2026-12-27T02:00:00.000Z")).toBe(
      "27 Desember 2026"
    );
    expect(DAY_NAMES_ID).toEqual([
      "Minggu",
      "Senin",
      "Selasa",
      "Rabu",
      "Kamis",
      "Jumat",
      "Sabtu",
    ]);
  });
});

describe("API foundation endpoints", () => {
  it("GET /api/v1/health returns connected database status", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        status: "ok",
        database: "connected",
      },
    });
  });

  it("GET /api/v1/does-not-exist returns 404 standard error envelope", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});

describe("StorageService upload validation", () => {
  it("allows allowlisted MIME types within max upload size", () => {
    expect(MAX_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
    expect(ALLOWED_UPLOAD_MIMES).toEqual([
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ]);
    expect(() =>
      storageService.validateUpload({ mimetype: "image/png", size: 1024 })
    ).not.toThrow();
  });

  it("rejects disallowed MIME types with AppError INVALID_FILE (400)", () => {
    try {
      storageService.validateUpload({ mimetype: "text/html", size: 100 });
      expect.unreachable("Expected validateUpload to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("INVALID_FILE");
      expect((err as AppError).statusCode).toBe(400);
    }
  });

  it("rejects oversized files (>5MB) with AppError INVALID_FILE (400)", () => {
    try {
      storageService.validateUpload({
        mimetype: "image/jpeg",
        size: 6 * 1024 * 1024,
      });
      expect.unreachable("Expected validateUpload to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("INVALID_FILE");
      expect((err as AppError).statusCode).toBe(400);
    }
  });
});

describe("environment config security", () => {
  it("fails fast in production when required secrets are missing", () => {
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow(
      /JWT_ACCESS_SECRET[\s\S]*JWT_REFRESH_SECRET[\s\S]*SANDBOX_WEBHOOK_SECRET/
    );
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        JWT_ACCESS_SECRET: "a".repeat(24),
        JWT_REFRESH_SECRET: "b".repeat(24),
      })
    ).toThrow(/SANDBOX_WEBHOOK_SECRET/);
  });

  it("succeeds in production when all required secrets are provided", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: "a".repeat(24),
      JWT_REFRESH_SECRET: "b".repeat(24),
      SANDBOX_WEBHOOK_SECRET: "c".repeat(24),
    });
    expect(parsed.JWT_ACCESS_SECRET).toBe("a".repeat(24));
    expect(parsed.JWT_REFRESH_SECRET).toBe("b".repeat(24));
    expect(parsed.SANDBOX_WEBHOOK_SECRET).toBe("c".repeat(24));
  });

  it("uses development defaults outside production", () => {
    const parsed = parseEnv({ NODE_ENV: "development" });
    expect(parsed.JWT_ACCESS_SECRET.length).toBeGreaterThanOrEqual(16);
    expect(parsed.JWT_REFRESH_SECRET.length).toBeGreaterThanOrEqual(16);
    expect(parsed.SANDBOX_WEBHOOK_SECRET.length).toBeGreaterThanOrEqual(16);
  });
});

describe("static uploads exposure", () => {
  const token = crypto.randomUUID();
  const providerFile = path.resolve(
    env.UPLOAD_DIR,
    "providers",
    `test-${token}.txt`
  );
  const verificationFile = path.resolve(
    env.UPLOAD_DIR,
    "verification",
    `test-${token}.txt`
  );

  beforeAll(async () => {
    await fs.mkdir(path.dirname(providerFile), { recursive: true });
    await fs.mkdir(path.dirname(verificationFile), { recursive: true });
    await fs.writeFile(providerFile, "public-provider-asset");
    await fs.writeFile(verificationFile, "private-ktp-doc");
  });

  afterAll(async () => {
    await fs.rm(providerFile, { force: true });
    await fs.rm(verificationFile, { force: true });
  });

  it("serves files under /uploads/providers publicly", async () => {
    const app = createApp();
    const res = await request(app).get(`/uploads/providers/test-${token}.txt`);

    expect(res.status).toBe(200);
    expect(res.text).toBe("public-provider-asset");
  });

  it("does not serve files under /uploads/verification publicly", async () => {
    const app = createApp();
    const res = await request(app).get(
      `/uploads/verification/test-${token}.txt`
    );

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
