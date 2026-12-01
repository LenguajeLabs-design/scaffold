import {
  GenerateLessonPlanResponse,
  type LessonPlan,
} from "@workspace/api-zod";

const xraySchema = GenerateLessonPlanResponse.shape.lessonXray.unwrap();
const demandSchema = xraySchema.shape.demands.element.omit({
  lineStart: true,
  lineEnd: true,
});
const moveSchema = xraySchema.shape.moves.element;
type Xray = NonNullable<LessonPlan["lessonXray"]>;

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Normalized text plus offsets back into the original, including CRLF lines. */
function normalize(text: string) {
  let value = "";
  const starts: number[] = [],
    ends: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let character = text[i].replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
    if (/\s/u.test(character)) {
      if (!value) continue;
      if (value.endsWith(" ")) {
        ends[ends.length - 1] = i + 1;
        continue;
      }
      character = " ";
    }
    value += character;
    starts.push(i);
    ends.push(i + 1);
  }
  if (value.endsWith(" ")) {
    value = value.slice(0, -1);
    starts.pop();
    ends.pop();
  }
  return { value, starts, ends };
}

export function matchSourceQuote(source: string, quote: string) {
  const normalized = normalize(source);
  const needle = normalize(quote).value;
  if (!needle) return null;
  const match = normalized.value.indexOf(needle);
  if (match < 0) return null;
  const start = normalized.starts[match],
    end = normalized.ends[match + needle.length - 1];
  const lineAt = (offset: number) =>
    source.slice(0, offset).split(/\r\n|\r|\n/).length;
  return {
    sourceQuote: source.slice(start, end).replace(/\s+/gu, " ").trim(),
    lineStart: lineAt(start),
    lineEnd: lineAt(end - 1),
  };
}

/** A malformed/misquoted optional X-ray never discards a usable base plan. */
export function sanitizeLessonXray(
  value: unknown,
  source: string,
): Xray | undefined {
  if (!source.trim() || !record(value) || !Array.isArray(value.demands)) return;
  const demands: Xray["demands"] = [];
  const ids = new Set<string>();
  for (const candidate of value.demands.slice(0, 5)) {
    const parsed = demandSchema.safeParse(candidate);
    if (!parsed.success || ids.has(parsed.data.id)) continue;
    const match = matchSourceQuote(source, parsed.data.sourceQuote);
    if (!match) continue;
    const verified = xraySchema.shape.demands.element.safeParse({
      ...parsed.data,
      ...match,
    });
    if (!verified.success) continue;
    ids.add(verified.data.id);
    demands.push(verified.data);
  }
  if (demands.length < 2) return;
  const moves: Xray["moves"] = [];
  for (const candidate of (Array.isArray(value.moves) ? value.moves : []).slice(
    0,
    2,
  )) {
    if (!record(candidate) || !Array.isArray(candidate.demandIds)) continue;
    const parsed = moveSchema.safeParse({
      ...candidate,
      demandIds: [
        ...new Set(
          candidate.demandIds.filter(
            (id) => typeof id === "string" && ids.has(id),
          ),
        ),
      ],
    });
    if (parsed.success) moves.push(parsed.data);
  }
  const parsed = xraySchema.safeParse({ demands, moves });
  return parsed.success ? parsed.data : undefined;
}

export function validateLessonPlanOutput(
  value: unknown,
  source = "",
): LessonPlan {
  const raw = record(value) ? value : {};
  const { lessonXray, ...base } = raw;
  const parsed = GenerateLessonPlanResponse.safeParse(base);
  if (!parsed.success) throw new Error("Invalid lesson output");
  const verified = sanitizeLessonXray(lessonXray, source);
  if (verified) {
    verified.moves = verified.moves.map((move) => ({
      ...move,
      printables: [...new Set(move.printables)].filter(
        (item) =>
          (item !== "frames" ||
            parsed.data.sentenceFrames.some((frame) => frame.trim())) &&
          (item !== "word_bank" ||
            parsed.data.keyVocabulary.some((word) => word.trim())),
      ),
    }));
  }
  return { ...parsed.data, ...(verified ? { lessonXray: verified } : {}) };
}
