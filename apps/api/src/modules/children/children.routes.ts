import { Router } from "express";
import { childCreateSchema, childUpdateSchema } from "@terakoya/shared";
import { ok } from "../../lib/response";
import { requireAuth, requireRole } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import {
  createChild,
  deleteChild,
  listChildren,
  updateChild,
} from "./children.service";

export const childrenRouter = Router();

childrenRouter.use(requireAuth, requireRole("PARENT"));

childrenRouter.get("/", async (req, res) => {
  const children = await listChildren(req.user!.id);
  return ok(res, children, 200);
});

childrenRouter.post("/", validateBody(childCreateSchema), async (req, res) => {
  const child = await createChild(req.user!.id, req.body);
  return ok(res, child, 201);
});

childrenRouter.patch(
  "/:id",
  validateBody(childUpdateSchema),
  async (req, res) => {
    const child = await updateChild(req.user!.id, String(req.params.id), req.body);
    return ok(res, child, 200);
  }
);

childrenRouter.delete("/:id", async (req, res) => {
  const result = await deleteChild(req.user!.id, String(req.params.id));
  return ok(res, result, 200);
});
