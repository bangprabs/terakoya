import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";
import type { AuthUser } from "../../middleware/auth";

export type DbClient = Prisma.TransactionClient | PrismaClient;

export async function recalculateProviderRating(
  tx: DbClient,
  providerId: string
): Promise<{ avgRating: number; reviewCount: number }> {
  const agg = await tx.review.aggregate({
    where: { providerId, isHidden: false },
    _avg: { rating: true },
    _count: { id: true },
  });

  const reviewCount = agg._count.id;
  const avgRating =
    reviewCount > 0 ? Math.round((agg._avg.rating ?? 0) * 100) / 100 : 0;

  await tx.provider.update({
    where: { id: providerId },
    data: { avgRating, reviewCount },
  });

  return { avgRating, reviewCount };
}

export async function listProviderReviews(
  providerId: string,
  page = 1,
  limit = 20,
  user?: AuthUser
) {
  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    select: { id: true, ownerId: true, isPublished: true },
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

  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const skip = (safePage - 1) * safeLimit;
  const where: Prisma.ReviewWhereInput = { providerId, isHidden: false };

  const [total, items] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      skip,
      take: safeLimit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        providerId: true,
        rating: true,
        comment: true,
        createdAt: true,
        updatedAt: true,
        parent: {
          select: { fullName: true },
        },
      },
    }),
  ]);

  return {
    items,
    meta: { page: safePage, limit: safeLimit, total },
  };
}

export async function upsertProviderReview(
  parentId: string,
  providerId: string,
  input: { rating: number; comment?: string | null }
) {
  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    select: { id: true },
  });
  if (!provider) {
    throw new AppError(
      "PROVIDER_NOT_FOUND",
      "Penyedia les tidak ditemukan.",
      404
    );
  }

  const verifiedEnrollment = await prisma.enrollment.findFirst({
    where: {
      providerId,
      parentId,
      status: { in: ["ACTIVE", "COMPLETED"] },
    },
    select: { id: true },
  });
  if (!verifiedEnrollment) {
    throw new AppError(
      "VERIFIED_ENROLLMENT_REQUIRED",
      "Hanya orang tua dengan pendaftaran aktif atau selesai di penyedia les ini yang dapat menulis ulasan.",
      403
    );
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.review.findUnique({
      where: {
        providerId_parentId: { providerId, parentId },
      },
      select: { id: true },
    });

    const review = await tx.review.upsert({
      where: {
        providerId_parentId: { providerId, parentId },
      },
      update: {
        rating: input.rating,
        comment: input.comment ?? null,
      },
      create: {
        providerId,
        parentId,
        rating: input.rating,
        comment: input.comment ?? null,
      },
      select: {
        id: true,
        providerId: true,
        parentId: true,
        rating: true,
        comment: true,
        isHidden: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const providerRating = await recalculateProviderRating(tx, providerId);

    return {
      isNew: !existing,
      review,
      providerRating,
    };
  });
}

export async function listAdminReviews(query: {
  page: number;
  limit: number;
  providerId?: string;
  isHidden?: boolean;
}) {
  const where: Prisma.ReviewWhereInput = {};
  if (query.providerId) {
    where.providerId = query.providerId;
  }
  if (query.isHidden !== undefined) {
    where.isHidden = query.isHidden;
  }

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        providerId: true,
        parentId: true,
        rating: true,
        comment: true,
        isHidden: true,
        moderationNote: true,
        moderatedAt: true,
        createdAt: true,
        updatedAt: true,
        provider: { select: { id: true, name: true, slug: true } },
        parent: { select: { id: true, fullName: true, email: true } },
        moderatedBy: { select: { id: true, fullName: true } },
      },
    }),
  ]);

  return {
    items,
    meta: { page: query.page, limit: query.limit, total },
  };
}

export async function moderateReview(
  adminUserId: string,
  reviewId: string,
  input: { isHidden: boolean; reason?: string | null }
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.review.findUnique({
      where: { id: reviewId },
      select: { id: true, providerId: true },
    });
    if (!existing) {
      throw new AppError("REVIEW_NOT_FOUND", "Ulasan tidak ditemukan.", 404);
    }

    const updated = await tx.review.update({
      where: { id: reviewId },
      data: {
        isHidden: input.isHidden,
        moderationNote: input.reason?.trim() || null,
        moderatedById: adminUserId,
        moderatedAt: new Date(),
      },
      select: {
        id: true,
        providerId: true,
        rating: true,
        comment: true,
        isHidden: true,
        moderationNote: true,
        moderatedAt: true,
        updatedAt: true,
      },
    });

    const providerRating = await recalculateProviderRating(
      tx,
      existing.providerId
    );

    return {
      review: updated,
      providerRating,
    };
  });
}
