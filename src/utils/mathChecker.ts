import { Exercise } from '../types';

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';

/**
 * Normalize student numeric input:
 * - Convert Thai digits (๐-๙) to Arabic digits (0-9)
 * - Strip spaces and thousand-separator commas
 */
export function normalizeNumericInput(raw: string): string {
  const converted = raw.replace(/[๐-๙]/g, (ch) => String(THAI_DIGITS.indexOf(ch)));
  return converted.replace(/[\s,]/g, '').trim();
}

export function isValidNumericFormat(normalized: string): boolean {
  return /^[-+]?(\d+(\.\d+)?|\.\d+)$/.test(normalized);
}

export interface AnswerCheckResult {
  isCorrect: boolean;
  isValidInput: boolean;
  normalizedInput: string;
  earnedPoints: number;
}

/**
 * Evaluate both multiple-choice and numeric-input math answers.
 */
export function evaluateAnswer(exercise: Exercise, rawAnswer: string): AnswerCheckResult {
  if (exercise.type === 'multiple_choice') {
    const normalized = rawAnswer.trim();
    const isCorrect = normalized === exercise.correctAnswer.trim();
    return {
      isCorrect,
      isValidInput: normalized.length > 0,
      normalizedInput: normalized,
      earnedPoints: isCorrect ? exercise.points : 0,
    };
  }

  const normalized = normalizeNumericInput(rawAnswer);
  if (!isValidNumericFormat(normalized)) {
    return {
      isCorrect: false,
      isValidInput: false,
      normalizedInput: normalized,
      earnedPoints: 0,
    };
  }

  const userVal = Number(normalized);
  const expectedVal = Number(normalizeNumericInput(exercise.correctAnswer));
  const tolerance = exercise.tolerance ?? 1e-9;
  const isCorrect = Number.isFinite(userVal) && Number.isFinite(expectedVal)
    ? Math.abs(userVal - expectedVal) <= tolerance
    : false;

  return {
    isCorrect,
    isValidInput: true,
    normalizedInput: normalized,
    earnedPoints: isCorrect ? exercise.points : 0,
  };
}
