import { Prisma } from "@prisma/client";
import type {
  AdminVerificationsQuery,
  PlatformSettingsUpdateInput,
  SubjectCreateInput,
  SubjectUpdateInput,
  VerificationDecisionInput,
} from "@terakoya/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";
import { notifyUser } from "../notifications/notifications.service";

export type DbClient = Prisma.TransactionClient | typeof prisma;

function slugifyName(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base || "mapel";
}

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

export async function getPlatformSettings(tx: DbClient = prisma) {
  const existing = await tx.platformSetting.findUnique({
    where: { id: "default" },
  });
  if (existing) {
    return existing;
  }

  return tx.platformSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      platformFeePercent: 5,
      invoiceExpiryHours: 24,
      manualVerificationHours: 48,
    },
  });
}

export async function updatePlatformSettings(
  input: PlatformSettingsUpdateInput
) {
  const current = await getPlatformSettings();
  const data: Prisma.PlatformSettingUpdateInput = {};

  if (input.platformFeePercent !== undefined) {
    data.platformFeePercent = input.platformFeePercent;
  }
  if (input.invoiceExpiryHours !== undefined) {
    data.invoiceExpiryHours = input.invoiceExpiryHours;
  }
  if (input.manualVerificationHours !== undefined) {
    data.manualVerificationHours = input.manualVerificationHours;
  }

  if (Object.keys(data).length === 0) {
    return current;
  }

  return prisma.platformSetting.update({
    where: { id: "default" },
    data,
  });
}

export async function listVerifications(query: AdminVerificationsQuery) {
  const where: Prisma.ProviderWhereInput =
    query.status === "ALL" ? {} : { verificationStatus: query.status };
  const skip = (query.page - 1) * query.limit;

  const [total, providers] = await Promise.all([
    prisma.provider.count({ where }),
    prisma.provider.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        city: true,
        district: true,
        educationBackground: true,
        verificationStatus: true,
        verifiedAt: true,
        verifiedById: true,
        rejectionReason: true,
        isPublished: true,
        createdAt: true,
        updatedAt: true,
        owner: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
          },
        },
        verificationDocuments: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            docType: true,
            fileUrl: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
          },
        },
      },
    }),
  ]);

  return {
    items: providers,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
    },
  };
}

export async function decideVerification(
  adminUserId: string,
  providerId: string,
  input: VerificationDecisionInput
) {
  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    select: {
      id: true,
      ownerId: true,
      name: true,
    },
  });

  if (!provider) {
    throw new AppError(
      "PROVIDER_NOT_FOUND",
      "Penyedia les tidak ditemukan.",
      404
    );
  }

  const trimmedReason = input.reason?.trim() || null;
  if (input.decision === "REJECT" && !trimmedReason) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Alasan penolakan wajib diisi.",
      400
    );
  }

  return prisma.$transaction(async (tx) => {
    const isApprove = input.decision === "APPROVE";

    const updated = await tx.provider.update({
      where: { id: provider.id },
      data: isApprove
        ? {
            verificationStatus: "VERIFIED",
            verifiedAt: new Date(),
            verifiedById: adminUserId,
            rejectionReason: null,
          }
        : {
            verificationStatus: "REJECTED",
            verifiedAt: null,
            verifiedById: adminUserId,
            rejectionReason: trimmedReason,
          },
      select: {
        id: true,
        name: true,
        slug: true,
        verificationStatus: true,
        verifiedAt: true,
        verifiedById: true,
        rejectionReason: true,
        updatedAt: true,
      },
    });

    await notifyUser(tx, {
      userId: provider.ownerId,
      type: "VERIFICATION_DECISION",
      title: isApprove
        ? "Verifikasi Penyedia Disetujui"
        : "Pengajuan Verifikasi Perlu Revisi",
      body: isApprove
        ? `Selamat! Penyedia les ${provider.name} telah diverifikasi dan kini menampilkan lencana Terverifikasi.`
        : `Pengajuan verifikasi ${provider.name} ditolak: ${trimmedReason}`,
      link: "/provider/profile#verifikasi",
    });

    return updated;
  });
}

export async function listAllSubjects() {
  return prisma.subject.findMany({
    orderBy: { name: "asc" },
  });
}

export async function listActiveSubjects() {
  return prisma.subject.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      isActive: true,
    },
  });
}

export async function createSubject(input: SubjectCreateInput) {
  const slug = input.slug?.trim().toLowerCase() || slugifyName(input.name);
  const existing = await prisma.subject.findFirst({
    where: {
      OR: [{ name: input.name }, { slug }],
    },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(
      "SUBJECT_ALREADY_EXISTS",
      "Mata pelajaran dengan nama atau slug tersebut sudah ada.",
      409
    );
  }

  try {
    return await prisma.subject.create({
      data: {
        name: input.name,
        slug,
        description: input.description ?? null,
        isActive: input.isActive ?? true,
      },
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError(
        "SUBJECT_ALREADY_EXISTS",
        "Mata pelajaran dengan nama atau slug tersebut sudah ada.",
        409
      );
    }
    throw err;
  }
}

export async function updateSubject(id: string, input: SubjectUpdateInput) {
  const existing = await prisma.subject.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(
      "SUBJECT_NOT_FOUND",
      "Mata pelajaran tidak ditemukan.",
      404
    );
  }

  const data: Prisma.SubjectUpdateInput = {};
  if (input.name !== undefined) {
    data.name = input.name;
  }
  if (input.slug !== undefined) {
    data.slug = input.slug;
  }
  if (input.description !== undefined) {
    data.description = input.description;
  }
  if (input.isActive !== undefined) {
    data.isActive = input.isActive;
  }

  if (Object.keys(data).length === 0) {
    return existing;
  }

  if (input.name !== undefined || input.slug !== undefined) {
    const conflict = await prisma.subject.findFirst({
      where: {
        id: { not: id },
        OR: [
          ...(input.name !== undefined ? [{ name: input.name }] : []),
          ...(input.slug !== undefined ? [{ slug: input.slug }] : []),
        ],
      },
      select: { id: true },
    });
    if (conflict) {
      throw new AppError(
        "SUBJECT_ALREADY_EXISTS",
        "Mata pelajaran dengan nama atau slug tersebut sudah ada.",
        409
      );
    }
  }

  try {
    return await prisma.subject.update({
      where: { id },
      data,
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError(
        "SUBJECT_ALREADY_EXISTS",
        "Mata pelajaran dengan nama atau slug tersebut sudah ada.",
        409
      );
    }
    throw err;
  }
}
