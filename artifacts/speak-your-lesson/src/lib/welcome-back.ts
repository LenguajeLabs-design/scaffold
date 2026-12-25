import { observations, supportChoice } from "./lesson-check-in";
import { localPlanningDate, type SupportChoice } from "./plan-settings";

export type LessonObservation = (typeof observations)[number];

/**
 * The plan to ask about when a teacher comes back: their newest one, once its
 * day has passed. A plan made today hasn't been taught yet, so we don't ask.
 */
export function planToAskAbout<T extends { savedAt: string }>(
  plans: readonly T[],
  now = new Date(),
): T | undefined {
  const newest = plans[0];
  if (!newest) return;
  const savedAt = new Date(newest.savedAt);
  if (Number.isNaN(savedAt.getTime())) return;
  return localPlanningDate(savedAt) < localPlanningDate(now)
    ? newest
    : undefined;
}

const OBSERVATION_NOTES: Record<LessonObservation["id"], string> = {
  independent:
    "In my last lesson, the students I was watching explained their thinking in their own words without the frame.",
  with_frame:
    "In my last lesson, the students I was watching used the sentence frame and added their own idea.",
  copied:
    "In my last lesson, the students I was watching copied the frame or model without adding their own idea.",
  not_yet:
    "In my last lesson, the students I was watching didn't say or write much yet.",
};
const CHOICE_NOTES: Record<SupportChoice, string> = {
  fade: "For the next lesson, I want to try less written prompting.",
  hold: "For the next lesson, I want to keep the support available.",
  increase:
    "For the next lesson, I want partner rehearsal first and one focused frame.",
};

/** Plain, class-level wording the teacher can read and change before sending. */
export function carriedNote(
  choice: SupportChoice,
  observation?: LessonObservation,
): string {
  return [observation && OBSERVATION_NOTES[observation.id], CHOICE_NOTES[choice]]
    .filter(Boolean)
    .join(" ");
}

/** Swaps an earlier carried note for the new one and keeps the teacher's text. */
export function withCarriedNote(
  notes: string,
  note: string,
  previous?: string,
): string {
  const own = (previous ? notes.replace(previous, "") : notes).trim();
  return own ? `${note}\n${own}` : note;
}

export function carriedSummary(
  choice: SupportChoice,
  observation?: LessonObservation,
) {
  const { label, why } = supportChoice(choice);
  return { label, why: observation?.why ?? why };
}
