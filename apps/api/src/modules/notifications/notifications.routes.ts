import { Router } from "express";
import { paginationQuerySchema } from "@terakoya/shared";
import { ok } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { validateQuery } from "../../middleware/validate";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notifications.service";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get(
  "/",
  validateQuery(paginationQuerySchema),
  async (req, res) => {
    const { page, limit } = res.locals.validatedQuery as {
      page: number;
      limit: number;
    };
    const result = await listNotifications(req.user!.id, page, limit);
    return ok(
      res,
      { items: result.items, unreadCount: result.unreadCount },
      200,
      result.meta
    );
  }
);

notificationsRouter.patch("/:id/read", async (req, res) => {
  const updated = await markNotificationRead(
    req.user!.id,
    String(req.params.id)
  );
  return ok(res, updated, 200);
});

notificationsRouter.post("/read-all", async (req, res) => {
  const result = await markAllNotificationsRead(req.user!.id);
  return ok(res, result, 200);
});
