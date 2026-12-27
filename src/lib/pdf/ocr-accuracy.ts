export interface OcrAccuracyProfile {
  wordErrorRate: number;
  characterErrorRate: number;
  wordAccuracy: number;
  characterAccuracy: number;
  expectedWords: number;
  recognizedWords: number;
  expectedCharacters: number;
  recognizedCharacters: number;
}

export interface OcrAccuracyReport {
  diplomatic: OcrAccuracyProfile;
  normalized: OcrAccuracyProfile;
  lineSequenceErrorRate: number;
  /** Reordering among correctly recognized words; null when no words can be aligned. */
  wordOrderErrorRate: number | null;
  wordOrderComparedWords: number;
}

function editDistance(
  expected: readonly string[],
  actual: readonly string[],
  substitutionCost: (expectedValue: string, actualValue: string) => number = (left, right) =>
    left === right ? 0 : 1
): number {
  let previous = Array.from({ length: actual.length + 1 }, (_, index) => index);

  for (let row = 1; row <= expected.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= actual.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + substitutionCost(expected[row - 1], actual[column - 1])
      );
    }
    previous = current;
  }

  return previous[actual.length];
}

function measureProfile(
  expectedWords: string[],
  actualWords: string[],
  expectedCharacters: string[],
  actualCharacters: string[]
): OcrAccuracyProfile {
  const wordErrors = editDistance(expectedWords, actualWords);
  const characterErrors = editDistance(expectedCharacters, actualCharacters, (expected, actual) =>
    expected === '\uFFFD' || expected === actual ? 0 : 1
  );
  const wordErrorRate = expectedWords.length ? wordErrors / expectedWords.length : 0;
  const characterErrorRate = expectedCharacters.length
    ? characterErrors / expectedCharacters.length
    : 0;

  return {
    wordErrorRate,
    characterErrorRate,
    wordAccuracy: Math.max(0, 1 - wordErrorRate),
    characterAccuracy: Math.max(0, 1 - characterErrorRate),
    expectedWords: expectedWords.length,
    recognizedWords: actualWords.length,
    expectedCharacters: expectedCharacters.length,
    recognizedCharacters: actualCharacters.length
  };
}


function measureWordOrder(expectedWords: string[], actualWords: string[]) {
  const expectedFrequency = new Map<string, number>();
  const actualFrequency = new Map<string, number>();
  for (const word of expectedWords) {
    expectedFrequency.set(word, (expectedFrequency.get(word) ?? 0) + 1);
  }
  for (const word of actualWords) {
    actualFrequency.set(word, (actualFrequency.get(word) ?? 0) + 1);
  }

  let comparedWords = 0;
  for (const [word, count] of expectedFrequency) {
    comparedWords += Math.min(count, actualFrequency.get(word) ?? 0);
  }
  if (comparedWords === 0) {
    return { errorRate: null, comparedWords: 0 };
  }

  // LCS isolates relative ordering among words recognized correctly on both sides.
  // Substitutions, insertions and omissions remain the responsibility of WER.
  const previousRows = new Array<number>(actualWords.length + 1).fill(0);
  for (const expectedWord of expectedWords) {
    let previousDiagonal = 0;
    for (let column = 1; column <= actualWords.length; column += 1) {
      const previousValue = previousRows[column];
      previousRows[column] =
        expectedWord === actualWords[column - 1]
          ? previousDiagonal + 1
          : Math.max(previousRows[column], previousRows[column - 1]);
      previousDiagonal = previousValue;
    }
  }

  return {
    errorRate: Number((1 - previousRows[actualWords.length] / comparedWords).toFixed(6)),
    comparedWords
  };
}

function normalizedLines(value: string): string[] {
  return value
    .split(/\r?\n/u)
    .map((line) => normalizedText(line))
    .filter(Boolean);
}

function diplomaticText(value: string): string {
  return value.normalize('NFC').replace(/\s+/gu, ' ').trim();
}

function normalizedText(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleUpperCase('en')
    .replace(/[^\p{L}\p{N}\uFFFD]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * Report both diplomatic (case, punctuation and spacing retained) and
 * normalized (NFKC, case-folded, punctuation-insensitive) OCR error rates.
 * U+FFFD in the reference transcription is treated as an unknown glyph for
 * character scoring only; it is not silently removed from the denominator.
 */
export function measureOcrAccuracy(expectedText: string, actualText: string): OcrAccuracyReport {
  const expectedDiplomatic = diplomaticText(expectedText);
  const actualDiplomatic = diplomaticText(actualText);
  const expectedNormalized = normalizedText(expectedText);
  const actualNormalized = normalizedText(actualText);

  const expectedNormalizedWords = expectedNormalized ? expectedNormalized.split(' ') : [];
  const actualNormalizedWords = actualNormalized ? actualNormalized.split(' ') : [];
  const wordOrder = measureWordOrder(expectedNormalizedWords, actualNormalizedWords);

  return {
    diplomatic: measureProfile(
      expectedDiplomatic ? expectedDiplomatic.split(' ') : [],
      actualDiplomatic ? actualDiplomatic.split(' ') : [],
      Array.from(expectedDiplomatic),
      Array.from(actualDiplomatic)
    ),
    normalized: measureProfile(
      expectedNormalized ? expectedNormalized.split(' ') : [],
      actualNormalized ? actualNormalized.split(' ') : [],
      Array.from(expectedNormalized.replace(/ /g, '')),
      Array.from(actualNormalized.replace(/ /g, ''))
    ),
    // This sequence score intentionally reflects both line order and line segmentation.
    lineSequenceErrorRate: (() => {
      const expectedLines = normalizedLines(expectedText);
      const actualLines = normalizedLines(actualText);
      return expectedLines.length
        ? editDistance(expectedLines, actualLines) / expectedLines.length
        : 0;
    })(),
    wordOrderErrorRate: wordOrder.errorRate,
    wordOrderComparedWords: wordOrder.comparedWords
  };
}
