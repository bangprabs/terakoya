import crypto from "crypto";
import fs from "fs/promises";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import type {
  DiscoveryQuery,
  ProviderProfileUpdateInput,
  TutorCreateInput,
  TutorUpdateInput,
  VerificationDocType,
} from "@terakoya/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";
import { storageService, type UploadFileInput } from "../../lib/storage";
import type { AuthUser } from "../../middleware/auth";

const BCRYPT_COST = 10;
const PHOTO_ALLOWED_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

function verificationPriority(status: string): number {
  return status === "VERIFIED" ? 0 : 1;
}

function parsePhotosJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
    return [];
  } catch {
    return [];
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function computeStartingPrice(
  programs: Array<{
    packagePrice: number;
    packageOptions: Array<{ price: number }>;
  }>
): number | null {
  let min: number | null = null;
  for (const program of programs) {
    const candidates =
      program.packageOptions.length > 0
        ? program.packageOptions.map((option) => option.price)
        : [program.packagePrice];
    for (const price of candidates) {
      if (min === null || price < min) {
        min = price;
      }
    }
  }
  return min;
}

function isUniqueViolationOn(err: unknown, field: string): boolean {
  if (
    !(err instanceof Prisma.PrismaClientKnownRequestError) ||
    err.code !== "P2002"
  ) {
    return false;
  }
  const target = Array.isArray(err.meta?.target)
    ? err.meta.target.join(",")
    : String(err.meta?.target ?? "");
  return target.includes(field);
}

function serializeTutor(tutor: {
  id: string;
  providerId: string;
  userId: string;
  displayName: string;
  bio: string | null;
  education: string | null;
  specialties: string | null;
  isOwnerTutor: boolean;
  canManageAvailability: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  user: {
    email: string;
    fullName: string;
    phone: string | null;
  };
}) {
  return {
    id: tutor.id,
    providerId: tutor.providerId,
    userId: tutor.userId,
    displayName: tutor.displayName,
    bio: tutor.bio,
    education: tutor.education,
    specialties: tutor.specialties,
    isOwnerTutor: tutor.isOwnerTutor,
    canManageAvailability: tutor.canManageAvailability,
    isActive: tutor.isActive,
    email: tutor.user.email,
    fullName: tutor.user.fullName,
    phone: tutor.user.phone,
    createdAt: tutor.createdAt,
    updatedAt: tutor.updatedAt,
  };
}

async function getOwnedProviderOrThrow(ownerId: string) {
  const provider = await prisma.provider.findUnique({
    where: { ownerId },
    select: {
      id: true,
      ownerId: true,
      name: true,
      slug: true,
      description: true,
      educationBackground: true,
      teachingMethod: true,
      city: true,
      district: true,
      address: true,
      mapsUrl: true,
      whatsappNumber: true,
      photosJson: true,
      bankName: true,
      bankAccountNumber: true,
      bankAccountHolder: true,
      verificationStatus: true,
      verifiedAt: true,
      rejectionReason: true,
      isPublished: true,
      avgRating: true,
      reviewCount: true,
      createdAt: true,
      updatedAt: true,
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
  });

  if (!provider) {
    throw new AppError(
      "PROVIDER_NOT_FOUND",
      "Profil penyedia les tidak ditemukan.",
      404
    );
  }
  return provider;
}

function serializeOwnerProvider(
  provider: Awaited<ReturnType<typeof getOwnedProviderOrThrow>>
) {
  const { photosJson, ...rest } = provider;
  return {
    ...rest,
    photos: parsePhotosJson(photosJson),
  };
}

export async function getProviderProfile(ownerId: string) {
  const provider = await getOwnedProviderOrThrow(ownerId);
  return serializeOwnerProvider(provider);
}

export async function updateProviderProfile(
  ownerId: string,
  input: ProviderProfileUpdateInput
) {
  const current = await getOwnedProviderOrThrow(ownerId);

  if (input.slug !== undefined && input.slug !== current.slug) {
    const taken = await prisma.provider.findUnique({
      where: { slug: input.slug },
      select: { id: true },
    });
    if (taken && taken.id !== current.id) {
      throw new AppError(
        "SLUG_TAKEN",
        "Slug publik tersebut sudah digunakan penyedia lain.",
        409
      );
    }
  }

  const data: Prisma.ProviderUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.slug !== undefined) data.slug = input.slug;
  if (input.description !== undefined) data.description = input.description;
  if (input.educationBackground !== undefined)
    data.educationBackground = input.educationBackground;
  if (input.teachingMethod !== undefined)
    data.teachingMethod = input.teachingMethod;
  if (input.city !== undefined) data.city = input.city;
  if (input.district !== undefined) data.district = input.district;
  if (input.address !== undefined) data.address = input.address;
  if (input.mapsUrl !== undefined) data.mapsUrl = input.mapsUrl;
  if (input.whatsappNumber !== undefined)
    data.whatsappNumber = input.whatsappNumber;
  if (input.bankName !== undefined) data.bankName = input.bankName;
  if (input.bankAccountNumber !== undefined)
    data.bankAccountNumber = input.bankAccountNumber;
  if (input.bankAccountHolder !== undefined)
    data.bankAccountHolder = input.bankAccountHolder;
  if (input.isPublished !== undefined) data.isPublished = input.isPublished;

  if (Object.keys(data).length === 0) {
    return serializeOwnerProvider(current);
  }

  try {
    await prisma.provider.update({
      where: { id: current.id },
      data,
      select: { id: true },
    });
  } catch (err) {
    if (isUniqueViolationOn(err, "slug")) {
      throw new AppError(
        "SLUG_TAKEN",
        "Slug publik tersebut sudah digunakan penyedia lain.",
        409
      );
    }
    throw err;
  }

  return getProviderProfile(ownerId);
}

export async function addProviderPhoto(ownerId: string, file: UploadFileInput) {
  if (!(PHOTO_ALLOWED_MIMES as readonly string[]).includes(file.mimetype)) {
    throw new AppError(
      "INVALID_FILE",
      `Format foto tidak didukung (${file.mimetype}). Gunakan JPG, PNG, atau WEBP.`,
      400
    );
  }
  storageService.validateUpload({
    mimetype: file.mimetype,
    size: file.size,
    buffer: file.buffer,
  });

  const provider = await prisma.provider.findUnique({
    where: { ownerId },
    select: { id: true, photosJson: true },
  });
  if (!provider) {
    throw new AppError(
      "PROVIDER_NOT_FOUND",
      "Profil penyedia les tidak ditemukan.",
      404
    );
  }

  const stored = await storageService.saveFile(file, "providers");
  try {
    const photos = [...parsePhotosJson(provider.photosJson), stored.url];
    await prisma.provider.update({
      where: { id: provider.id },
      data: { photosJson: JSON.stringify(photos) },
    });
    return { url: stored.url, photos };
  } catch (err) {
    await storageService.deleteFile(stored.key).catch(() => undefined);
    throw err;
  }
}

export async function uploadVerificationDocument(
  ownerId: string,
  file: UploadFileInput,
  docType: VerificationDocType
) {
  storageService.validateUpload({
    mimetype: file.mimetype,
    size: file.size,
    buffer: file.buffer,
  });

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

  const stored = await storageService.saveFile(file, "verification");
  const docId = crypto.randomUUID();
  const fileUrl = `/api/v1/verification-documents/${docId}/file`;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const document = await tx.verificationDocument.create({
        data: {
          id: docId,
          providerId: provider.id,
          docType,
          fileKey: stored.key,
          fileUrl,
          originalName: stored.originalName,
          mimeType: stored.mimetype,
          sizeBytes: stored.size,
        },
        select: {
          id: true,
          docType: true,
          fileUrl: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
      });

      const updatedProvider = await tx.provider.update({
        where: { id: provider.id },
        data: {
          verificationStatus: "PENDING_VERIFICATION",
          verifiedAt: null,
          verifiedById: null,
          rejectionReason: null,
        },
        select: { verificationStatus: true },
      });

      return {
        document,
        verificationStatus: updatedProvider.verificationStatus,
      };
    });

    return result;
  } catch (err) {
    await storageService.deleteFile(stored.key).catch(() => undefined);
    throw err;
  }
}

