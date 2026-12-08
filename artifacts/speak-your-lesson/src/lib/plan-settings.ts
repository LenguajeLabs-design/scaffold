import type {
  LessonPlan,
  PlanSettings,
  PlanCheckIn,
} from "@workspace/api-client-react";
import { readLessonTiming, type LessonTiming } from "./lesson-timing";
export type { PlanSettings, PlanCheckIn };
export type SupportChoice = PlanCheckIn["choice"];

export function readCheckIn(value: unknown): PlanCheckIn | undefined {
  if (!value || typeof value !== "object") return;
  const { choice, date } = value as PlanCheckIn;
  if (
    !["fade", "hold", "increase"].includes(choice) ||
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  )
    return;
  const time = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date)
    return;
  return { choice, date };
}

export function readPlanSettings(
  value: unknown,
  lesson: LessonPlan,
): PlanSettings {
  const raw = value && typeof value === "object" ? (value as PlanSettings) : {};
  const checkIn = readCheckIn(raw.checkIn);
  const lessonTimings = readLessonTiming(raw.lessonTimings, lesson);
  return {
    ...(raw.checkIn === null ? { checkIn: null } : checkIn ? { checkIn } : {}),
    ...(raw.lessonTimings === null
      ? { lessonTimings: null }
      : lessonTimings
        ? { lessonTimings }
        : {}),
  };
}

type PlanWithSettings = {
  lesson: LessonPlan;
  planSettings?: PlanSettings;
  lessonTiming?: LessonTiming;
};
export function settingsForPlan(plan: PlanWithSettings): PlanSettings {
  if (plan.planSettings !== undefined)
    return readPlanSettings(plan.planSettings, plan.lesson);
  const lessonTimings = readLessonTiming(plan.lessonTiming, plan.lesson);
  return lessonTimings ? { lessonTimings } : {};
}
export function timingForPlan(
  plan: PlanWithSettings,
): LessonTiming | undefined {
  return settingsForPlan(plan).lessonTimings ?? undefined;
}
export function localPlanningDate(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
