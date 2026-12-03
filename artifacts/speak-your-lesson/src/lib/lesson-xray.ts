import type { LessonPlan, LessonXray } from "@workspace/api-client-react";

export const XRAY_TITLE = "What this lesson asks students to do with language";
export const PRINTABLE_LABELS = {
  frames: "Sentence frames",
  word_bank: "Word bank",
  checklist: "Checklist",
  writing_lines: "Writing lines",
} as const;
const modes = new Set(["speaking", "listening", "reading", "writing"]);
const text = (value: unknown, max: number, allowEmpty = false) =>
  typeof value === "string" &&
  (allowEmpty || value.trim().length > 0) &&
  value.length <= max;
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Old or malformed optional data hides the section, never the saved plan. */
export function readLessonXray(
  value: unknown,
  allowEmpty = false,
): LessonXray | undefined {
  if (
    !record(value) ||
    !Array.isArray(value.demands) ||
    !Array.isArray(value.moves)
  )
    return;
  if (
    value.demands.length < 2 ||
    value.demands.length > 5 ||
    value.moves.length < 1 ||
    value.moves.length > 2
  )
    return;
  const ids = new Set<string>();
  for (const demand of value.demands) {
    if (
      !record(demand) ||
      !text(demand.id, 24) ||
      ids.has(demand.id as string) ||
      !text(demand.description, 160, allowEmpty) ||
      !text(demand.sourceQuote, 180) ||
      !Array.isArray(demand.modes) ||
      !demand.modes.length ||
      demand.modes.length > 4 ||
      !demand.modes.every((mode) => modes.has(mode)) ||
      !Number.isInteger(demand.lineStart) ||
      !Number.isInteger(demand.lineEnd) ||
      Number(demand.lineStart) < 1 ||
      Number(demand.lineEnd) < Number(demand.lineStart)
    )
      return;
    ids.add(demand.id as string);
  }
  for (const move of value.moves) {
    if (
      !record(move) ||
      !text(move.action, 300, allowEmpty) ||
      !text(move.why, 240, allowEmpty) ||
      !Array.isArray(move.demandIds) ||
      !move.demandIds.length ||
      move.demandIds.length > 5 ||
      !move.demandIds.every((id) => ids.has(id)) ||
      !Array.isArray(move.printables) ||
      move.printables.length > 4 ||
      !move.printables.every(
        (item) =>
          typeof item === "string" && Object.hasOwn(PRINTABLE_LABELS, item),
      )
    )
      return;
  }
  return value as unknown as LessonXray;
}

export function cleanLessonXray(lesson: LessonPlan): LessonPlan {
  if (lesson.lessonXray === undefined) return lesson;
  const { lessonXray, ...base } = lesson;
  const xray = readLessonXray(lessonXray);
  return xray ? { ...base, lessonXray: xray } : base;
}

export function quoteLines(demand: LessonXray["demands"][number]) {
  return demand.lineStart === demand.lineEnd
    ? `Line ${demand.lineStart}`
    : `Lines ${demand.lineStart}–${demand.lineEnd}`;
}
export function formatLessonXrayForCopy(value: unknown): string {
  const xray = readLessonXray(value);
  if (!xray) return "";
  return [
    XRAY_TITLE,
    "Likely demands from your lesson text, not observations of learners.",
    ...xray.demands.map(
      (demand, i) =>
        `${i + 1}. ${demand.description} (${demand.modes.join(", ")})\n${quoteLines(demand)}: “${demand.sourceQuote}”`,
    ),
    "Suggested moves",
    ...xray.moves.map(
      (move, i) =>
        `${i + 1}. ${move.action}\nWhy: ${move.why}${move.printables.length ? `\nStudent page: ${move.printables.map((item) => PRINTABLE_LABELS[item]).join(", ")}` : ""}`,
    ),
  ].join("\n\n");
}

export function finishLessonXrayEdits(value: unknown): LessonXray | undefined {
  const xray = readLessonXray(value, true);
  if (!xray) return;
  const demands = xray.demands.filter((item) => item.description.trim());
  const ids = new Set(demands.map((item) => item.id));
  const moves = xray.moves
    .filter((item) => item.action.trim() && item.why.trim())
    .map((item) => ({
      ...item,
      demandIds: item.demandIds.filter((id) => ids.has(id)),
    }))
    .filter((item) => item.demandIds.length);
  return readLessonXray({ demands, moves });
}
