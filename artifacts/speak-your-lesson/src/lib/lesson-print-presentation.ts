import type { LessonPlan } from "@workspace/api-client-react";

export const printStages = [
  { key: "warmUp", label: "Warm-up" },
  { key: "mainActivity", label: "Main activity" },
  { key: "speakingActivity", label: "Speaking activity" },
  { key: "exitTicket", label: "Exit ticket" },
] as const;
export type PrintStageKey = (typeof printStages)[number]["key"];
export type PrintTimings = Partial<Record<PrintStageKey, string>>;

export function printJudgment(status?: string) {
  if (status === "supported")
    return "Based on your observations. Check that it fits your class.";
  if (status === "provisional")
    return "A starting suggestion. Check what students can do first.";
  return "Check this support against what students can do now.";
}

/** Exact supplied wording only: no semantic merging or guessed importance. */
export function uniquePrintText(values: (string | undefined)[]) {
  const seen = new Set<string>();
  return values.filter((value): value is string => {
    const key = value?.trim().replace(/\s+/g, " ");
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** A listed fade condition takes precedence over the separate readiness cue. */
export function fadingListIncludesReadiness(text: string) {
  if (/^\s*Fade when:\s*\S/im.test(text)) return true;
  return text.split("\n").some((line) => {
    const item = line.match(/^\s*(?:\d+[.)]|[•*\-])\s+(.+)/)?.[1];
    return (
      item &&
      (/^(?:Only\s+)?(?:fade|remove|reduce|withdraw)\b[^.!?]*\b(?:when|once|after)\b/i.test(
        item,
      ) ||
        /^(?:when|once|after)\b[^.!?]*,\s*(?:fade|remove|reduce|withdraw)\b/i.test(
          item,
        ))
    );
  });
}

export function fadingTextIncludesAdjustment(text: string) {
  return /^\s*(?:[•*\-]|\d+[.)])?\s*Change or increase when:\s*\S/im.test(text);
}

export function splitPrintReasoning(text: string) {
  const support: string[] = [];
  const reasons: string[] = [];
  for (const block of text.split(/\n\s*\n/)) {
    let reason = "";
    for (const line of block.split("\n")) {
      if (/^\s*(?:Why(?:\s+[^:]+)?|Por qué(?:\s+[^:]+)?):/i.test(line)) {
        if (reason) reasons.push(reason);
        reason = line;
      } else if (
        reason &&
        !/^\s*(?:Teacher move|Student move|Student ownership):/i.test(line)
      ) {
        reason += "\n" + line;
      } else {
        if (reason) {
          reasons.push(reason);
          reason = "";
        }
        support.push(line);
      }
    }
    if (reason) reasons.push(reason);
    support.push("");
  }
  return { support: support.join("\n").trim(), reasons };
}

export function withoutPrintReasons(text: string) {
  return splitPrintReasoning(text).support;
}

/** Extract only an explicit materials label and its immediately following bullets. */
export function printMaterials(notes: string) {
  const lines = notes.split("\n");
  const start = lines.findIndex((line) =>
    /^\s*Materials(?: needed)?:/i.test(line),
  );
  if (start < 0) return { materials: "", notes };
  let end = start + 1;
  while (end < lines.length && /^\s*[•*\-]\s+/.test(lines[end])) end++;
  const materials = lines
    .slice(start, end)
    .join("\n")
    .replace(/^\s*Materials(?: needed)?:\s*/i, "")
    .trim();
  return materials
    ? {
        materials,
        notes: [...lines.slice(0, start), ...lines.slice(end)]
          .join("\n")
          .trim(),
      }
    : { materials: "", notes };
}

/** Only explicit task wording chooses oral prompts; titles never set the mode. */
export function isOralStudentTask(lesson: LessonPlan): boolean {
  const oral = /\b(?:oral(?:ly)?|retell(?:ing)?|speak(?:ing)?|spoken|discuss(?:ion)?|talk(?:ing)?|tell|say)\b/i;
  const written = /\b(?:write|writing|written|draft|drafting|compose)\b/i;
  const task = `${lesson.contentObjective} ${lesson.languageObjective} ${lesson.mainActivity} ${lesson.exitTicket}`;
  // Retelling can be written. Check the complete task before choosing oral prompts.
  return oral.test(task) && !written.test(task);
}

function hasSuppliedMeasurements(lesson: LessonPlan): boolean {
  // Require explicit supplied/recorded data beside a value. Incidental numbers
  // in equipment or drawing directions cannot establish observational evidence.
  const task = `${lesson.contentObjective}\n${lesson.mainActivity}\n${lesson.exitTicket}`;
  const dataLabel = /\b(?:supplied|given|recorded|measured|observed)\s+(?:(?:water[- ]level|remaining|initial|final|water|volume|mass|temperature)\s+){0,3}(?:readings?|measurements?|data|results|volume|mass|temperature)\b/i;
  return task.split(/[!?;\n]|\.(?=\s|$)/).some(clause => {
    if (/\b(?:no|not|without|missing|unavailable)\b/i.test(clause)) return false;
    const quantities = clause.matchAll(/\b\d+(?:[.,]\d+)?\s*(?:ml|litres?|liters?|l|mm|cm|mg|kg|g|°\s*[cf])\b/gi);
    return [...quantities].some(match => {
      const before = clause.slice(0, match.index);
      const after = clause.slice(match.index! + match[0].length);
      return dataLabel.test(before) && !/\b(?:draw|sketch|label)\b/i.test(before) &&
        !/^[-\s]*(?:[a-z]+[-\s]+){0,3}(?:beakers?|bottles?|containers?|cylinders?|cups?|arrows?|lines?|labels?)\b/i.test(after);
    });
  });
}

export function studentPrintPrompts(lesson: LessonPlan) {
  const goal = lesson.contentObjective.trim();
  // Narrow, explicit matches to the goal; titles/book names never establish a task.
  if (
    /character/i.test(goal) &&
    /actions?/i.test(goal) &&
    /reveal|show/i.test(goal) &&
    /evidence|detail|text/i.test(`${goal} ${lesson.languageObjective}`)
  ) {
    return {
      title: "What does the character’s action show?",
      checklist: [
        "Name the action.",
        "Say what it reveals.",
        "Give a detail from the text.",
      ],
    };
  }
  if (
    /introduction/i.test(goal) &&
    /conclusion/i.test(goal) &&
    /(?:\b(?:will|can|and|then|to|students?)\s+(?:draft|write)\b|^(?:draft|write)\b)/i.test(
      goal,
    ) &&
    !/\b(?:not|never|without)\s+(?:fully\s+)?(?:draft|write)\b/i.test(goal)
  ) {
    return {
      title: "My introduction and conclusion",
      checklist: /literary essay|interpretation/i.test(goal)
        ? [
            "State my claim and preview reasons.",
            "Return to my claim in the conclusion.",
            "Explain why my interpretation matters.",
          ]
        : [
            "Write my introduction.",
            "Write my conclusion.",
            "Check that both express my main idea.",
          ],
    };
  }
  if (
    /compar|greater|less/i.test(goal) &&
    /fractions?/i.test(goal) &&
    /same[- ]denominator/i.test(goal)
  ) {
    return {
      title: "Which fraction is greater?",
      checklist: [
        "Compare the fractions.",
        "Explain how I know.",
        "Check that the parts are the same size.",
      ],
    };
  }
  if (
    /explain/i.test(goal) &&
    /evaporat|water vapor/i.test(goal) &&
    /measurement|observations?/i.test(goal)
  ) {
    return {
      title: "Where did the water go?",
      checklist: [
        "Describe what I observed.",
        "Explain where the water went.",
        hasSuppliedMeasurements(lesson) ? "Use a measurement as evidence." : "Use a detail as evidence.",
      ],
    };
  }
  const task = goal.replace(
    /^students?\s+(?:will\s+|can\s+)?(?:be able to\s+)?/i,
    "",
  );
  return {
    title:
      task && task.length <= 90
        ? task.charAt(0).toLocaleUpperCase() + task.slice(1).replace(/\.$/, "")
        : "My ideas, in my own words",
    checklist: isOralStudentTask(lesson) ? [
      "Use a frame if it helps.",
      "Say, point to or show my idea.",
      "Check that my idea makes sense.",
    ] : [
      "Use a frame if it helps.",
      "Choose words that express my idea.",
      "Read my sentence and check the meaning.",
    ],
  };
}
