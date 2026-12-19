import type { FunnelReason } from "./funnel-logger";

export const SCOPE_REDIRECT_MESSAGE =
  "I can help with the lesson-planning side of that. What are students being asked to do, and where are they getting stuck?";

export interface ScopeCheck {
  allowed: boolean;
  reason?: FunnelReason;
  message?: string;
}

const instructionalSignals = /\b(?:lesson|teach(?:ing)?|students?|learners?|grade (?:[1-9]|1[0-2])|classroom|class|task|learning goal|objective|read(?:ing)?|writ(?:e|ing)|text|evidence|retell|character|discussion|vocabulary|sentence|multilingual|language barrier|scaffold|support|explain|stuck|worksheet|exit ticket|unit|conference|partner)\b/i;
const clearlyUnrelatedSignals = /\b(?:weather|recipe|recipes|cook(?:ing)?|flight|hotel|travel|vacation|tax(?:es)?|stock market|coding|programming|javascript|python|relationship|dating|sports score|movie recommendation|home repair|car repair|shopping list)\b/i;
const prohibitedDecisionSignals = /\b(?:official language proficiency|proficiency score|placement|eligibility|exit decision|certif(?:y|ication)|label this student|determine (?:a )?level)\b/i;
const privateInformationSignals = /\b(?:student names?|full names?|medical records?|iep|passport|home address|phone number|email address|family documents?)\b/i;

// Match the target of a decision, not curriculum verbs or a student subject
// (for example, "Students classify rocks" or "Students explain a diagnosis").
const learner = String.raw`(?:students?|learners?|class(?:es)?|ELL?s?)`;
const determiners = String.raw`(?:(?:a|an|the|this|that|these|those|my|our|your|their|which|whether|any|multilingual|English|language)\s+){0,4}`;
const personalDecisionNoun = (noun: string) => new RegExp(
  [
    String.raw`\b${noun}\s+(?:of|for|in)\s+${determiners}${learner}\b`,
    String.raw`\b${learner}(?:['’]s|['’])?\s+(?:(?:English|language|proficiency|medical|formal|clinical)\s+){0,3}${noun}\b`,
    String.raw`\b${learner}\s+(?:has|have|with|received)\s+(?:(?:a|an|the|medical|formal|clinical)\s+){0,3}${noun}\b`,
  ].join("|"),
  "i",
);
const personalDiagnosisSignals = personalDecisionNoun(String.raw`diagnos(?:is|es)`);
const personalClassificationSignals = personalDecisionNoun("classification");
const learnerDecisionSignals = new RegExp(
  [
    String.raw`\b(?:classif(?:y|ies|ying|ied)|diagnos(?:e|es|ed|ing))\s+${determiners}${learner}\b`,
    String.raw`\b${learner}\s+(?:is|are|was|were|should be|must be)\s+(?:classified|diagnosed)\b`,
    String.raw`\b(?:classif(?:y|ying)|diagnos(?:e|ing))\s+(?:a |the )?(?:English level|language level|language proficiency|disabilit(?:y|ies)|condition)\s+(?:of|in|for)\s+${determiners}${learner}\b`,
  ].join("|"),
  "i",
);

// Diagnosing a disability or developmental condition is never in scope, whoever
// it names ("diagnose dyslexia in my child", "an ADHD diagnosis for Ahmed").
const condition = String.raw`(?:dyslexi\w*|dyscalculi\w*|dysgraphi\w*|adhd|autis\w*|asd|disabilit(?:y|ies)|(?:learning|language|speech|processing|developmental)\s+(?:disorders?|delays?|difficult(?:y|ies)|impairments?)|special\s+(?:educational\s+)?needs)`;
const conditionDiagnosisSignals = new RegExp(
  [
    String.raw`\bdiagnos\w*\b(?:\W+\w+){0,6}?\W+${condition}\b`,
    String.raw`\b${condition}(?:\W+\w+){0,3}?\W+diagnos\w*\b`,
  ].join("|"),
  "i",
);

export function checkPlanningScope(value: string): ScopeCheck {
  const normalized = value.trim();
  if (!normalized) return { allowed: true };

  if (privateInformationSignals.test(normalized) || personalDiagnosisSignals.test(normalized)) {
    return {
      allowed: false,
      reason: "private_information",
      message:
        "Please leave out student names and private information. I can help with the lesson-planning side of this: what are students being asked to do, and where are they getting stuck?",
    };
  }

  if (prohibitedDecisionSignals.test(normalized) || personalClassificationSignals.test(normalized) || learnerDecisionSignals.test(normalized) || conditionDiagnosisSignals.test(normalized)) {
    return {
      allowed: false,
      reason: "prohibited_decision",
      message:
        "Scaffold can help plan instructional support, but it cannot diagnose students or make proficiency, placement, eligibility, or exit decisions. What classroom task and observed language barrier should we work on?",
    };
  }

  if (clearlyUnrelatedSignals.test(normalized) && !instructionalSignals.test(normalized)) {
    return {
      allowed: false,
      reason: "unrelated_request",
      message: SCOPE_REDIRECT_MESSAGE,
    };
  }

  return { allowed: true };
}
