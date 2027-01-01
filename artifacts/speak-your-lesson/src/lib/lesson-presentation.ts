import type { LessonPlan } from "@workspace/api-client-react";
import type { PlanningDiagnosis } from "./planning-diagnosis";

/** Match wording, never topic similarity. Keep the original frame for display/copy. */
function normalizedFrameText(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}_]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function matchingSentenceFrame(
  teachingMove: string,
  frames: string[],
): string | undefined {
  const move = ` ${normalizedFrameText(teachingMove)} `;
  const matches = new Set<string>();
  for (const frame of frames) {
    const normalized = normalizedFrameText(frame);
    // A short connector or blank alone cannot establish a clear match.
    const words = normalized.split(" ").filter((word) => /\p{L}/u.test(word));
    if (words.length >= 3 && move.includes(` ${normalized} `)) {
      matches.add(frame);
    }
  }
  return matches.size === 1 ? matches.values().next().value : undefined;
}

/** An explicit link, or exactly one quoted legacy frame, identifies the move. */
export function teachingMoveFrame(lesson: LessonPlan): string | undefined {
  if (lesson.teachingMoveFrame !== undefined) {
    return lesson.sentenceFrames.includes(lesson.teachingMoveFrame) && lesson.teachingMoveFrame.trim()
      ? lesson.teachingMoveFrame : undefined;
  }
  return matchingSentenceFrame(lesson.scaffoldPlan, lesson.sentenceFrames);
}

export const lessonSupportLabels: Record<string, string> = {
  "1": "Intensive language support",
  "2": "High language support",
  "3": "Moderate language support",
  "4": "Targeted language support",
  "5": "Light language support",
  "6": "Independent access",
};

export function judgmentLabel(diagnosis: PlanningDiagnosis): string {
  if (diagnosis.judgmentStatus === "supported")
    return "Linked to supplied observations; teacher review required.";
  if (diagnosis.judgmentStatus === "provisional")
    return "Provisional; check the barrier.";
  return "Before teaching, check this support against what students can do now.";
}

/** Show complete sentences from supplied reasons; keep the full notes available for review. */
export function supportReasons(
  lesson: LessonPlan,
  diagnosis: PlanningDiagnosis,
): string[] {
  const move = diagnosis.chosenScaffold?.trim() || lesson.scaffoldPlan;
  const explicit = move.split("\n").flatMap((line) => {
    const match = line
      .trim()
      .match(/^(?:Why(?:\s+[^:]+)?|Por qué(?:\s+[^:]+)?):\s*(.+)$/i);
    return match ? [line.trim()] : [];
  });
  const source = explicit.length ? explicit : [diagnosis.likelyBarrier];
  if (typeof Intl.Segmenter === "undefined") {
    return [
      ...new Set(
        source.filter((text) => text?.trim()).map((text) => text.trim()),
      ),
    ];
  }
  const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });
  return [
    ...new Set(
      source
        .filter((text) => text?.trim())
        .map((text) => [...sentences.segment(text.trim())][0].segment.trim()),
    ),
  ];
}

/** Use an existing summary or an explicitly delimited first move; never cut prose by length. */
export function lessonQuickGuide(
  lesson: LessonPlan,
  diagnosis: PlanningDiagnosis,
) {
  const fullMove =
    diagnosis.chosenScaffold?.trim() || lesson.scaffoldPlan || lesson.warmUp;
  const explicitTeacherMove = fullMove
    .match(
      /(?:^|\n)Teacher move:\s*([\s\S]*?)(?=\n(?:Student move|Student ownership):|$)/i,
    )?.[1]
    ?.trim();
  const move =
    fullMove === lesson.scaffoldPlan && lesson.scaffoldSummary?.trim()
      ? lesson.scaffoldSummary.trim()
      : explicitTeacherMove || fullMove.trim().split(/\n\s*\n/)[0];
  const fadeCue = lesson.scaffoldFadingPlan
    ?.split("\n")
    .map((line) => line.replace(/^\s*\d+\.\s*/, "").trim())
    .find((line) => /^Fade (?:when|support when)\b/i.test(line));
  return {
    goal: lesson.contentObjective || diagnosis.learningGoal,
    fullMove,
    move,
    frame: fullMove === lesson.scaffoldPlan ? teachingMoveFrame(lesson) : matchingSentenceFrame(fullMove, lesson.sentenceFrames),
    watch:
      diagnosis.evidenceToGather?.trim() ||
      lesson.formativeAssessment?.trim() ||
      "",
    fade: diagnosis.fadeWhen?.trim() || fadeCue || "",
    change: diagnosis.changeOrIncreaseWhen?.trim() || "",
  };
}

/** A narrow, reviewable check for an explicit planning-only goal versus student drafting. */
export function expectationMismatch(lesson: LessonPlan) {
  const planningOnly = /\bplan\s*\(\s*not\s+(?:fully\s+)?draft\s*\)/i;
  if (!planningOnly.test(lesson.contentObjective)) return null;
  const fields = [
    lesson.languageObjective,
    lesson.mainActivity,
    lesson.exitTicket,
  ];
  const drafting = fields.some((text) =>
    text
      .split(/[.!?\n]+/)
      .some(
        (line) =>
          (/\bstudents?\b[^.!?\n]*\bdraft\b/i.test(line) ||
            /\bstudents?\b[^.!?\n]*\bwrite\b[^.!?\n]*\b(?:sentences?|introductions?|conclusions?|paragraphs?|essays?)\b/i.test(
              line,
            )) &&
          !/\b(?:not|without|never)\s+(?:fully\s+)?(?:draft|write)/i.test(line),
      ),
  );
  if (!drafting) return null;
  return {
    message:
      "The content objective limits work to planning, while the language objective or lesson steps ask students to draft. Confirm the expected work before teaching.",
    draftingGoal: lesson.contentObjective.replace(planningOnly, "draft"),
  };
}
