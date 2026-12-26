import { Router, type IRouter } from "express";
import { authenticate, AccessError, ensureGuestSession } from "../lib/auth";
import { beta, dailyLimitFor } from "../config/beta";
import { logUsage } from "../lib/usage-logger";
const router: IRouter = Router();
router.get("/access/config", (req, res) => {
  res.set("Cache-Control", "no-store");
  ensureGuestSession(req, res);
  // A Google OAuth client ID is intentionally public. It identifies the app,
  // while server-side ID-token verification enforces authentication.
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID ?? null,
    dailyLimit: beta.dailyLimit,
    accountDailyLimit: beta.accountDailyLimit,
    requireAccessCode: beta.requireAccessCode,
    generationEnabled: process.env.GENERATION_ENABLED === "true",
  });
});
router.post("/access/validate", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req, { requireAccount: true });
    res.json({ valid: true, admin: actor.admin, dailyLimit: actor.admin ? null : dailyLimitFor(actor) });
  } catch (error) {
    logUsage({ feature: "access", event: "blocked", reason: error instanceof AccessError ? "auth" : "configuration" });
    res.status(error instanceof AccessError ? 401 : 503).json({ error: error instanceof AccessError ? error.message : "Sign-in is temporarily unavailable." });
  }
});
export default router;
