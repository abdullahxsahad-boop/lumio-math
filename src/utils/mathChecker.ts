import { AnswerGradingStatus, Exercise, MatchingPair } from '../types';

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

export function parseMatchingAnswer(raw: string): Record<string, string> {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string') out[k] = v;
      }
      return out;
    }
  } catch {
    // ignore invalid JSON
  }
  return {};
}

export function getMatchingPairsFromExercise(exercise: Exercise): MatchingPair[] {
  if (exercise.matchingPairs?.length) return exercise.matchingPairs;
  try {
    const parsed = JSON.parse(exercise.correctAnswer) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .filter((p): p is MatchingPair => Boolean(p && typeof p.left === 'string' && typeof p.right === 'string'))
        .map((p) => ({ left: p.left, right: p.right }));
    }
  } catch {
    // ignore
  }
  return [];
}

interface AnswerCheckResult {
  isCorrect: boolean;
  isValidInput: boolean;
  normalizedInput: string;
  earnedPoints: number;
  gradingStatus: AnswerGradingStatus;
}

/**
 * Evaluate multiple-choice, numeric, matching, and written answers.
 * Written answers with content return gradingStatus = 'pending_review' (0 points until graded by teacher).
 */
export function evaluateAnswer(exercise: Exercise, rawAnswer: string): AnswerCheckResult {
  if (exercise.type === 'written') {
    const trimmed = rawAnswer.trim();
    return {
      isCorrect: false,
      isValidInput: trimmed.length > 0,
      normalizedInput: trimmed,
      earnedPoints: 0,
      gradingStatus: trimmed.length > 0 ? 'pending_review' : 'auto_graded',
    };
  }

  if (exercise.type === 'matching') {
    const expectedPairs = getMatchingPairsFromExercise(exercise);
    const userMap = parseMatchingAnswer(rawAnswer);
    const answeredCount = Object.values(userMap).filter((v) => v.trim().length > 0).length;
    const isAllCorrect =
      expectedPairs.length > 0 &&
      expectedPairs.every((pair) => (userMap[pair.left] ?? '').trim() === pair.right.trim());
    return {
      isCorrect: isAllCorrect,
      isValidInput: answeredCount > 0,
      normalizedInput: JSON.stringify(userMap),
      earnedPoints: isAllCorrect ? exercise.points : 0,
      gradingStatus: 'auto_graded',
    };
  }

  if (exercise.type === 'multiple_choice') {
    const normalized = rawAnswer.trim();
    const isCorrect = normalized === exercise.correctAnswer.trim();
    return {
      isCorrect,
      isValidInput: normalized.length > 0,
      normalizedInput: normalized,
      earnedPoints: isCorrect ? exercise.points : 0,
      gradingStatus: 'auto_graded',
    };
  }

  const normalized = normalizeNumericInput(rawAnswer);
  if (!isValidNumericFormat(normalized)) {
    return {
      isCorrect: false,
      isValidInput: false,
      normalizedInput: normalized,
      earnedPoints: 0,
      gradingStatus: 'auto_graded',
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
    gradingStatus: 'auto_graded',
  };
}
