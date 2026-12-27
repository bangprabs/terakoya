import type { Prisma } from "@prisma/client";
import type {
  PackageOptionInput,
  ProgramCreateInput,
  ProgramUpdateInput,
} from "@terakoya/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";
import {
  ensureRollingGroupSessions,
  schedulingService,
} from "../scheduling/scheduling.service";

const programSelect = {
  id: true,
  providerId: true,
  tutorId: true,
  subjectId: true,
  title: true,
  description: true,
  syllabus: true,
  level: true,
  type: true,
  maxStudents: true,
  durationMinutes: true,
  packagePrice: true,
  sessionsPerPackage: true,
  trialEnabled: true,
  trialPrice: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  subject: {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  },
  tutor: {
    select: {
      id: true,
      displayName: true,
      isOwnerTutor: true,
      isActive: true,
    },
  },
  scheduleRules: {
    orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    select: {
      id: true,
      dayOfWeek: true,
      startMinute: true,
      endMinute: true,
    },
  },
  packageOptions: {
    orderBy: [{ sessionCount: "asc" }, { price: "asc" }],
    select: {
      id: true,
      label: true,
      sessionCount: true,
      price: true,
      isActive: true,
    },
  },
} satisfies Prisma.ProgramSelect;

async function cleanupFutureUnbookedGroupSessions(
  tx: Prisma.TransactionClient,
  programId: string
): Promise<void> {
  await tx.classSession.deleteMany({
    where: {
      programId,
      status: "SCHEDULED",
      startAt: { gt: new Date() },
      attendanceReports: { none: {} },
      trialEnrollments: { none: {} },
    },
  });
}

async function getOwnedProviderIdOrThrow(ownerId: string): Promise<string> {
  const provider = await prisma.provider.findUnique({
    where: { ownerId },
    select: { id: true },
  });
  if (!provider) {
    throw new AppError(
      "PROVIDER_NOT_FOUND",
      "Profil penyedia les tidak ditemukan.",
      404
    );
  }
  return provider.id;
}

async function assertValidTutorForProvider(
  providerId: string,
  tutorId: string
): Promise<{ id: string }> {
  const tutor = await prisma.tutor.findUnique({
    where: { id: tutorId },
    select: { id: true, providerId: true, isActive: true },
  });
  if (!tutor) {
    throw new AppError("TUTOR_NOT_FOUND", "Data tutor tidak ditemukan.", 404);
  }
  if (tutor.providerId !== providerId) {
    throw new AppError(
      "FORBIDDEN",
      "Tutor tersebut bukan bagian dari penyedia les Anda.",
      403
    );
  }
  if (!tutor.isActive) {
    throw new AppError(
      "TUTOR_INACTIVE",
      "Tutor tidak aktif dan tidak dapat ditugaskan ke program.",
      400
    );
  }
  return { id: tutor.id };
}

async function assertActiveSubject(subjectId: string): Promise<void> {
  const subject = await prisma.subject.findUnique({
    where: { id: subjectId },
    select: { id: true, isActive: true },
  });
  if (!subject || !subject.isActive) {
    throw new AppError(
      "SUBJECT_NOT_FOUND",
      "Mata pelajaran tidak ditemukan atau tidak aktif.",
      404
    );
  }
}

function summarizePackageOptions(options: PackageOptionInput[]): {
  minPrice: number;
  minSessionCount: number;
} {
  const active = options.filter((o) => o.isActive !== false);
  const sorted = [...active].sort(
    (a, b) => a.sessionCount - b.sessionCount || a.price - b.price
  );
  const minPrice = Math.min(...active.map((o) => o.price));
  return {
    minPrice,
    minSessionCount: sorted[0].sessionCount,
  };
}

export async function listProviderPrograms(ownerId: string) {
  const providerId = await getOwnedProviderIdOrThrow(ownerId);
  return prisma.program.findMany({
    where: { providerId },
    orderBy: { createdAt: "desc" },
    select: programSelect,
  });
}

