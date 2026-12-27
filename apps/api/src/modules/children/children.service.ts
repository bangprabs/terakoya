import { Prisma } from "@prisma/client";
import type { ChildCreateInput, ChildUpdateInput } from "@terakoya/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";

function parseBirthDate(value?: string): Date | undefined {
  if (value === undefined) {
    return undefined;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Tanggal lahir tidak valid.",
        400
      );
    }
    return parsed;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError("VALIDATION_ERROR", "Tanggal lahir tidak valid.", 400);
  }
  return parsed;
}

export async function listChildren(parentId: string) {
  return prisma.child.findMany({
    where: { parentId },
    orderBy: { createdAt: "asc" },
  });
}

export async function createChild(parentId: string, input: ChildCreateInput) {
  return prisma.child.create({
    data: {
      parentId,
      fullName: input.fullName,
      birthDate: parseBirthDate(input.birthDate) ?? null,
      level: input.level,
      schoolName: input.schoolName || null,
      notes: input.notes || null,
    },
  });
}

export async function updateChild(
  parentId: string,
  childId: string,
  input: ChildUpdateInput
) {
  const existing = await prisma.child.findUnique({
    where: { id: childId },
  });
  if (!existing) {
    throw new AppError("CHILD_NOT_FOUND", "Data anak tidak ditemukan.", 404);
  }
  if (existing.parentId !== parentId) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses ke data anak ini.",
      403
    );
  }

  const data: Prisma.ChildUpdateInput = {};
  if (input.fullName !== undefined) {
    data.fullName = input.fullName;
  }
  if (input.birthDate !== undefined) {
    data.birthDate = parseBirthDate(input.birthDate);
  }
  if (input.level !== undefined) {
    data.level = input.level;
  }
  if (input.schoolName !== undefined) {
    data.schoolName = input.schoolName || null;
  }
  if (input.notes !== undefined) {
    data.notes = input.notes || null;
  }

  if (Object.keys(data).length === 0) {
    return existing;
  }

  return prisma.child.update({
    where: { id: childId },
    data,
  });
}

export async function deleteChild(parentId: string, childId: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.child.findUnique({
        where: { id: childId },
        select: { id: true, parentId: true },
      });
      if (!existing) {
        throw new AppError(
          "CHILD_NOT_FOUND",
          "Data anak tidak ditemukan.",
          404
        );
      }
      if (existing.parentId !== parentId) {
        throw new AppError(
          "FORBIDDEN",
          "Anda tidak memiliki akses ke data anak ini.",
          403
        );
      }

      const activeEnrollments = await tx.enrollment.count({
        where: {
          childId,
          status: { in: ["ACTIVE", "PENDING_PAYMENT"] },
        },
      });
      if (activeEnrollments > 0) {
        throw new AppError(
          "CHILD_HAS_ACTIVE_ENROLLMENTS",
          "Data anak tidak dapat dihapus karena masih memiliki pendaftaran aktif atau menunggu pembayaran.",
          409
        );
      }

      await tx.child.delete({ where: { id: childId } });
      return { deleted: true, id: childId };
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2003"
    ) {
      throw new AppError(
        "CHILD_HAS_ENROLLMENT_HISTORY",
        "Data anak tidak dapat dihapus karena masih memiliki riwayat pendaftaran.",
        409
      );
    }
    throw err;
  }
}
