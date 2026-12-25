import { Router, type IRouter } from "express";
import {
  FUNNEL_EVENTS,
  logFunnel,
  sanitizeCampaign,
  type FunnelSurface,
} from "../lib/funnel-logger";
import { countWeeklyEvent } from "../lib/weekly-counts";

const router: IRouter = Router();
const surfaces = new Set<FunnelSurface>([
  "landing",
  "planner",
  "copilot",
  "lesson_plan_card",
  "footer",
]);
const events = new Set<string>(FUNNEL_EVENTS);

router.post("/events", (req, res) => {
  const event = typeof req.body?.event === "string" ? req.body.event : "";
  const surface = typeof req.body?.surface === "string" ? req.body.surface : "";
  if (!events.has(event) || !surfaces.has(surface as FunnelSurface)) {
    res.status(400).json({ error: "Invalid analytics event." });
    return;
  }

  if (event === "first_print_opened") {
    const { durationMs, printTarget } = req.body;
    if (
      surface !== "planner" ||
      !Number.isSafeInteger(durationMs) ||
      durationMs < 0 ||
      durationMs > 86_400_000 ||
      (printTarget !== "teacher" && printTarget !== "student")
    ) {
      res.status(400).json({ error: "Invalid timing event." });
      return;
    }
    // No campaign, account, plan, source text or observations enter this metric.
    logFunnel("first_print_opened", "planner", undefined, undefined, {
      durationMs,
      printTarget,
    });
    res.status(204).end();
    return;
  }

  logFunnel(
    event as (typeof FUNNEL_EVENTS)[number],
    surface as FunnelSurface,
    undefined,
    sanitizeCampaign(req.body?.campaign),
  );
  void countWeeklyEvent(event as (typeof FUNNEL_EVENTS)[number]);
  res.status(204).end();
});

export default router;
