// Synthetic size boundaries only. This is not lesson content or translation evidence.
let callIndex = 0;
export function boundaryText(
  length,
  alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
) {
  let seed = 0x7f31ab29 ^ length ^ Math.imul(++callIndex, 0x9e3779b1);
  return Array.from({ length }, () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return alphabet[(seed >>> 0) % alphabet.length];
  }).join("");
}
const arabic = Array.from({ length: 42 }, (_, i) =>
  String.fromCharCode(0x0621 + i),
).join("");
const chinese = Array.from({ length: 6000 }, (_, i) =>
  String.fromCharCode(0x4e00 + i),
).join("");
export function largestBridge() {
  const vocabulary = Array.from({ length: 12 }, (_, i) => ({
    english: `${i} ${boundaryText(80)}`.slice(0, 80),
  }));
  return {
    languages: [
      ["Spanish", undefined],
      ["Arabic", arabic],
      ["Chinese (Simplified)", chinese],
    ].map(([language, alphabet]) => ({
      language,
      vocabulary: vocabulary.map(({ english }, i) => ({
        english,
        translation: boundaryText(100 + i, alphabet).slice(0, 100),
      })),
      vocabularyWhy: boundaryText(240),
      preview: [
        boundaryText(240, alphabet),
        boundaryText(241, alphabet).slice(0, 240),
      ],
      previewWhy: boundaryText(240),
      cognateTip: boundaryText(240),
      cognateWhy: boundaryText(240),
    })),
    teacherMove: boundaryText(240),
    teacherMoveWhy: boundaryText(240),
    reduceWhen: boundaryText(300),
  };
}
