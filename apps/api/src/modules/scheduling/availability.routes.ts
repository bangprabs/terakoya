import { Router } from "express";
import {
  tutorAvailabilityUpdateSchema,
  tutorBlackoutCreateSchema,
} from "@terakoya/shared";
import { prisma } from "../../lib/prisma";
import { AppError, ok } from "../../lib/response";
import {
  requireAuth,
  requireRole,
  type AuthUser,
} from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { normalizeBlackoutDate } from "./scheduling.service";

async function assertCanManageTutorSchedule(user: AuthUser, tutorId: string) {
  const tutor = await prisma.tutor.findUnique({
    where: { id: tutorId },
    select: {
      id: true,
      userId: true,
      canManageAvailability: true,
      provider: {
        select: { ownerId: true },
      },
    },
  });

  if (!tutor) {
    throw new AppError("TUTOR_NOT_FOUND", "Data tutor tidak ditemukan.", 404);
  }

  if (user.role === "PROVIDER_OWNER") {
    if (tutor.provider.ownerId !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "Anda tidak memiliki akses ke jadwal tutor ini.",
        403
      );
    }
    return tutor;
  }

  if (user.role === "TUTOR") {
    if (tutor.userId !== user.id || !tutor.canManageAvailability) {
      throw new AppError(
        "FORBIDDEN",
        "Anda tidak memiliki izin untuk mengelola ketersediaan jadwal ini.",
        403
      );
    }
    return tutor;
  }

  throw new AppError(
    "FORBIDDEN",
    "Anda tidak memiliki akses ke jadwal tutor ini.",
    403
  );
}

export const tutorAvailabilityRouter = Router();

tutorAvailabilityRouter.use(
  requireAuth,
  requireRole("PROVIDER_OWNER", "TUTOR")
);

tutorAvailabilityRouter.get("/:tutorId/availability", async (req, res) => {
  const tutorId = String(req.params.tutorId);
  await assertCanManageTutorSchedule(req.user!, tutorId);

  const slots = await prisma.tutorAvailability.findMany({
    where: { tutorId },
    orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    select: {
      id: true,
      tutorId: true,
      dayOfWeek: true,
      startMinute: true,
      endMinute: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return ok(res, slots, 200);
});

tutorAvailabilityRouter.put(
  "/:tutorId/availability",
  validateBody(tutorAvailabilityUpdateSchema),
  async (req, res) => {
    const tutorId = String(req.params.tutorId);
    await assertCanManageTutorSchedule(req.user!, tutorId);

    const { slots } = req.body as {
      slots: Array<{
        dayOfWeek: number;
        startMinute: number;
        endMinute: number;
        isActive: boolean;
      }>;
    };

    const updated = await prisma.$transaction(async (tx) => {
      await tx.tutorAvailability.deleteMany({ where: { tutorId } });
      if (slots.length > 0) {
        await tx.tutorAvailability.createMany({
          data: slots.map((slot) => ({
            tutorId,
            dayOfWeek: slot.dayOfWeek,
            startMinute: slot.startMinute,
            endMinute: slot.endMinute,
            isActive: slot.isActive,
          })),
        });
      }
      return tx.tutorAvailability.findMany({
        where: { tutorId },
        orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
        select: {
          id: true,
          tutorId: true,
          dayOfWeek: true,
          startMinute: true,
          endMinute: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    });

    return ok(res, updated, 200);
  }
);

tutorAvailabilityRouter.get("/:tutorId/blackouts", async (req, res) => {
  const tutorId = String(req.params.tutorId);
  await assertCanManageTutorSchedule(req.user!, tutorId);

  const blackouts = await prisma.tutorBlackoutDate.findMany({
    where: { tutorId },
    orderBy: { date: "asc" },
    select: {
      id: true,
      tutorId: true,
      date: true,
      reason: true,
      createdAt: true,
    },
  });

  return ok(res, blackouts, 200);
});

tutorAvailabilityRouter.post(
  "/:tutorId/blackouts",
  validateBody(tutorBlackoutCreateSchema),
  async (req, res) => {
    const tutorId = String(req.params.tutorId);
    await assertCanManageTutorSchedule(req.user!, tutorId);

    const normalizedDate = normalizeBlackoutDate(req.body.date);
    const existing = await prisma.tutorBlackoutDate.findFirst({
      where: { tutorId, date: normalizedDate },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(
        "BLACKOUT_EXISTS",
        "Tanggal libur tersebut sudah terdaftar.",
        409
      );
    }

    const blackout = await prisma.tutorBlackoutDate.create({
      data: {
        tutorId,
        date: normalizedDate,
        reason: req.body.reason ?? null,
      },
      select: {
        id: true,
        tutorId: true,
        date: true,
        reason: true,
        createdAt: true,
      },
    });

    return ok(res, blackout, 201);
  }
);

tutorAvailabilityRouter.delete(
  "/:tutorId/blackouts/:blackoutId",
  async (req, res) => {
    const tutorId = String(req.params.tutorId);
    const blackoutId = String(req.params.blackoutId);
    await assertCanManageTutorSchedule(req.user!, tutorId);

    const blackout = await prisma.tutorBlackoutDate.findFirst({
      where: { id: blackoutId, tutorId },
      select: { id: true },
    });
    if (!blackout) {
      throw new AppError(
        "BLACKOUT_NOT_FOUND",
        "Tanggal libur tidak ditemukan.",
        404
      );
    }

    await prisma.tutorBlackoutDate.delete({ where: { id: blackout.id } });
    return ok(res, { id: blackout.id, deleted: true }, 200);
  }
);
