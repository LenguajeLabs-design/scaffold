import { matchingSentenceFrame } from "./lesson-presentation";
import type { LessonPlan } from "@workspace/api-client-react";
import type { SupportChoice } from "./plan-settings";
import { isOralStudentTask, studentPrintPrompts } from "./lesson-print-presentation";

export const observations = [
  {
    id: "independent",
    label: "Explained in their own words without the frame",
    choice: "fade",
    why: "Try removing the full frame because the students you watched explained their thinking without it.",
  },
  {
    id: "with_frame",
    label: "Used the frame and added their own idea",
    choice: "hold",
    why: "Keep the frame available because it helped the students you watched express their own thinking.",
  },
  {
    id: "copied",
    label: "Copied the frame or model without their own idea",
    choice: "increase",
    why: "Try partner rehearsal with one focused frame because copying has not yet shown the students’ own thinking.",
  },
  {
    id: "not_yet",
    label: "Didn't say or write much yet",
    choice: "hold",
    why: "Keep support available and invite a brief partner rehearsal because limited output does not yet show what students understand.",
  },
] as const;
export const supportChoices: {
  choice: SupportChoice;
  label: string;
  why: string;
  preparation: string;
}[] = [
  {
    choice: "fade",
    label: "Fade",
    why: "Try less written prompting while keeping the same thinking goal and checking how students respond.",
    preparation:
      "Keep the original frames nearby if students need a cue again.",
  },
  {
    choice: "hold",
    label: "Hold",
    why: "Keep the current support available while gathering another example of students expressing their own ideas.",
    preparation:
      "Invite a brief partner rehearsal and listen before changing the support.",
  },
  {
    choice: "increase",
    label: "Increase",
    why: "Offer more focused interaction and one useful frame while students choose their own ideas and wording.",
    preparation:
      "Invite partner rehearsal before writing. If needed, co-write a shorter model for a parallel example, then return the thinking to students.",
  },
];
export function supportChoice(choice: SupportChoice) {
  return supportChoices.find((item) => item.choice === choice)!;
}

/** Curate complete existing materials; never cut a frame or supply an answer. */
export function nextStudentMaterials(
  lesson: LessonPlan,
  choice: SupportChoice,
) {
  let remaining = 180;
  const preferred =
    choice === "increase" &&
    matchingSentenceFrame(lesson.scaffoldPlan, lesson.sentenceFrames);
  const candidates = preferred
    ? [
        preferred,
        ...lesson.sentenceFrames.filter((frame) => frame !== preferred),
      ]
    : lesson.sentenceFrames;
  const frames =
    choice === "fade"
      ? []
      : candidates
          .filter((frame) => {
            const text = frame.trim();
            if (!text || text.length > 140 || text.length > remaining)
              return false;
            remaining -= text.length;
            return true;
          })
          .slice(0, choice === "increase" ? 1 : 3);
  let wordBudget = 84;
  const words = lesson.keyVocabulary
    .filter((word) => {
      if (!word.trim() || word.length > 28 || word.length > wordBudget) return false;
      wordBudget -= word.length;
      return true;
    })
    .slice(0, 5);
  const prompts = studentPrintPrompts(lesson);
  const checklist = prompts.checklist.map((item) =>
    choice === "fade" && item === "Use a frame if it helps."
      ? "Explain my idea in my own words."
      : item,
  );
  if (choice === "increase")
    checklist.unshift(isOralStudentTask(lesson) ? "Say, point to or show my idea to a partner." : "Say my idea to a partner before writing.");
  return { frames, words, title: prompts.title, checklist };
}
