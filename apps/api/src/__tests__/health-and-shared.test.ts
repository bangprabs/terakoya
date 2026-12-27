import { describe, expect, it } from "vitest";
import request from "supertest";
import {
  DAY_NAMES_ID,
  formatIdr,
  formatIndonesianDate,
} from "@terakoya/shared";
import { createApp } from "../app";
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
