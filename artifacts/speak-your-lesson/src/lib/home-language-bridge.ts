import type { HomeLanguageBridge } from "@workspace/api-client-react";

export const BRIDGE_LABEL =
  "Translated by AI. Ask a speaker to check before printing.";
export const LANGUAGE_CHOICES = [
  "Spanish",
  "Arabic",
  "Chinese (Simplified)",
  "Korean",
  "Portuguese",
  "French",
];
const CHOICES_KEY = "scaffold-home-language-choices";
function currentLanguageLabel(language: string) {
  return language.toLowerCase() === "mandarin"
    ? "Chinese (Simplified)"
    : language;
}
export function readLanguageChoices(): string[] {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(CHOICES_KEY) || "[]",
    );
    return Array.isArray(value) &&
      value.length <= 3 &&
      value.every(
        (item) =>
          typeof item === "string" &&
          /^[\p{L}\p{M}][\p{L}\p{M} .()'-]{0,39}$/u.test(item),
      )
      ? [...new Set(value.map(currentLanguageLabel))]
      : [];
  } catch {
    return [];
  }
}
export function rememberLanguageChoices(languages: string[]) {
  try {
    localStorage.setItem(CHOICES_KEY, JSON.stringify(languages));
  } catch {
    /* Device storage is optional. */
  }
}
export function languageAttributes(language: string, text: string) {
  const codes: Record<string, string> = {
    spanish: "es",
    arabic: "ar",
    mandarin: "zh-Hans",
    "chinese (simplified)": "zh-Hans",
    chinese: "zh",
    korean: "ko",
    portuguese: "pt",
    french: "fr",
    japanese: "ja",
    urdu: "ur",
    persian: "fa",
    farsi: "fa",
    hebrew: "he",
  };
  return {
    lang: codes[language.toLowerCase()],
    dir:
      ["ar", "ur", "fa", "he"].includes(codes[language.toLowerCase()]) ||
      /[\u0590-\u08ff]/u.test(text)
        ? ("rtl" as const)
        : ("auto" as const),
  };
}
export function readHomeLanguageBridge(
  value: unknown,
): HomeLanguageBridge | undefined {
  if (!value || typeof value !== "object") return;
  const b = value as HomeLanguageBridge;
  const text = (v: unknown, max: number) =>
    typeof v === "string" && v.trim().length > 0 && v.length <= max;
  if (
    ![b.teacherMove, b.teacherMoveWhy].every((v) => text(v, 240)) ||
    !text(b.reduceWhen, 300) ||
    !Array.isArray(b.languages) ||
    b.languages.length < 1 ||
    b.languages.length > 3 ||
    b.languages.some(
      (item) =>
        !item ||
        !text(item.language, 40) ||
        !text(item.vocabularyWhy, 240) ||
        !text(item.previewWhy, 240) ||
        !Array.isArray(item.vocabulary) ||
        item.vocabulary.length > 12 ||
        item.vocabulary.some(
          (w) => !w || !text(w.english, 80) || !text(w.translation, 100),
        ) ||
        !Array.isArray(item.preview) ||
        item.preview.length > 2 ||
        item.preview.some((p) => !text(p, 240)) ||
        [item.cognateTip, item.cognateWhy, item.uncertainty].some(
          (v) => v !== undefined && !text(v, 240),
        ) ||
        Boolean(item.cognateTip) !== Boolean(item.cognateWhy) ||
        (!item.uncertainty &&
          (item.preview.length !== 2 || item.vocabulary.length === 0)),
    )
  )
    return;
  return {
    ...b,
    languages: b.languages.map((item) => ({
      ...item,
      language: currentLanguageLabel(item.language),
    })),
  };
}
export function bridgeForCopy(value: unknown): string {
  const bridge = readHomeLanguageBridge(value);
  if (!bridge) return "";
  return [
    "HOME-LANGUAGE BRIDGE",
    BRIDGE_LABEL,
    ...bridge.languages.map((item) =>
      [
        item.language,
        item.uncertainty,
        ...item.vocabulary.map(
          (word) => `${word.english} | ${word.translation}`,
        ),
        `Why: ${item.vocabularyWhy}`,
        ...item.preview,
        `Why: ${item.previewWhy}`,
        item.cognateTip,
        item.cognateWhy && `Why: ${item.cognateWhy}`,
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    bridge.teacherMove,
    `Why: ${bridge.teacherMoveWhy}`,
    `When to reduce this support: ${bridge.reduceWhen}`,
  ].join("\n\n");
}
