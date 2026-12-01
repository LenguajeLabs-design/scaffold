import type { LessonPlan } from "@workspace/api-client-react";
import {
  printStages,
  type PrintStageKey,
  type PrintTimings,
} from "./lesson-print-presentation";

/** Optional browser-library/share metadata; never sent to the generator. */
export interface LessonTiming {
  lessonLength: number;
  stepMinutes: Partial<Record<PrintStageKey, number>>;
}

export function readLessonTiming(
  value: unknown,
  lesson: LessonPlan,
): LessonTiming | undefined {
  if (!value || typeof value !== "object") return undefined;
  const timing = value as Partial<LessonTiming>;
  const length = timing.lessonLength;
  if (
    !Number.isInteger(length) ||
    length! < 1 ||
    length! > 1440 ||
    !timing.stepMinutes ||
    typeof timing.stepMinutes !== "object"
  )
    return undefined;
  const stages = printStages.filter(({ key }) => lesson[key]?.trim());
  if (
    !stages.length ||
    !stages.every(({ key }) => {
      const minutes = timing.stepMinutes![key];
      return (
        minutes === undefined ||
        (typeof minutes === "number" && Number.isFinite(minutes))
      );
    })
  )
    return undefined;
  return {
    lessonLength: length!,
    stepMinutes: Object.fromEntries(
      stages
        .filter(({ key }) => timing.stepMinutes![key] !== undefined)
        .map(({ key }) => [key, timing.stepMinutes![key]]),
    ),
  };
}

/** A transparent starting split: main activity longest; warm-up/exit short. */
export function suggestLessonTiming(
  lessonLength: number,
  lesson: LessonPlan,
): LessonTiming {
  const weights: Record<PrintStageKey, number> = {
    warmUp: 1,
    mainActivity: 6,
    speakingActivity: 2,
    exitTicket: 1,
  };
  const stages = printStages.filter(({ key }) => lesson[key]?.trim());
  const weight = stages.reduce((sum, { key }) => sum + weights[key], 0);
  const parts = stages.map(({ key }, order) => ({
    key,
    order,
    exact: (lessonLength * weights[key]) / weight,
    minutes: Math.floor((lessonLength * weights[key]) / weight),
  }));
  let remainder =
    lessonLength - parts.reduce((sum, part) => sum + part.minutes, 0);
  for (const part of [...parts].sort(
    (a, b) => b.exact - b.minutes - (a.exact - a.minutes) || a.order - b.order,
  )) {
    if (remainder-- > 0) part.minutes++;
  }
  return {
    lessonLength,
    stepMinutes: Object.fromEntries(
      parts.map((part) => [part.key, part.minutes]),
    ),
  };
}

export function printedTiming(timing?: LessonTiming): PrintTimings {
  return timing
    ? Object.fromEntries(
        Object.entries(timing.stepMinutes).map(([key, value]) => [
          key,
          String(value),
        ]),
      )
    : {};
}

/** Remove duration annotations while retaining narrative wait-time instructions. */
export function printedStageText(text: string) {
  return text.replace(
    /\s*\(\s*\d+(?:\s*[–—-]\s*\d+)?\s*(?:minutes?|mins?)\s*\)/gi,
    "",
  );
}
