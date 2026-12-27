import { createReadStream } from "fs";
import path from "path";
import { Router } from "express";
import multer from "multer";
import {
  providerProfileUpdateSchema,
  tutorCreateSchema,
  tutorUpdateSchema,
  verificationDocTypeSchema,
} from "@terakoya/shared";
import { AppError, ok } from "../../lib/response";
import { MAX_UPLOAD_BYTES } from "../../lib/storage";
import { requireAuth, requireRole } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import {
  addProviderPhoto,
  createProviderTutor,
  getProviderProfile,
  getVerificationDocumentForDownload,
  listProviderTutors,
  updateProviderProfile,
  updateProviderTutor,
  uploadVerificationDocument,
} from "./providers.service";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

function sanitizeDownloadFilename(name: string): string {
  const base = path.basename(name);
  return (
    base.replace(/[\r\n"\\]/g, "_").replace(/[^\x20-\x7E]/g, "_") || "dokumen"
  );
}

export const providerRouter = Router();

providerRouter.use(requireAuth, requireRole("PROVIDER_OWNER"));

providerRouter.get("/profile", async (req, res) => {
  const profile = await getProviderProfile(req.user!.id);
  return ok(res, profile, 200);
});

providerRouter.patch(
  "/profile",
  validateBody(providerProfileUpdateSchema),
  async (req, res) => {
    const profile = await updateProviderProfile(req.user!.id, req.body);
    return ok(res, profile, 200);
  }
);

providerRouter.post("/photos", upload.single("file"), async (req, res) => {
  if (!req.file) {
    throw new AppError("INVALID_FILE", "File foto wajib diunggah.", 400);
  }
  const result = await addProviderPhoto(req.user!.id, {
    originalname: req.file.originalname,
    mimetype: req.file.mimetype,
    size: req.file.size,
    buffer: req.file.buffer,
  });
  return ok(res, result, 201);
});

providerRouter.post(
  "/verification-documents",
  upload.single("file"),
  async (req, res) => {
    if (!req.file) {
      throw new AppError(
        "INVALID_FILE",
        "File dokumen verifikasi wajib diunggah.",
        400
      );
    }

    const rawDocType =
      typeof req.body?.documentType === "string" &&
      req.body.documentType.trim() !== ""
        ? req.body.documentType.trim().toUpperCase()
        : "IJAZAH";
    const parsedDocType = verificationDocTypeSchema.safeParse(rawDocType);
    if (!parsedDocType.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Tipe dokumen verifikasi tidak valid.",
        400,
        parsedDocType.error.issues
      );
    }

    const result = await uploadVerificationDocument(
      req.user!.id,
      {
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size,
        buffer: req.file.buffer,
      },
      parsedDocType.data
    );
    return ok(res, result, 201);
  }
);

providerRouter.get("/tutors", async (req, res) => {
  const tutors = await listProviderTutors(req.user!.id);
  return ok(res, tutors, 200);
});

providerRouter.post(
  "/tutors",
  validateBody(tutorCreateSchema),
  async (req, res) => {
    const tutor = await createProviderTutor(req.user!.id, req.body);
    return ok(res, tutor, 201);
  }
);

providerRouter.patch(
  "/tutors/:tutorId",
  validateBody(tutorUpdateSchema),
  async (req, res) => {
    const tutor = await updateProviderTutor(
      req.user!.id,
      String(req.params.tutorId),
      req.body
    );
    return ok(res, tutor, 200);
  }
);

export const verificationDocumentsRouter = Router();

verificationDocumentsRouter.get(
  "/:docId/file",
  requireAuth,
  requireRole("PROVIDER_OWNER", "PLATFORM_ADMIN"),
  async (req, res, next) => {
    const file = await getVerificationDocumentForDownload(
      String(req.params.docId),
      req.user!
    );
    const safeFilename = sanitizeDownloadFilename(file.originalName);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", String(file.sizeBytes));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${safeFilename}"`
    );
    const stream = createReadStream(file.filePath);
    stream.on("error", (err) => {
      if (!res.headersSent) {
        next(err);
      } else {
        res.destroy(err);
      }
    });
    res.on("close", () => {
      if (!stream.destroyed) {
        stream.destroy();
      }
    });
    stream.pipe(res);
  }
);