export async function getVerificationDocumentForDownload(
  docId: string,
  user: AuthUser
) {
  const doc = await prisma.verificationDocument.findUnique({
    where: { id: docId },
    select: {
      id: true,
      fileKey: true,
      originalName: true,
      mimeType: true,
      provider: {
        select: { ownerId: true },
      },
    },
  });

  if (!doc) {
    throw new AppError(
      "DOCUMENT_NOT_FOUND",
      "Dokumen verifikasi tidak ditemukan.",
      404
    );
  }

  if (user.role !== "PLATFORM_ADMIN" && doc.provider.ownerId !== user.id) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses ke dokumen verifikasi ini.",
      403
    );
  }

  const filePath = storageService.resolveSafePath(doc.fileKey);
  let sizeBytes: number;
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      throw new AppError(
        "FILE_NOT_FOUND",
        "File dokumen tidak ditemukan di server.",
        404
      );
    }
    sizeBytes = stat.size;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "FILE_NOT_FOUND",
      "File dokumen tidak ditemukan di server.",
      404
    );
  }

  return {
    filePath,
    sizeBytes,
    mimeType: doc.mimeType,
    originalName: doc.originalName,
  };
}

export async function listProviderTutors(ownerId: string) {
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

  const tutors = await prisma.tutor.findMany({
    where: { providerId: provider.id },
    orderBy: [{ isOwnerTutor: "desc" }, { createdAt: "asc" }],
    include: {
      user: {
        select: {
          email: true,
          fullName: true,
          phone: true,
        },
      },
    },
  });

  return tutors.map(serializeTutor);
}

