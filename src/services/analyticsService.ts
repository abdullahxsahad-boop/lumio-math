import { AppDatabase, Lesson, StudentRecord } from '../types';

export interface WeakTopicRow {
  lessonId: string;
  title: string;
  subject: string;
  gradeLabel: string;
  submittedStudents: number;
  avgPercent: number;
  passRate: number; // >= 60%
}

export interface MissedQuestionRow {
  questionId: string;
  lessonId: string;
  lessonTitle: string;
  questionText: string;
  totalAttempts: number;
  wrongOrUnanswered: number;
  missRate: number;
}

export interface StudentReportRow {
  studentId: string;
  studentCode: string;
  fullName: string;
  roomName: string;
  completedLessons: number;
  totalLessons: number;
  totalBestScore: number;
  totalMaxScore: number;
  avgPercent: number;
  pendingReviewCount: number;
  weakestTopic: string;
}

export interface ClassroomAnalyticsReport {
  totalStudents: number;
  totalSubmittedAttempts: number;
  overallAvgPercent: number;
  weakTopics: WeakTopicRow[];
  topMissedQuestions: MissedQuestionRow[];
  studentRows: StudentReportRow[];
}

export function buildClassroomAnalytics(params: {
  db: AppDatabase;
  lessons: Lesson[];
  students: StudentRecord[];
}): ClassroomAnalyticsReport {
  const { db, lessons, students } = params;
  const studentSet = new Set(students.map((s) => s.id));
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const roomById = new Map(db.classrooms.map((r) => [r.id, r]));

  const submittedAttempts = db.quizAttempts.filter(
    (a) => a.status === 'submitted' && studentSet.has(a.studentId) && lessonById.has(a.lessonId)
  );

  // Weak topics based on best score per student per lesson
  const bestByStudentLesson = new Map<string, { score: number; maxScore: number; percent: number }>();
  for (const att of submittedAttempts) {
    const key = `${att.studentId}:${att.lessonId}`;
    const prev = bestByStudentLesson.get(key);
    const pct = att.maxScore > 0 ? Math.round((att.score * 100) / att.maxScore) : 0;
    if (!prev || att.score > prev.score) {
      bestByStudentLesson.set(key, { score: att.score, maxScore: att.maxScore, percent: pct });
    }
  }

  const weakTopics: WeakTopicRow[] = lessons
    .map((lesson) => {
      const vals: number[] = [];
      for (const stu of students) {
        const hit = bestByStudentLesson.get(`${stu.id}:${lesson.id}`);
        if (hit) vals.push(hit.percent);
      }
      const avgPercent = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
      const passRate = vals.length
        ? Math.round((vals.filter((v) => v >= 60).length * 100) / vals.length)
        : 0;
      return {
        lessonId: lesson.id,
        title: lesson.title,
        subject: lesson.subject,
        gradeLabel: lesson.gradeLabel,
        submittedStudents: vals.length,
        avgPercent,
        passRate,
      };
    })
    .filter((row) => row.submittedStudents > 0)
    .sort((a, b) => a.avgPercent - b.avgPercent);

  // Top missed questions
  const qStats = new Map<string, { lesson: Lesson; questionText: string; total: number; missed: number }>();
  for (const att of submittedAttempts) {
    const lesson = lessonById.get(att.lessonId);
    if (!lesson || !att.gradedAnswers?.length) continue;
    const exById = new Map(lesson.exercises.map((ex) => [ex.id, ex]));
    for (const ans of att.gradedAnswers) {
      if (ans.gradingStatus === 'pending_review') continue;
      const ex = exById.get(ans.questionId);
      if (!ex) continue;
      const cur = qStats.get(ex.id) ?? {
        lesson,
        questionText: ex.questionText,
        total: 0,
        missed: 0,
      };
      cur.total += 1;
      if (!ans.isCorrect) cur.missed += 1;
      qStats.set(ex.id, cur);
    }
  }

  const topMissedQuestions: MissedQuestionRow[] = [...qStats.entries()]
    .map(([questionId, st]) => ({
      questionId,
      lessonId: st.lesson.id,
      lessonTitle: st.lesson.title,
      questionText: st.questionText,
      totalAttempts: st.total,
      wrongOrUnanswered: st.missed,
      missRate: st.total > 0 ? Math.round((st.missed * 100) / st.total) : 0,
    }))
    .filter((r) => r.wrongOrUnanswered > 0)
    .sort((a, b) => b.missRate - a.missRate || b.wrongOrUnanswered - a.wrongOrUnanswered)
    .slice(0, 10);

  // Individual student report rows
  const studentRows: StudentReportRow[] = students.map((stu) => {
    let totalBestScore = 0;
    let totalMaxScore = 0;
    let completedLessons = 0;
    let weakestTopic = '-';
    let lowestPct = 101;

    for (const lesson of lessons) {
      const hit = bestByStudentLesson.get(`${stu.id}:${lesson.id}`);
      if (!hit) continue;
      completedLessons += 1;
      totalBestScore += hit.score;
      totalMaxScore += hit.maxScore;
      if (hit.percent < lowestPct) {
        lowestPct = hit.percent;
        weakestTopic = `${lesson.title} (${hit.percent}%)`;
      }
    }

    const pendingReviewCount = submittedAttempts
      .filter((a) => a.studentId === stu.id)
      .reduce((sum, a) => sum + (a.pendingReviewCount ?? 0), 0);

    return {
      studentId: stu.id,
      studentCode: stu.studentCode,
      fullName: `${stu.firstName} ${stu.lastName}`.trim(),
      roomName: roomById.get(stu.classroomId)?.roomName ?? '-',
      completedLessons,
      totalLessons: lessons.length,
      totalBestScore,
      totalMaxScore,
      avgPercent: totalMaxScore > 0 ? Math.round((totalBestScore * 100) / totalMaxScore) : 0,
      pendingReviewCount,
      weakestTopic,
    };
  });

  const activeAvgs = studentRows.filter((r) => r.completedLessons > 0).map((r) => r.avgPercent);
  const overallAvgPercent = activeAvgs.length
    ? Math.round(activeAvgs.reduce((a, b) => a + b, 0) / activeAvgs.length)
    : 0;

  return {
    totalStudents: students.length,
    totalSubmittedAttempts: submittedAttempts.length,
    overallAvgPercent,
    weakTopics,
    topMissedQuestions,
    studentRows,
  };
}
