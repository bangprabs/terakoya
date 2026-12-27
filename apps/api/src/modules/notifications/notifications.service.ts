import type { Prisma, PrismaClient } from "@prisma/client";
import type { NotificationType } from "@terakoya/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/response";

export type DbClient = Prisma.TransactionClient | PrismaClient;

export interface NotifyUserInput {
  userId: string;
  type: NotificationType | string;
  title: string;
  body: string;
  link?: string | null;
}

export async function notifyUser(tx: DbClient, input: NotifyUserInput) {
  return tx.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link ?? null,
    },
  });
}

export async function listNotifications(
  userId: string,
  page = 1,
  limit = 30
) {
  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const skip = (safePage - 1) * safeLimit;

  const [total, unreadCount, items] = await Promise.all([
    prisma.notification.count({ where: { userId } }),
    prisma.notification.count({ where: { userId, isRead: false } }),
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip,
      take: safeLimit,
      select: {
        id: true,
        userId: true,
        type: true,
        title: true,
        body: true,
        link: true,
        isRead: true,
        readAt: true,
        createdAt: true,
      },
    }),
  ]);

  return {
    items,
    unreadCount,
    meta: {
      page: safePage,
      limit: safeLimit,
      total,
    },
  };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string
) {
  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!existing) {
    throw new AppError(
      "NOTIFICATION_NOT_FOUND",
      "Notifikasi tidak ditemukan.",
      404
    );
  }
  if (existing.userId !== userId) {
    throw new AppError(
      "FORBIDDEN",
      "Anda tidak memiliki akses ke notifikasi ini.",
      403
    );
  }

  if (existing.isRead) {
    return existing;
  }

  return prisma.notification.update({
    where: { id: notificationId },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });
}

export async function markAllNotificationsRead(userId: string) {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });

  return { updatedCount: result.count };
}