export async function createProviderTutor(
  ownerId: string,
  input: TutorCreateInput
) {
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

  const email = normalizeEmail(input.email);
  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existingUser) {
    throw new AppError("EMAIL_TAKEN", "Email sudah terdaftar.", 409);
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  try {
    const tutor = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: input.fullName,
          phone: input.phone ?? null,
          role: "TUTOR",
          isActive: true,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
        },
      });

      const created = await tx.tutor.create({
        data: {
          providerId: provider.id,
          userId: user.id,
          displayName: input.displayName || input.fullName,
          bio: input.bio ?? null,
          education: input.education ?? null,
          specialties: input.specialties ?? null,
          isOwnerTutor: false,
          canManageAvailability: input.canManageAvailability ?? true,
          isActive: true,
        },
        include: {
          user: {
            select: {
              email: true,
              fullName: true,
              phone: true,
            },
          },
        },
      });

      return created;
    });

    return serializeTutor(tutor);
  } catch (err) {
    if (isUniqueViolationOn(err, "email")) {
      throw new AppError("EMAIL_TAKEN", "Email sudah terdaftar.", 409);
    }
    throw err;
  }
}

export async function updateProviderTutor(
  ownerId: string,
  tutorId: string,
  input: TutorUpdateInput
) {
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

  const tutor = await prisma.tutor.findUnique({
    where: { id: tutorId },
    include: {
      user: {
        select: {
          email: true,
          fullName: true,
          phone: true,
        },
      },
    },
  });

  if (!tutor) {
    throw new AppError("TUTOR_NOT_FOUND", "Data tutor tidak ditemukan.", 404);
  }
  if (tutor.providerId !== provider.id) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses untuk mengubah tutor ini.",
      403
    );
  }
  if (tutor.isOwnerTutor && input.isActive === false) {
    throw new AppError(
      "CANNOT_DEACTIVATE_OWNER_TUTOR",
      "Profil tutor pemilik tidak dapat dinonaktifkan.",
      400
    );
  }

  const data: Prisma.TutorUpdateInput = {};
  if (input.displayName !== undefined) data.displayName = input.displayName;
  if (input.bio !== undefined) data.bio = input.bio;
  if (input.education !== undefined) data.education = input.education;
  if (input.specialties !== undefined) data.specialties = input.specialties;
  if (input.canManageAvailability !== undefined)
    data.canManageAvailability = input.canManageAvailability;
  if (input.isActive !== undefined) data.isActive = input.isActive;

  if (Object.keys(data).length === 0) {
    return serializeTutor(tutor);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const updatedTutor = await tx.tutor.update({
      where: { id: tutor.id },
      data,
      include: {
        user: {
          select: {
            email: true,
            fullName: true,
            phone: true,
          },
        },
      },
    });

    if (input.isActive !== undefined && !tutor.isOwnerTutor) {
      await tx.user.update({
        where: { id: tutor.userId },
        data: { isActive: input.isActive },
      });
      if (input.isActive === false) {
        await tx.refreshToken.updateMany({
          where: { userId: tutor.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }

    return updatedTutor;
  });

  return serializeTutor(updated);
}

export async function discoverProviders(query: DiscoveryQuery) {
  const andConditions: Prisma.ProviderWhereInput[] = [{ isPublished: true }];

  if (query.city) {
    andConditions.push({ city: { contains: query.city } });
  }
  if (query.district) {
    andConditions.push({ district: { contains: query.district } });
  }
  if (query.verifiedOnly === true) {
    andConditions.push({ verificationStatus: "VERIFIED" });
  }

  if (query.q) {
    andConditions.push({
      OR: [
        { name: { contains: query.q } },
        { description: { contains: query.q } },
        { city: { contains: query.q } },
        { district: { contains: query.q } },
        {
          programs: {
            some: {
              isActive: true,
              OR: [
                { title: { contains: query.q } },
                { description: { contains: query.q } },
                { subject: { name: { contains: query.q } } },
              ],
            },
          },
        },
      ],
    });
  }

  const programWhere: Prisma.ProgramWhereInput = { isActive: true };
  let hasProgramFilter = false;

  if (query.subjectId) {
    programWhere.subjectId = query.subjectId;
    hasProgramFilter = true;
  }
  if (query.level) {
    programWhere.level = query.level;
    hasProgramFilter = true;
  }
  if (query.type) {
    programWhere.type = query.type;
    hasProgramFilter = true;
  }
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const priceRange: Prisma.IntFilter = {};
    if (query.minPrice !== undefined) priceRange.gte = query.minPrice;
    if (query.maxPrice !== undefined) priceRange.lte = query.maxPrice;
    programWhere.OR = [
      {
        packageOptions: { none: { isActive: true } },
        packagePrice: priceRange,
      },
      {
        packageOptions: { some: { isActive: true, price: priceRange } },
      },
    ];
    hasProgramFilter = true;
  }

  if (hasProgramFilter) {
    andConditions.push({ programs: { some: programWhere } });
  }

  const where: Prisma.ProviderWhereInput = { AND: andConditions };
  const skip = (query.page - 1) * query.limit;

  const cardSelect = {
    id: true,
    name: true,
    slug: true,
    description: true,
    educationBackground: true,
    city: true,
    district: true,
    address: true,
    photosJson: true,
    verificationStatus: true,
    verifiedAt: true,
    avgRating: true,
    reviewCount: true,
    createdAt: true,
    programs: {
      where: { isActive: true },
      select: {
        id: true,
        level: true,
        type: true,
        packagePrice: true,
        subject: {
          select: { id: true, name: true, slug: true },
        },
        packageOptions: {
          where: { isActive: true },
          select: { price: true },
        },
      },
    },
  } satisfies Prisma.ProviderSelect;

  type DiscoveryProviderRow = Prisma.ProviderGetPayload<{
    select: typeof cardSelect;
  }>;

  let orderedProviders: DiscoveryProviderRow[];
  let total: number;

  if (query.sort === "rating" || query.sort === "newest") {
    const orderBy: Prisma.ProviderOrderByWithRelationInput[] =
      query.sort === "rating"
        ? [{ avgRating: "desc" }, { reviewCount: "desc" }, { createdAt: "desc" }]
        : [{ createdAt: "desc" }];

    [total, orderedProviders] = await Promise.all([
      prisma.provider.count({ where }),
      prisma.provider.findMany({
        where,
        skip,
        take: query.limit,
        orderBy,
        select: cardSelect,
      }),
    ]);
  } else {
    let pageIds: string[];

    if (query.sort === "price_asc") {
      const allMatches = await prisma.provider.findMany({
        where,
        select: {
          id: true,
          avgRating: true,
          createdAt: true,
          programs: {
            where: { isActive: true },
            select: {
              packagePrice: true,
              packageOptions: {
                where: { isActive: true },
                select: { price: true },
              },
            },
          },
        },
      });
      total = allMatches.length;

      const sorted = [...allMatches].sort((a, b) => {
        const priceA = computeStartingPrice(a.programs);
        const priceB = computeStartingPrice(b.programs);
        if (priceA === null && priceB !== null) return 1;
        if (priceA !== null && priceB === null) return -1;
        if (priceA !== null && priceB !== null && priceA !== priceB) {
          return priceA - priceB;
        }
        if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
        return b.createdAt.getTime() - a.createdAt.getTime();
      });
      pageIds = sorted.slice(skip, skip + query.limit).map((p) => p.id);
    } else {
      const allMatches = await prisma.provider.findMany({
        where,
        select: {
          id: true,
          verificationStatus: true,
          avgRating: true,
          createdAt: true,
        },
      });
      total = allMatches.length;

      const sorted = [...allMatches].sort((a, b) => {
        const rankA = verificationPriority(a.verificationStatus);
        const rankB = verificationPriority(b.verificationStatus);
        if (rankA !== rankB) return rankA - rankB;
        if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
        return b.createdAt.getTime() - a.createdAt.getTime();
      });
      pageIds = sorted.slice(skip, skip + query.limit).map((p) => p.id);
    }

    if (pageIds.length === 0) {
      orderedProviders = [];
    } else {
      const hydrated = await prisma.provider.findMany({
        where: { id: { in: pageIds } },
        select: cardSelect,
      });
      const byId = new Map(hydrated.map((p) => [p.id, p]));
      orderedProviders = pageIds
        .map((id) => byId.get(id))
        .filter((p): p is DiscoveryProviderRow => p !== undefined);
    }
  }

  const items = orderedProviders.map((provider) => {
    const subjectMap = new Map<
      string,
      { id: string; name: string; slug: string }
    >();
    const levelSet = new Set<string>();
    const typeSet = new Set<string>();

    for (const program of provider.programs) {
      subjectMap.set(program.subject.id, program.subject);
      levelSet.add(program.level);
      typeSet.add(program.type);
    }

    return {
      id: provider.id,
      name: provider.name,
      slug: provider.slug,
      description: provider.description,
      educationBackground: provider.educationBackground,
      city: provider.city,
      district: provider.district,
      address: provider.address,
      photos: parsePhotosJson(provider.photosJson),
      verificationStatus: provider.verificationStatus,
      verifiedAt: provider.verifiedAt,
      avgRating: provider.avgRating,
      reviewCount: provider.reviewCount,
      startingPrice: computeStartingPrice(provider.programs),
      subjects: Array.from(subjectMap.values()),
      levels: Array.from(levelSet),
      programTypes: Array.from(typeSet),
      programCount: provider.programs.length,
      createdAt: provider.createdAt,
    };
  });

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
    },
  };
}

