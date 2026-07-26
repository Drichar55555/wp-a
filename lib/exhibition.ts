export const MAX_EXHIBITION_WORDS = 5;
export const MAX_EXHIBITION_WORD_LENGTH = 20;
export const MAX_EXHIBITION_ANSWER_LENGTH = 300;
export const EXHIBITION_QUESTION_COUNT = 10;
export const MAX_EXHIBITION_STEP = 22;

export interface ExhibitionPublishedSnapshot {
  version: 1;
  habitatWords: string[];
  selfWords: string[];
  answers: Record<string, string>;
}

export function codePointLength(value: string) {
  return [...value].length;
}

export function isValidWordList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_EXHIBITION_WORDS &&
    value.every(
      (word) =>
        typeof word === "string" &&
        codePointLength(word.trim()) > 0 &&
        codePointLength(word.trim()) <= MAX_EXHIBITION_WORD_LENGTH
    )
  );
}

export function isValidExhibitionAnswers(
  value: unknown
): value is Record<string, string> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  return Object.entries(value).every(
    ([key, answer]) =>
      /^\d+$/.test(key) &&
      Number(key) >= 0 &&
      Number(key) < EXHIBITION_QUESTION_COUNT &&
      typeof answer === "string" &&
      codePointLength(answer) <= MAX_EXHIBITION_ANSWER_LENGTH
  );
}

export function normalizeAnswers(value: unknown): Record<string, string> {
  if (!isValidExhibitionAnswers(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([key, answer]) => [key, answer.trim()])
  );
}

export function normalizeWords(words: string[]) {
  return Array.from(new Set(words.map((word) => word.trim())));
}

export function isValidExhibitionStep(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_EXHIBITION_STEP
  );
}

export function parsePublishedSnapshot(
  value: unknown
): ExhibitionPublishedSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const snapshot = value as Record<string, unknown>;
  if (
    snapshot.version !== 1 ||
    !isValidWordList(snapshot.habitatWords) ||
    !isValidWordList(snapshot.selfWords) ||
    !isValidExhibitionAnswers(snapshot.answers)
  ) {
    return null;
  }

  return {
    version: 1,
    habitatWords: normalizeWords(snapshot.habitatWords),
    selfWords: normalizeWords(snapshot.selfWords),
    answers: normalizeAnswers(snapshot.answers),
  };
}