export async function createProviderProgram(
  ownerId: string,
  input: ProgramCreateInput
) {
  const providerId = await getOwnedProviderIdOrThrow(ownerId);
  await Promise.all([
    assertValidTutorForProvider(providerId, input.tutorId),
    assertActiveSubject(input.subjectId),
  ]);

  if (input.type === "GROUP") {
    const rules = input.scheduleRules!;
    const derivedDuration =
      input.durationMinutes ?? rules[0].endMinute - rules[0].startMinute;
    const trialPrice = input.trialEnabled ? input.trialPrice : 0;

    return prisma.$transaction(async (tx) => {
      if (input.isActive !== false) {
        await schedulingService.assertNoTutorRuleConflict(
          tx,
          input.tutorId,
          rules
        );
      }

      const created = await tx.program.create({
        data: {
          providerId,
          tutorId: input.tutorId,
          subjectId: input.subjectId,
          title: input.title,
          description: input.description ?? null,
          syllabus: input.syllabus ?? null,
          level: input.level,
          type: "GROUP",
          maxStudents: input.maxStudents!,
          durationMinutes: derivedDuration,
          packagePrice: input.packagePrice!,
          sessionsPerPackage: input.sessionsPerPackage ?? 8,
          trialEnabled: input.trialEnabled,
          trialPrice,
          isActive: input.isActive,
          scheduleRules: {
            create: rules.map((r) => ({
              dayOfWeek: r.dayOfWeek,
              startMinute: r.startMinute,
              endMinute: r.endMinute,
            })),
          },
        },
        select: { id: true },
      });

      await ensureRollingGroupSessions(tx, created.id, 8);

      return tx.program.findUniqueOrThrow({
        where: { id: created.id },
        select: programSelect,
      });
    });
  }

  const options = input.packageOptions!;
  const summary = summarizePackageOptions(options);
  const trialPrice = input.trialEnabled ? input.trialPrice : 0;

  return prisma.$transaction(async (tx) => {
    const created = await tx.program.create({
      data: {
        providerId,
        tutorId: input.tutorId,
        subjectId: input.subjectId,
        title: input.title,
        description: input.description ?? null,
        syllabus: input.syllabus ?? null,
        level: input.level,
        type: "PRIVATE",
        maxStudents: 1,
        durationMinutes: input.durationMinutes ?? 60,
        packagePrice: input.packagePrice ?? summary.minPrice,
        sessionsPerPackage: input.sessionsPerPackage ?? summary.minSessionCount,
        trialEnabled: input.trialEnabled,
        trialPrice,
        isActive: input.isActive,
        packageOptions: {
          create: options.map((opt) => ({
            label: opt.label,
            sessionCount: opt.sessionCount,
            price: opt.price,
            isActive: opt.isActive ?? true,
          })),
        },
      },
      select: programSelect,
    });

    return created;
  });
}