export async function getPublicProviderShowcase(slug: string, user?: AuthUser) {
  const provider = await prisma.provider.findUnique({
    where: { slug: slug.trim().toLowerCase() },
    select: {
      id: true,
      ownerId: true,
      name: true,
      slug: true,
      description: true,
      educationBackground: true,
      teachingMethod: true,
      city: true,
      district: true,
      address: true,
      mapsUrl: true,
      whatsappNumber: true,
      photosJson: true,
      verificationStatus: true,
      verifiedAt: true,
      isPublished: true,
      avgRating: true,
      reviewCount: true,
      createdAt: true,
      tutors: {
        where: { isActive: true },
        orderBy: [{ isOwnerTutor: "desc" }, { createdAt: "asc" }],
        select: {
          id: true,
          displayName: true,
          bio: true,
          education: true,
          specialties: true,
          isOwnerTutor: true,
        },
      },
      programs: {
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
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
            where: { isActive: true },
            orderBy: { sessionCount: "asc" },
            select: {
              id: true,
              label: true,
              sessionCount: true,
              price: true,
            },
          },
        },
      },
      reviews: {
        where: { isHidden: false },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          updatedAt: true,
          parent: {
            select: {
              fullName: true,
            },
          },
        },
      },
    },
  });

  if (!provider) {
    throw new AppError(
      "PROVIDER_NOT_FOUND",
      "Penyedia les tidak ditemukan.",
      404
    );
  }

  const canPreviewDraft =
    user !== undefined &&
    (user.role === "PLATFORM_ADMIN" || user.id === provider.ownerId);
  if (!provider.isPublished && !canPreviewDraft) {
    throw new AppError(
      "PROVIDER_NOT_FOUND",
      "Penyedia les tidak ditemukan.",
      404
    );
  }

  const { ownerId: _omitOwnerId, photosJson, ...safeProvider } = provider;
  return {
    ...safeProvider,
    photos: parsePhotosJson(photosJson),
  };
}
