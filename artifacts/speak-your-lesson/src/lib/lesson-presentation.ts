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
  const matches = new Map<string, string>();
  for (const frame of frames) {
    const normalized = normalizedFrameText(frame);
    // A short connector or blank alone cannot establish a clear match.
    const words = normalized.split(" ").filter((word) => /\p{L}/u.test(word));
    if (words.length >= 3 && move.includes(` ${normalized} `)) {
      matches.set(normalized, frame);
    }
  }
  return matches.size === 1 ? matches.values().next().value : undefined;
}
