import { describe, expect, it } from 'vitest';
import { Lesson, QuizAttempt } from '../types';
import {
  computeDueAtIso,
  durationToTotalMinutes,
  evaluateLessonScheduleForStudent,
  formatCountdownClock,
  formatDurationThai,
  formatRemainingThai,
  getAttemptRemainingSeconds,
  normalizeDurationParts,
} from './quizSchedule';

function makeLesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    id: 'les-1',
    schoolId: 'sch-1',
    academicYearId: 'ay-1',
    gradeId: 'g-1',
    gradeLabel: 'ป.6',
    subject: 'คณิตศาสตร์',
    chapterNumber: 1,
    title: 'แบบทดสอบทดสอบ',
    description: '',
    estimatedMinutes: 15,
    blocks: [],
    exercises: [],
    publishToAllClassroomsInGrade: true,
    targetClassroomIds: [],
    createdByProfileId: 't-1',
    status: 'published',
    explanationPolicy: 'answer_and_explanation',
    showExplanations: true,
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

function makeAttempt(overrides: Partial<QuizAttempt> = {}): QuizAttempt {
  return {
    id: 'att-1',
    studentId: 'stu-1',
    lessonId: 'les-1',
    academicYearId: 'ay-1',
    status: 'in_progress',
    startedAt: '2026-12-29T01:00:00.000Z',
    currentQuestionIndex: 0,
    draftAnswers: {},
    score: 0,
    maxScore: 10,
    percentage: 0,
    correctCount: 0,
    wrongCount: 0,
    unansweredCount: 1,
    ...overrides,
  };
}

describe('duration helpers', () => {
  it('converts and normalizes days, hours, and minutes', () => {
    expect(durationToTotalMinutes({ days: 2, hours: 3, minutes: 30 })).toBe(3090);
    expect(normalizeDurationParts({ days: 0, hours: 26, minutes: 90 })).toEqual({
      days: 1,
      hours: 3,
      minutes: 30,
    });
    expect(formatDurationThai({ days: 1, hours: 2, minutes: 0 })).toBe('1 วัน 2 ชม.');
    expect(formatDurationThai({ days: 0, hours: 0, minutes: 45 })).toBe('45 นาที');
    expect(formatDurationThai({})).toBe('ไม่กำหนดระยะเวลา');
  });

  it('computes dueAt ISO correctly and returns undefined for zero duration', () => {
    const start = '2026-12-29T00:00:00.000Z';
    expect(computeDueAtIso(start, { days: 1, hours: 2, minutes: 30 })).toBe(
      '2026-12-30T02:30:00.000Z'
    );
    expect(computeDueAtIso(start, { days: 0, hours: 0, minutes: 0 })).toBeUndefined();
  });

  it('formats remaining Thai text and countdown clock', () => {
    expect(formatRemainingThai((2 * 86400 + 3 * 3600) * 1000)).toBe('2 วัน 3 ชม.');
    expect(formatRemainingThai((4 * 3600 + 15 * 60) * 1000)).toBe('4 ชม. 15 นาที');
    expect(formatRemainingThai(90 * 1000)).toBe('1 นาที');
    expect(formatCountdownClock(125)).toBe('02:05');
    expect(formatCountdownClock(3661)).toBe('01:01:01');
  });
});

describe('evaluateLessonScheduleForStudent', () => {
  const due = '2026-12-30T12:00:00.000Z';
  const dueMs = Date.parse(due);

  it('places untimed unattempted lesson in todo', () => {
    const res = evaluateLessonScheduleForStudent({
      lesson: makeLesson(),
      attempts: [],
      studentId: 'stu-1',
      nowMs: dueMs,
    });
    expect(res.bucket).toBe('todo');
    expect(res.isNotOpenYet).toBe(false);
    expect(res.remainingMs).toBeNull();
  });

  it('places quiz at exact due timestamp in todo and 1 second after in late', () => {
    const lesson = makeLesson({ kind: 'quiz', dueAt: due, latePolicy: 'allow_late' });
    const atDue = evaluateLessonScheduleForStudent({
      lesson,
      attempts: [],
      studentId: 'stu-1',
      nowMs: dueMs,
    });
    expect(atDue.bucket).toBe('todo');
    expect(atDue.remainingMs).toBe(0);

    const afterDue = evaluateLessonScheduleForStudent({
      lesson,
      attempts: [],
      studentId: 'stu-1',
      nowMs: dueMs + 1000,
    });
    expect(afterDue.bucket).toBe('late');
    expect(afterDue.isBlockedAfterDue).toBe(false);
    expect(afterDue.lateByMs).toBe(1000);
  });

  it('blocks overdue unstarted quiz when latePolicy is block_after_due', () => {
    const lesson = makeLesson({ kind: 'quiz', dueAt: due, latePolicy: 'block_after_due' });
    const res = evaluateLessonScheduleForStudent({
      lesson,
      attempts: [],
      studentId: 'stu-1',
      nowMs: dueMs + 60_000,
    });
    expect(res.bucket).toBe('late');
    expect(res.isBlockedAfterDue).toBe(true);
  });

  it('flags not-open-yet quizzes before opensAt', () => {
    const lesson = makeLesson({
      kind: 'quiz',
      opensAt: '2026-12-31T00:00:00.000Z',
    });
    const res = evaluateLessonScheduleForStudent({
      lesson,
      attempts: [],
      studentId: 'stu-1',
      nowMs: dueMs,
    });
    expect(res.bucket).toBe('todo');
    expect(res.isNotOpenYet).toBe(true);
  });

  it('places submitted attempts in done and flags submitted late properly', () => {
    const lesson = makeLesson({ kind: 'quiz', dueAt: due });
    const onTime = evaluateLessonScheduleForStudent({
      lesson,
      attempts: [
        makeAttempt({ status: 'submitted', submittedAt: '2026-12-30T11:59:00.000Z' }),
      ],
      studentId: 'stu-1',
      nowMs: dueMs + 5000,
    });
    expect(onTime.bucket).toBe('done');
    expect(onTime.isSubmittedLate).toBe(false);

    const late = evaluateLessonScheduleForStudent({
      lesson,
      attempts: [
        makeAttempt({
          status: 'submitted',
          submittedAt: '2026-12-30T12:05:00.000Z',
          isLate: true,
          lateBySeconds: 300,
        }),
      ],
      studentId: 'stu-1',
      nowMs: dueMs + 400_000,
    });
    expect(late.bucket).toBe('done');
    expect(late.isSubmittedLate).toBe(true);
    expect(late.lateByMs).toBe(300_000);
  });

  it('computes attempt countdown remaining seconds', () => {
    const att = makeAttempt({ expiresAt: '2026-12-29T01:02:00.000Z' });
    expect(getAttemptRemainingSeconds(att, Date.parse('2026-12-29T01:01:00.000Z'))).toBe(60);
    expect(getAttemptRemainingSeconds(att, Date.parse('2026-12-29T01:03:00.000Z'))).toBe(0);
    expect(getAttemptRemainingSeconds(makeAttempt(), Date.now())).toBeNull();
  });
});
