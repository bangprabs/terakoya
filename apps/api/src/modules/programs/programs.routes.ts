import { Router } from "express";
import {
  privateSlotsQuerySchema,
  programCreateSchema,
  programUpdateSchema,
} from "@terakoya/shared";
import { ok } from "../../lib/response";
import { optionalAuth, requireAuth, requireRole } from "../../middleware/auth";
import { validateBody, validateQuery } from "../../middleware/validate";
import {
  getAvailablePrivateSlots,
  listUpcomingGroupSessionsWithSeats,
} from "../scheduling/scheduling.service";
import {
  createProviderProgram,
  deleteProviderProgram,
  listProviderPrograms,
  updateProviderProgram,
} from "./programs.service";

export const providerProgramsRouter = Router();

providerProgramsRouter.use(requireAuth, requireRole("PROVIDER_OWNER"));

providerProgramsRouter.get("/", async (req, res) => {
  const programs = await listProviderPrograms(req.user!.id);
  return ok(res, programs, 200);
});

providerProgramsRouter.post(
  "/",
  validateBody(programCreateSchema),
  async (req, res) => {
    const program = await createProviderProgram(req.user!.id, req.body);
    return ok(res, program, 201);
  }
);

providerProgramsRouter.patch(
  "/:id",
  validateBody(programUpdateSchema),
  async (req, res) => {
    const program = await updateProviderProgram(
      req.user!.id,
      String(req.params.id),
      req.body
    );
    return ok(res, program, 200);
  }
);

providerProgramsRouter.delete("/:id", async (req, res) => {
  const result = await deleteProviderProgram(
    req.user!.id,
    String(req.params.id)
  );
  return ok(res, result, 200);
});

export const publicProgramsRouter = Router();

publicProgramsRouter.get("/:id/sessions", optionalAuth, async (req, res) => {
  const sessions = await listUpcomingGroupSessionsWithSeats(
    String(req.params.id),
    8,
    req.user
  );
  return ok(res, sessions, 200);
});

publicProgramsRouter.get(
  "/:id/private-slots",
  optionalAuth,
  validateQuery(privateSlotsQuerySchema),
  async (req, res) => {
    const { from, to } = res.locals.validatedQuery as {
      from: string;
      to: string;
    };
    const slots = await getAvailablePrivateSlots(
      String(req.params.id),
      from,
      to,
      req.user
    );
    return ok(res, slots, 200);
  }
);
