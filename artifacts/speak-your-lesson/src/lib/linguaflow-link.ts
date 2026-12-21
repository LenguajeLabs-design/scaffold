// LinguaFlow is the owner's mentor-text workspace. The link pre-fills class-level
// lesson details only (grade, topic and key words), never anything about students.
// LinguaFlow reads these once and then removes them from its address bar.
const LINGUAFLOW_CREATE_URL = "https://www.readlinguaflow.com/teachers/create";
const MAX_TOPIC = 160;
const MAX_WORDS = 12;
const MAX_WORD = 40;

export function linguaflowCreateUrl(details: {
  gradeLevel?: string;
  topic?: string;
  keyVocabulary?: string[];
}): string {
  const url = new URL(LINGUAFLOW_CREATE_URL);
  url.searchParams.set("from", "scaffold");
  const grade = details.gradeLevel?.trim();
  const topic = details.topic?.trim().slice(0, MAX_TOPIC);
  const words = (details.keyVocabulary ?? [])
    .map((word) => word.replace(/,/g, " ").trim().slice(0, MAX_WORD))
    .filter(Boolean)
    .slice(0, MAX_WORDS);
  if (grade) url.searchParams.set("grade", grade);
  if (topic) url.searchParams.set("topic", topic);
  if (words.length) url.searchParams.set("vocab", words.join(","));
  return url.toString();
}
