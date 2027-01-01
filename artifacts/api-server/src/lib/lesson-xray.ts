import {
  GenerateLessonPlanResponse,
  type LessonPlan,
} from "@workspace/api-zod";

const xraySchema = GenerateLessonPlanResponse.shape.lessonXray.unwrap();
const moveSchema = xraySchema.shape.moves.element;
const MAX_QUOTE_LENGTH = 180;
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
  const lineAt = (offset: number) =>
    source.slice(0, offset).split(/\r\n|\r|\n/).length;
  const fromRange = (first: number, last: number) => {
    const start = normalized.starts[first],
      end = normalized.ends[last - 1];
    const sourceQuote = source.slice(start, end).replace(/\s+/gu, " ").trim();
    if (sourceQuote.length > MAX_QUOTE_LENGTH) return null;
    return { sourceQuote, lineStart: lineAt(start), lineEnd: lineAt(end - 1) };
  };
  const exact = normalized.value.indexOf(needle);
  if (exact >= 0) return fromRange(exact, exact + needle.length);
  if (!/(?:\.{3,}|…)/u.test(needle)) return null;

  const pieces = needle
    .split(/(?:\.{3,}|…)+/u)
    .map((piece) => piece.trim())
    .filter(Boolean);
  // Expand only ordered, substantial pieces in one short paragraph. Restore
  // every intervening source word, including qualifications or negations.
  if (pieces.length > 1 && pieces.every((piece) => piece.length >= 8)) {
    for (
      let first = normalized.value.indexOf(pieces[0]);
      first >= 0;
      first = normalized.value.indexOf(pieces[0], first + 1)
    ) {
      let end = first + pieces[0].length;
      let matched = true;
      for (const piece of pieces.slice(1)) {
        const next = normalized.value.indexOf(piece, end);
        if (next < 0 || next + piece.length - first > MAX_QUOTE_LENGTH) {
          matched = false;
          break;
        }
        end = next + piece.length;
      }
      if (!matched) continue;
      const passage = source
        .slice(normalized.starts[first], normalized.ends[end - 1])
        .replace(/\r\n?/g, "\n");
      if (/\n[^\S\n]*\n/u.test(passage)) continue;
      const expanded = fromRange(first, end);
      if (expanded) return expanded;
    }
  }
  // No stitching across a long gap, paragraphs, or reversed pieces. Retain
  // just the longest independently matching piece that fits the contract.
  for (const piece of pieces
    .filter((piece) => piece.length >= 8 && piece.length <= MAX_QUOTE_LENGTH)
    .sort((a, b) => b.length - a.length)) {
    const first = normalized.value.indexOf(piece);
    if (first >= 0) return fromRange(first, first + piece.length);
  }
  return null;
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
    if (!record(candidate) || typeof candidate.sourceQuote !== "string")
      continue;
    const match = matchSourceQuote(source, candidate.sourceQuote);
    if (!match) continue;
    const verified = xraySchema.shape.demands.element.safeParse({
      ...candidate,
      ...match,
    });
    if (!verified.success || ids.has(verified.data.id)) continue;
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
  // Only the separate bridge request has explicitly chosen home languages.
  // A normal lesson generation must never invent this optional saved field.
  const { lessonXray, homeLanguageBridge: _unrequestedBridge, ...base } = raw;
  const parsed = GenerateLessonPlanResponse.safeParse(base);
  if (!parsed.success) throw new Error("Invalid lesson output");
  if (parsed.data.teachingMoveFrame !== undefined &&
      !parsed.data.sentenceFrames.includes(parsed.data.teachingMoveFrame)) {
    delete parsed.data.teachingMoveFrame;
  }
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
