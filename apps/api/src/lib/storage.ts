import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { env } from "../config/env";
import { AppError } from "./response";

export const ALLOWED_UPLOAD_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type AllowedUploadMime = (typeof ALLOWED_UPLOAD_MIMES)[number];

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const MIME_TO_EXT: Record<AllowedUploadMime, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

export interface UploadMeta {
  mimetype: string;
  size: number;
}

export interface UploadFileInput extends UploadMeta {
  originalname: string;
  buffer: Buffer;
}

export interface StoredFileResult {
  key: string;
  url: string;
  mimetype: AllowedUploadMime;
  size: number;
  originalName: string;
}

export interface StorageService {
  validateUpload(file: UploadMeta): void;
  resolveSafePath(relativeKey: string): string;
  saveFile(file: UploadFileInput, folder?: string): Promise<StoredFileResult>;
  deleteFile(key: string): Promise<void>;
}

function sanitizeFolder(folder: string): string {
  const cleaned = folder
    .replace(/\\/g, "/")
    .split("/")
    .map((segment) => segment.replace(/[^a-zA-Z0-9_-]/g, ""))
    .filter(Boolean);
  return cleaned.length > 0 ? cleaned.join("/") : "general";
}

export class LocalDiskStorage implements StorageService {
  private readonly baseDir: string;

  constructor(uploadDir: string) {
    this.baseDir = path.resolve(uploadDir);
  }

  validateUpload(file: UploadMeta): void {
    const allowed = ALLOWED_UPLOAD_MIMES as readonly string[];
    if (!allowed.includes(file.mimetype)) {
      throw new AppError(
        "INVALID_FILE",
        `Tipe file tidak diizinkan (${file.mimetype}). Gunakan JPG, PNG, WEBP, atau PDF.`,
        400
      );
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      throw new AppError(
        "INVALID_FILE",
        "Ukuran file harus antara 1 byte hingga maksimal 5 MB.",
        400
      );
    }
  }

  resolveSafePath(relativeKey: string): string {
    if (!relativeKey || relativeKey.includes("\0")) {
      throw new AppError("INVALID_FILE", "Path file tidak valid.", 400);
    }
    const resolved = path.resolve(this.baseDir, relativeKey);
    const basePrefix = this.baseDir.endsWith(path.sep)
      ? this.baseDir
      : `${this.baseDir}${path.sep}`;
    if (!resolved.startsWith(basePrefix)) {
      throw new AppError("INVALID_FILE", "Path file tidak valid.", 400);
    }
    return resolved;
  }

  async saveFile(
    file: UploadFileInput,
    folder = "general"
  ): Promise<StoredFileResult> {
    this.validateUpload({ mimetype: file.mimetype, size: file.size });
    if (file.buffer.length !== file.size) {
      this.validateUpload({
        mimetype: file.mimetype,
        size: file.buffer.length,
      });
    }

    const mime = file.mimetype as AllowedUploadMime;
    const safeFolder = sanitizeFolder(folder);
    const filename = `${crypto.randomUUID()}${MIME_TO_EXT[mime]}`;
    const key = `${safeFolder}/${filename}`;
    const targetPath = this.resolveSafePath(key);

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, file.buffer);

    return {
      key,
      url: `/uploads/${key}`,
      mimetype: mime,
      size: file.buffer.length,
      originalName: path.basename(file.originalname),
    };
  }

  async deleteFile(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fs.unlink(targetPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
  }
}

export const storageService: StorageService = new LocalDiskStorage(
  env.UPLOAD_DIR
);
