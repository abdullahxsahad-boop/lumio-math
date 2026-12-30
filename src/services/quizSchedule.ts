import { LatePolicy, Lesson, QuizAttempt } from '../types';

export type StudentTaskBucket = 'todo' | 'done' | 'late';

interface DurationParts {
  days: number;
  hours: number;
  minutes: number;
}

export interface LessonScheduleEvaluation {
  bucket: StudentTaskBucket;
  isNotOpenYet: boolean;
  isBlockedAfterDue: boolean;
  isInProgress: boolean;
  isSubmittedLate: boolean;
  remainingMs: number | null;
  lateByMs: number;
  latestSubmitted?: QuizAttempt;
  inProgressAttempt?: QuizAttempt;
}

/**
 * Clamp and convert days/hours/minutes into total minutes.
 */
export function durationToTotalMinutes(parts: Partial<DurationParts>): number {
  const days = Math.max(0, Math.floor(Number(parts.days) || 0));
  const hours = Math.max(0, Math.floor(Number(parts.hours) || 0));
  const minutes = Math.max(0, Math.floor(Number(parts.minutes) || 0));
  return days * 24 * 60 + hours * 60 + minutes;
}

/**
 * Normalize raw days/hours/minutes so hours < 24 and minutes < 60.
 */
export function normalizeDurationParts(parts: Partial<DurationParts>): DurationParts {
  const total = durationToTotalMinutes(parts);
  const days = Math.floor(total / (24 * 60));
  const hours = Math.floor((total % (24 * 60)) / 60);
  const minutes = total % 60;
  return { days, hours, minutes };
}

/**
 * Compute dueAt ISO string from an opening timestamp and days/hours/minutes duration.
 * Returns undefined if total duration is 0.
 */
export function computeDueAtIso(
  opensAtIso: string | undefined,
  parts: Partial<DurationParts>,
  fallbackStartMs = Date.now()
): string | undefined {
  const totalMinutes = durationToTotalMinutes(parts);
  if (totalMinutes <= 0) return undefined;
  const startMs = opensAtIso ? Date.parse(opensAtIso) : fallbackStartMs;
  if (!Number.isFinite(startMs)) return undefined;
  return new Date(startMs + totalMinutes * 60_000).toISOString();
}

/**
 * Format duration parts concisely in Thai (e.g. "2 วัน 3 ชม.", "45 นาที").
 */
export function formatDurationThai(parts: Partial<DurationParts>): string {
  const { days, hours, minutes } = normalizeDurationParts(parts);
  const chunks: string[] = [];
  if (days > 0) chunks.push(`${days} วัน`);
  if (hours > 0) chunks.push(`${hours} ชม.`);
  if (minutes > 0) chunks.push(`${minutes} นาที`);
  return chunks.join(' ') || 'ไม่กำหนดระยะเวลา';
}

/**
 * Format remaining/overdue milliseconds into crisp Thai text.
 */
export function formatRemainingThai(ms: number): string {
  const absSeconds = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const days = Math.floor(absSeconds / 86400);
  const hours = Math.floor((absSeconds % 86400) / 3600);
  const minutes = Math.floor((absSeconds % 3600) / 60);
  const seconds = absSeconds % 60;

  if (days > 0) {
    return hours > 0 ? `${days} วัน ${hours} ชม.` : `${days} วัน`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours} ชม. ${minutes} นาที` : `${hours} ชม.`;
  }
  if (minutes > 0) {
    return `${minutes} นาที`;
  }
  return `${seconds} วินาที`;
}

/**
 * Format an ISO timestamp for Thai display (Asia/Bangkok timezone).
 */
export function formatDateTimeThai(iso?: string): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Bangkok',
  }).format(date);
}

/**
 * Format countdown seconds as MM:SS or HH:MM:SS.
 */
export function formatCountdownClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Compute remaining seconds for a timed quiz attempt. Returns null when untimed.
 */
export function getAttemptRemainingSeconds(attempt: QuizAttempt, nowMs: number): number | null {
  if (!attempt.expiresAt) return null;
  const expMs = Date.parse(attempt.expiresAt);
  if (!Number.isFinite(expMs)) return null;
  return Math.max(0, Math.ceil((expMs - nowMs) / 1000));
}

/**
 * Classify a lesson/quiz into one of the 3 student buckets:
 *   - 'todo' (ยังไม่ทำ)
 *   - 'done' (ทำเสร็จแล้ว — preserves isSubmittedLate flag)
 *   - 'late' (เลท — overdue and not yet submitted)
 */
export function evaluateLessonScheduleForStudent(params: {
  lesson: Lesson;
  attempts: QuizAttempt[];
  studentId: string;
  nowMs: number;
}): LessonScheduleEvaluation {
  const { lesson, attempts, studentId, nowMs } = params;
  const lessonAttempts = attempts.filter(
    (a) => a.studentId === studentId && a.lessonId === lesson.id
  );
  const submittedAttempts = lessonAttempts
    .filter((a) => a.status === 'submitted')
    .sort((a, b) => Date.parse(b.submittedAt ?? b.startedAt) - Date.parse(a.submittedAt ?? a.startedAt));
  const latestSubmitted = submittedAttempts[0];
  const inProgressAttempt = lessonAttempts
    .filter((a) => a.status === 'in_progress')
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];

  const opensMs = lesson.opensAt ? Date.parse(lesson.opensAt) : NaN;
  const dueMs = lesson.dueAt ? Date.parse(lesson.dueAt) : NaN;
  const hasOpens = Number.isFinite(opensMs);
  const hasDue = Number.isFinite(dueMs);
  const latePolicy: LatePolicy = lesson.latePolicy ?? 'allow_late';

  const isNotOpenYet = hasOpens && nowMs < opensMs;
  const remainingMs = hasDue ? dueMs - nowMs : null;

  if (latestSubmitted) {
    const submittedMs = latestSubmitted.submittedAt ? Date.parse(latestSubmitted.submittedAt) : NaN;
    const isSubmittedLate = Boolean(
      latestSubmitted.isLate ||
        (hasDue && Number.isFinite(submittedMs) && submittedMs > dueMs)
    );
    const lateByMs =
      latestSubmitted.lateBySeconds !== undefined && latestSubmitted.lateBySeconds > 0
        ? latestSubmitted.lateBySeconds * 1000
        : hasDue && Number.isFinite(submittedMs) && submittedMs > dueMs
          ? submittedMs - dueMs
          : 0;

    return {
      bucket: 'done',
      isNotOpenYet: false,
      isBlockedAfterDue: false,
      isInProgress: Boolean(inProgressAttempt),
      isSubmittedLate,
      remainingMs,
      lateByMs,
      latestSubmitted,
      inProgressAttempt,
    };
  }

  if (hasDue && nowMs > dueMs) {
    return {
      bucket: 'late',
      isNotOpenYet: false,
      isBlockedAfterDue: latePolicy === 'block_after_due' && !inProgressAttempt,
      isInProgress: Boolean(inProgressAttempt),
      isSubmittedLate: false,
      remainingMs,
      lateByMs: nowMs - dueMs,
      inProgressAttempt,
    };
  }

  return {
    bucket: 'todo',
    isNotOpenYet,
    isBlockedAfterDue: false,
    isInProgress: Boolean(inProgressAttempt),
    isSubmittedLate: false,
    remainingMs,
    lateByMs: 0,
    inProgressAttempt,
  };
}