export async function updateProviderProgram(
  ownerId: string,
  programId: string,
  input: ProgramUpdateInput
) {
  const providerId = await getOwnedProviderIdOrThrow(ownerId);
  const existing = await prisma.program.findUnique({
    where: { id: programId },
    include: {
      scheduleRules: {
        select: { id: true, dayOfWeek: true, startMinute: true, endMinute: true },
      },
      packageOptions: {
        select: { id: true, isActive: true },
      },
    },
  });

  if (!existing) {
    throw new AppError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
  }
  if (existing.providerId !== providerId) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses untuk mengubah program ini.",
      403
    );
  }

  if (input.tutorId !== undefined && input.tutorId !== existing.tutorId) {
    await assertValidTutorForProvider(providerId, input.tutorId);
  }
  if (input.subjectId !== undefined && input.subjectId !== existing.subjectId) {
    await assertActiveSubject(input.subjectId);
  }

  if (existing.type === "GROUP" && input.packageOptions !== undefined) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Program grup tidak menggunakan daftar pilihan paket privat.",
      400
    );
  }
  if (existing.type === "PRIVATE" && input.scheduleRules !== undefined) {
    if (input.scheduleRules.length > 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Program privat tidak menggunakan jadwal kelas grup tetap.",
        400
      );
    }
  }
  if (existing.type === "GROUP" && input.scheduleRules !== undefined) {
    if (input.scheduleRules.length === 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Program grup wajib memiliki minimal 1 jadwal mingguan.",
        400
      );
    }
  }
  if (existing.type === "PRIVATE" && input.packageOptions !== undefined) {
    const activeCount = input.packageOptions.filter(
      (opt) => opt.isActive !== false
    ).length;
    if (activeCount === 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Program privat wajib memiliki minimal 1 pilihan paket aktif.",
        400
      );
    }
  }

  const nextTutorId = input.tutorId ?? existing.tutorId;
  const nextIsActive = input.isActive ?? existing.isActive;
  const nextTrialEnabled = input.trialEnabled ?? existing.trialEnabled;
  const nextRules =
    existing.type === "GROUP"
      ? (input.scheduleRules ??
        existing.scheduleRules.map((r) => ({
          dayOfWeek: r.dayOfWeek,
          startMinute: r.startMinute,
          endMinute: r.endMinute,
        })))
      : [];

  return prisma.$transaction(async (tx) => {
    const shouldCheckGroupRules =
      existing.type === "GROUP" &&
      nextIsActive &&
      (input.scheduleRules !== undefined ||
        (input.tutorId !== undefined && input.tutorId !== existing.tutorId) ||
        (!existing.isActive && nextIsActive));

    if (shouldCheckGroupRules) {
      await schedulingService.assertNoTutorRuleConflict(
        tx,
        nextTutorId,
        nextRules,
        existing.id
      );
    }

    const data: Prisma.ProgramUpdateInput = {};
    if (input.tutorId !== undefined) data.tutor = { connect: { id: input.tutorId } };
    if (input.subjectId !== undefined)
      data.subject = { connect: { id: input.subjectId } };
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.syllabus !== undefined) data.syllabus = input.syllabus;
    if (input.level !== undefined) data.level = input.level;
    if (input.durationMinutes !== undefined)
      data.durationMinutes = input.durationMinutes;
    if (input.packagePrice !== undefined) data.packagePrice = input.packagePrice;
    if (input.sessionsPerPackage !== undefined)
      data.sessionsPerPackage = input.sessionsPerPackage;
    if (input.trialEnabled !== undefined) data.trialEnabled = input.trialEnabled;
    if (input.trialPrice !== undefined || input.trialEnabled === false) {
      data.trialPrice = nextTrialEnabled
        ? (input.trialPrice ?? existing.trialPrice)
        : 0;
    }
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (existing.type === "GROUP" && input.maxStudents !== undefined) {
      data.maxStudents = input.maxStudents;
    }

    if (existing.type === "PRIVATE" && input.packageOptions !== undefined) {
      const existingOptionIds = new Set(existing.packageOptions.map((o) => o.id));
      const keptIds = new Set<string>();

      for (const opt of input.packageOptions) {
        if (opt.id && existingOptionIds.has(opt.id)) {
          keptIds.add(opt.id);
          await tx.programPackageOption.update({
            where: { id: opt.id },
            data: {
              label: opt.label,
              sessionCount: opt.sessionCount,
              price: opt.price,
              isActive: opt.isActive ?? true,
            },
          });
        } else if (opt.id) {
          throw new AppError(
            "PACKAGE_OPTION_NOT_FOUND",
            "Opsi paket tidak ditemukan pada program ini.",
            404
          );
        } else {
          await tx.programPackageOption.create({
            data: {
              programId: existing.id,
              label: opt.label,
              sessionCount: opt.sessionCount,
              price: opt.price,
              isActive: opt.isActive ?? true,
            },
          });
        }
      }

      const toDeactivate = existing.packageOptions
        .filter((o) => o.isActive && !keptIds.has(o.id))
        .map((o) => o.id);
      if (toDeactivate.length > 0) {
        await tx.programPackageOption.updateMany({
          where: { id: { in: toDeactivate } },
          data: { isActive: false },
        });
      }

      const summary = summarizePackageOptions(input.packageOptions);
      if (input.packagePrice === undefined) {
        data.packagePrice = summary.minPrice;
      }
      if (input.sessionsPerPackage === undefined) {
        data.sessionsPerPackage = summary.minSessionCount;
      }
    }

    if (Object.keys(data).length > 0) {
      await tx.program.update({
        where: { id: existing.id },
        data,
      });
    }

    if (
      existing.type === "GROUP" &&
      input.tutorId !== undefined &&
      input.tutorId !== existing.tutorId
    ) {
      await tx.classSession.updateMany({
        where: {
          programId: existing.id,
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
          startAt: { gt: new Date() },
        },
        data: { tutorId: input.tutorId },
      });
    }

    if (existing.type === "GROUP" && input.scheduleRules !== undefined) {
      await tx.programScheduleRule.deleteMany({
        where: { programId: existing.id },
      });
      await tx.programScheduleRule.createMany({
        data: input.scheduleRules.map((r) => ({
          programId: existing.id,
          dayOfWeek: r.dayOfWeek,
          startMinute: r.startMinute,
          endMinute: r.endMinute,
        })),
      });
    }

    const deactivatingGroup =
      existing.type === "GROUP" && existing.isActive && !nextIsActive;
    if (
      existing.type === "GROUP" &&
      (input.scheduleRules !== undefined || deactivatingGroup)
    ) {
      const activeEnrollmentsCount = await tx.enrollment.count({
        where: {
          programId: existing.id,
          status: { in: ["ACTIVE", "PENDING_PAYMENT"] },
        },
      });
      if (activeEnrollmentsCount === 0) {
        await cleanupFutureUnbookedGroupSessions(tx, existing.id);
      }
    }

    if (
      existing.type === "GROUP" &&
      nextIsActive &&
      (input.scheduleRules !== undefined ||
        (!existing.isActive && nextIsActive))
    ) {
      await ensureRollingGroupSessions(tx, existing.id, 8);
    }

    return tx.program.findUniqueOrThrow({
      where: { id: existing.id },
      select: programSelect,
    });
  });
}

