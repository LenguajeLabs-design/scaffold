import { Router, type IRouter, type Response } from "express";
import { languagePathwaySchema } from "@workspace/api-zod";
import { authenticate, AccessError } from "../lib/auth";
import {
  upsertAccount,
  listAccountUnits,
  saveAccountUnit,
  deleteAccountUnit,
} from "../lib/account-store";

const router: IRouter = Router();
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function failure(res: Response, error: unknown) {
  res
    .status(error instanceof AccessError ? 401 : 503)
    .json({
      error:
        error instanceof AccessError
          ? error.message
          : "Your pathways could not be reached. Please try again.",
    });
}
router.get("/account/units", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req, { requireAccount: true });
    const account = await upsertAccount(actor);
    res.json({ account, units: await listAccountUnits(actor) });
  } catch (error) {
    failure(res, error);
  }
});
router.post("/account/units", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req, { requireAccount: true });
    const parsed = languagePathwaySchema.safeParse(req.body?.pathway);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: "Check the pathway's fields and limits before saving again.",
        });
      return;
    }
    const account = await upsertAccount(actor);
    res.json({ account, unit: await saveAccountUnit(actor, parsed.data) });
  } catch (error) {
    failure(res, error);
  }
});
router.delete("/account/units/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req, { requireAccount: true });
    const id = req.params.id;
    if (typeof id !== "string" || !uuid.test(id)) {
      res
        .status(400)
        .json({
          error: "That pathway could not be deleted. Refresh and try again.",
        });
      return;
    }
    await deleteAccountUnit(actor, id);
    res.status(204).end();
  } catch (error) {
    failure(res, error);
  }
});
export default router;