export async function deleteProviderProgram(
  ownerId: string,
  programId: string
) {
  const providerId = await getOwnedProviderIdOrThrow(ownerId);
  const existing = await prisma.program.findUnique({
    where: { id: programId },
    select: { id: true, providerId: true, type: true, isActive: true },
  });

  if (!existing) {
    throw new AppError("PROGRAM_NOT_FOUND", "Program tidak ditemukan.", 404);
  }
  if (existing.providerId !== providerId) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses untuk menghapus program ini.",
      403
    );
  }

  return prisma.$transaction(async (tx) => {
    const activeEnrollmentsCount = await tx.enrollment.count({
      where: {
        programId: existing.id,
        status: { in: ["ACTIVE", "PENDING_PAYMENT"] },
      },
    });

    if (activeEnrollmentsCount > 0) {
      throw new AppError(
        "PROGRAM_HAS_ACTIVE_ENROLLMENTS",
        "Program tidak dapat dinonaktifkan karena masih memiliki pendaftaran aktif atau menunggu pembayaran.",
        409
      );
    }

    const updated = await tx.program.update({
      where: { id: existing.id },
      data: { isActive: false },
      select: { id: true, isActive: true },
    });

    if (existing.type === "GROUP") {
      await cleanupFutureUnbookedGroupSessions(tx, existing.id);
    }

    return updated;
  });
}
