import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Delete,
  Lock,
  LogOut,
  Play,
  Send,
  ShieldAlert,
  Star,
  Trophy,
  XCircle,
} from 'lucide-react';
import { canStudentAccessLesson } from '../../services/accessControl';
import { getVisibleExplanationForStudent } from '../../services/experienceResolver';
import {
  evaluateLessonScheduleForStudent,
  LessonScheduleEvaluation,
  StudentTaskBucket,
} from '../../services/quizSchedule';
import { Lesson, QuizAttempt } from '../../types';
import { AlertBanner, Badge, Button, Card, EmptyState, Modal } from '../ui';
import { MathText } from '../MathText';
import { StudentExperienceProps } from './KindergartenStudentView';
import { Primary3DShapes, StudentPodium3D, useCard3DTilt } from './Math3DVisuals';
import { ExerciseImageBlock, ExtraQuestionInput } from './QuestionInput';
import {
  AttemptCountdownBadge,
  ScheduleStatusPill,
  StudentTaskBucketTabs,
  useSyncedNow,
} from './QuizScheduleUI';
import { PrimaryAdventureHero, PrimaryFlyInOverlay } from '../universe/PrimaryAdventureEntry';
import { usePrefersReducedMotion } from '../universe/useMotionAndWebGL';
import {
  hasSeenWorldEntryToday,
  isLowPowerDevice,
  markWorldEntrySeenToday,
} from '../universe/worldEntryHelpers';

interface PrimaryTiltCardProps {
  lesson: Lesson;
  bestScore?: number;
  maxScore?: number;
  isInProgress: boolean;
  evaluation: LessonScheduleEvaluation;
  onSelect: () => void;
}

const PrimaryLessonCard: React.FC<PrimaryTiltCardProps> = ({
  lesson,
  bestScore,
  maxScore,
  isInProgress,
  evaluation,
  onSelect,
}) => {
  const tilt = useCard3DTilt(5);
  return (
    <button
      ref={tilt.ref}
      type="button"
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      onClick={onSelect}
      className="lumio-tilt-card lumio-lesson-card bg-white rounded-3xl p-5 border-2 border-sky-200/90 shadow-[0_7px_0_rgba(14,165,233,0.18),0_14px_26px_rgba(14,116,180,0.08)] hover:border-sky-400 text-left space-y-3 flex flex-col justify-between group"
    >
      <div className="space-y-2 w-full">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[linear-gradient(145deg,#38bdf8,#0284c7)] text-white font-extrabold text-sm font-mono flex items-center justify-center shadow-[0_4px_0_#0369a1,inset_0_1px_2px_rgba(255,255,255,0.5)] shrink-0">
              {lesson.chapterNumber}
            </span>
            <span className="text-xs font-bold text-sky-700 truncate">{lesson.subject}</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-semibold bg-sky-50 px-2.5 py-1 rounded-full border border-sky-100 shrink-0">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" /> {lesson.estimatedMinutes} นาที
          </span>
        </div>
        <h3 className="font-bold text-slate-900 text-base group-hover:text-sky-700 transition">{lesson.title}</h3>
        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
          {lesson.description}
        </p>
        <ScheduleStatusPill lesson={lesson} evaluation={evaluation} />
      </div>
      <div className="pt-2 text-xs font-bold w-full flex items-center justify-between">
        {bestScore !== undefined ? (
          <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            เสร็จแล้ว • {bestScore}/{maxScore}
          </span>
        ) : isInProgress ? (
          <span className="inline-flex items-center gap-1.5 text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-xl">
            <Play className="w-4 h-4 shrink-0 fill-current" aria-hidden="true" />
            ทำต่อเลย
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-sky-700 group-hover:translate-x-0.5 transition">
            เริ่มเรียนเลย
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </span>
        )}
      </div>
    </button>
  );
};

type PrimaryTab = 'lessons' | 'achievements' | 'leaderboard';

export const PrimaryStudentView: React.FC<StudentExperienceProps> = ({
  db,
  student,
  profile,
  visibleLessons,
  serverClockOffsetMs = 0,
  onStartOrResumeQuiz,
  onUpdateQuizDraft,
  onSubmitQuiz,
  onLogout,
}) => {
  const nowMs = useSyncedNow(serverClockOffsetMs);
  const reducedMotion = usePrefersReducedMotion();
  const [seenToday] = useState<boolean>(() => hasSeenWorldEntryToday('primary', student.id));
  const flyInFullMode = !reducedMotion && !isLowPowerDevice() && !seenToday;
  const [showFlyIn, setShowFlyIn] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    const hasInProgress = db.quizAttempts.some((a) => a.studentId === student.id && a.status === 'in_progress');
    return !params.get('lesson') && !hasInProgress;
  });
  const [activeTab, setActiveTab] = useState<PrimaryTab>('lessons');
  const [taskBucket, setTaskBucket] = useState<StudentTaskBucket>('todo');
  const [hasPickedBucket, setHasPickedBucket] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('lesson');
  });
  const [submittedAttempt, setSubmittedAttempt] = useState<QuizAttempt | null>(null);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [showLeaveWarning, setShowLeaveWarning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [accessError, setAccessError] = useState('');

  const inProgressAttempt = db.quizAttempts.find(
    (a) => a.studentId === student.id && a.status === 'in_progress'
  );

  useEffect(() => {
    if (inProgressAttempt && !selectedLessonId && !submittedAttempt) {
      setSelectedLessonId(inProgressAttempt.lessonId);
    }
  }, [inProgressAttempt, selectedLessonId, submittedAttempt]);

  useEffect(() => {
    if (!inProgressAttempt) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [inProgressAttempt]);

  const classroom = db.classrooms.find((c) => c.id === student.classroomId);
  const academicYear = db.academicYears.find((y) => y.id === student.academicYearId);
  const requestedLesson = selectedLessonId
    ? db.lessons.find((l) => l.id === selectedLessonId) ?? null
    : null;
  const lessonAccess = requestedLesson
    ? canStudentAccessLesson(student, requestedLesson)
    : { allowed: false };
  const activeLesson = requestedLesson && lessonAccess.allowed ? requestedLesson : null;
  const activeLessonSubmitted = activeLesson
    ? db.quizAttempts.find((a) => a.studentId === student.id && a.lessonId === activeLesson.id && a.status === 'submitted')
    : undefined;
  const activeLessonInProgress = activeLesson
    ? db.quizAttempts.find((a) => a.studentId === student.id && a.lessonId === activeLesson.id && a.status === 'in_progress')
    : undefined;

  const studentScores = db.scores.filter(
    (s) => s.studentId === student.id && s.academicYearId === student.academicYearId
  );

  const classmates = db.students
    .filter(
      (s) =>
        s.classroomId === student.classroomId &&
        s.academicYearId === student.academicYearId &&
        s.status === 'active'
    )
    .sort((a, b) => b.totalScore - a.totalScore);
  const myRank = classmates.findIndex((c) => c.id === student.id) + 1;

  const subjects = Array.from(new Set(visibleLessons.map((l) => l.subject)));
  const filteredLessons =
    selectedSubject === 'all'
      ? visibleLessons
      : visibleLessons.filter((l) => l.subject === selectedSubject);

  const handleConfirmSubmitQuiz = async () => {
    if (!inProgressAttempt || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await onSubmitQuiz(inProgressAttempt.id);
      setShowConfirmSubmit(false);
      if (res) setSubmittedAttempt(res);
    } catch (error) {
      setAccessError(error instanceof Error ? error.message : 'ส่งคำตอบไม่สำเร็จ');
    } finally { setIsSubmitting(false); }
  };

  // 1. Primary Quiz Mode
  if (inProgressAttempt && activeLesson && inProgressAttempt.lessonId === activeLesson.id) {
    const questions = activeLesson.exercises;
    const totalQ = questions.length;
    const currentIndex = Math.min(
      Math.max(0, inProgressAttempt.currentQuestionIndex),
      Math.max(0, totalQ - 1)
    );
    const currentQ = questions[currentIndex];
    const rawAns = currentQ ? inProgressAttempt.draftAnswers[currentQ.id] ?? '' : '';
    const answeredCount = questions.filter(
      (q) => (inProgressAttempt.draftAnswers[q.id] ?? '').trim().length > 0
    ).length;

    return (
      <div className="min-h-screen bg-sky-50/70 pb-16 overflow-x-hidden">
        <header className="sticky top-0 z-20 bg-sky-600 text-white px-4 py-3 flex items-center justify-between gap-2 shadow-xs">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/15 px-3 py-1.5 rounded-xl truncate">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">โหมดทำแบบฝึกหัด (ล็อกบทเรียน)</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <AttemptCountdownBadge
              attempt={inProgressAttempt}
              nowMs={nowMs}
              onExpire={() => void handleConfirmSubmitQuiz()}
            />
            <button
              type="button"
              onClick={() => setShowLeaveWarning(true)}
              className="min-h-[44px] px-4 py-2 text-xs font-bold bg-white/15 hover:bg-white/25 rounded-xl shrink-0 transition"
            >
              ออก?
            </button>
          </div>
        </header>

        <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-4">
          <Card className="rounded-3xl border-2 border-sky-200 space-y-3" padding="md">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-bold text-slate-900 truncate">{activeLesson.title}</h1>
              <Badge variant="primary" size="md" className="shrink-0">
                ข้อ {currentIndex + 1} / {totalQ}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              {questions.map((q, idx) => {
                const done = (inProgressAttempt.draftAnswers[q.id] ?? '').trim().length > 0;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() =>
                      onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: idx })
                    }
                    aria-label={`ไปข้อที่ ${idx + 1}`}
                    className={`min-w-[44px] min-h-[44px] px-2 rounded-xl text-xs font-bold border-2 transition ${
                      idx === currentIndex
                        ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                        : done
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-sky-50'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </Card>

          {currentQ && (
            <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-sky-200 space-y-4">
              <div className="flex justify-between items-center text-xs font-bold text-sky-700">
                <span>
                  {currentQ.type === 'numeric'
                    ? 'กรอกตัวเลข'
                    : currentQ.type === 'matching'
                      ? 'จับคู่คำตอบ'
                      : currentQ.type === 'written'
                        ? 'แสดงวิธีทำ (ครูตรวจ)'
                        : 'เลือกคำตอบ'}
                </span>
                <Badge variant="primary" size="sm">
                  {currentQ.points} คะแนน
                </Badge>
              </div>
              <div className="text-lg font-bold text-slate-900 leading-relaxed">
                <MathText text={currentQ.questionText} />
              </div>
              <ExerciseImageBlock imageUrl={currentQ.imageUrl} />

              {currentQ.type === 'matching' || currentQ.type === 'written' ? (
                <ExtraQuestionInput
                  exercise={currentQ}
                  value={rawAns}
                  accent="sky"
                  onChange={(value) =>
                    onUpdateQuizDraft(inProgressAttempt.id, {
                      answer: { questionId: currentQ.id, value },
                    })
                  }
                />
              ) : currentQ.type === 'multiple_choice' && currentQ.options ? (
                <div className="space-y-2.5">
                  {currentQ.options.map((opt, idx) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        onUpdateQuizDraft(inProgressAttempt.id, {
                          answer: { questionId: currentQ.id, value: opt },
                        })
                      }
                      className={`w-full min-h-[52px] text-left px-4 py-3.5 rounded-2xl border-2 text-sm font-semibold flex items-center gap-3 transition ${
                        rawAns === opt
                          ? 'bg-sky-50 border-sky-600 text-sky-950'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                          rawAns === opt
                            ? 'bg-sky-600 text-white'
                            : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span>{opt}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Calculator className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      inputMode="decimal"
                      value={rawAns}
                      onChange={(e) =>
                        onUpdateQuizDraft(inProgressAttempt.id, {
                          answer: { questionId: currentQ.id, value: e.target.value },
                        })
                      }
                      placeholder="พิมพ์คำตอบเป็นตัวเลข"
                      className="w-full min-h-[48px] pl-10 pr-4 py-3 rounded-2xl border-2 border-sky-200 text-base font-mono focus:outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-200/70 transition"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {['-', '.'].map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() =>
                          onUpdateQuizDraft(inProgressAttempt.id, {
                            answer: { questionId: currentQ.id, value: rawAns + sym },
                          })
                        }
                        className="min-h-[44px] min-w-[64px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-mono font-bold text-slate-700 transition"
                      >
                        ใส่ "{sym}"
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateQuizDraft(inProgressAttempt.id, {
                          answer: { questionId: currentQ.id, value: rawAns.slice(0, -1) },
                        })
                      }
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold flex items-center gap-1 text-slate-700 transition"
                    >
                      <Delete className="w-4 h-4" /> ลบ
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() =>
                    onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex - 1 })
                  }
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 text-sm font-bold disabled:opacity-40 flex items-center gap-1 hover:bg-slate-50 transition"
                >
                  <ChevronLeft className="w-4 h-4" /> ข้อก่อนหน้า
                </button>
                <button
                  type="button"
                  disabled={currentIndex >= totalQ - 1}
                  onClick={() =>
                    onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex + 1 })
                  }
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 text-sm font-bold disabled:opacity-40 flex items-center gap-1 hover:bg-slate-50 transition"
                >
                  ข้อถัดไป <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowConfirmSubmit(true)}
            className="w-full min-h-[52px] py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition"
          >
            <Send className="w-4 h-4" /> ส่งแบบฝึกหัด ({answeredCount}/{totalQ} ข้อ)
          </button>
        </main>

        <Modal
          open={showConfirmSubmit}
          onClose={() => setShowConfirmSubmit(false)}
          title="ยืนยันส่งแบบฝึกหัด?"
          size="sm"
          closeLabel="ปิดหน้าต่าง"
          className="rounded-3xl"
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              ตอบแล้ว <span className="font-bold text-emerald-700">{answeredCount}</span> จาก{' '}
              {totalQ} ข้อ หลังส่งแล้วจะแก้ไขไม่ได้นะ
            </p>
            <div className="flex gap-2.5">
              <Button
                variant="outline"
                fullWidth
                onClick={() => setShowConfirmSubmit(false)}
                className="min-h-[44px] rounded-xl"
              >
                ทำต่อ
              </Button>
              <Button
                variant="primary"
                fullWidth
                loading={isSubmitting}
                onClick={handleConfirmSubmitQuiz}
                className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700"
              >
                ยืนยันส่ง
              </Button>
            </div>
          </div>
        </Modal>

        <Modal
          open={showLeaveWarning}
          onClose={() => setShowLeaveWarning(false)}
          size="sm"
          closeLabel="ปิดหน้าต่าง"
          className="rounded-3xl"
        >
          <div className="py-2 space-y-4 text-center">
            <AlertTriangle className="w-9 h-9 text-amber-500 mx-auto" />
            <p className="text-sm text-slate-700 font-semibold">
              กรุณากดส่งแบบฝึกหัดก่อนออกจากหน้านี้นะ
            </p>
            <Button
              variant="primary"
              fullWidth
              onClick={() => setShowLeaveWarning(false)}
              className="min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700"
            >
              ทำต่อ
            </Button>
          </div>
        </Modal>
      </div>
    );
  }

  // 2. Primary Result Summary
  if (submittedAttempt && activeLesson) {
    const expPolicy = getVisibleExplanationForStudent(activeLesson);
    return (
      <div className="min-h-screen bg-sky-50/70 p-4 sm:p-6 overflow-x-hidden">
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="bg-white rounded-3xl p-6 border-2 border-sky-200 text-center space-y-4">
            <Award className="w-12 h-12 text-amber-500 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900">เยี่ยมมาก! ทำเสร็จแล้ว</h2>
            <div className="text-3xl font-extrabold text-sky-700 font-mono">
              {submittedAttempt.score} / {submittedAttempt.maxScore} ({submittedAttempt.percentage}%)
            </div>
            <div className="flex flex-wrap justify-center gap-2 text-xs">
              <Badge variant="success">ถูก {submittedAttempt.correctCount} ข้อ</Badge>
              <Badge variant="danger">ผิด {submittedAttempt.wrongCount} ข้อ</Badge>
              {submittedAttempt.unansweredCount > 0 && (
                <Badge variant="neutral">ไม่ตอบ {submittedAttempt.unansweredCount} ข้อ</Badge>
              )}
              {submittedAttempt.isLate && (
                <Badge variant="warning">ส่งช้า</Badge>
              )}
              {submittedAttempt.submittedReason === 'time_expired' && (
                <Badge variant="neutral">ส่งอัตโนมัติเมื่อหมดเวลา</Badge>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSubmittedAttempt(null)}
                className="flex-1 min-h-[48px] py-3 px-4 rounded-2xl border-2 border-slate-200 font-bold text-sm hover:bg-slate-50 transition"
              >
                กลับไปอ่านบทเรียน
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubmittedAttempt(null);
                  setSelectedLessonId(null);
                }}
                className="flex-1 min-h-[48px] py-3 px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm transition"
              >
                หน้ารายการบทเรียน
              </button>
            </div>
          </div>

          {!expPolicy.showCorrectAnswer ? (
            <AlertBanner
              variant="info"
              title="ครูผู้สอนตั้งค่าซ่อนเฉลยสำหรับแบบฝึกหัดนี้"
              description="ระบบบันทึกคะแนนของคุณเรียบร้อยแล้ว"
              className="rounded-2xl"
            />
          ) : (
            submittedAttempt.gradedAnswers && (
              <div className="space-y-2.5">
                {activeLesson.exercises.map((ex, idx) => {
                  const ans = submittedAttempt.gradedAnswers?.find((a) => a.questionId === ex.id);
                  const ok = ans?.isCorrect ?? false;
                  return (
                    <div
                      key={ex.id}
                      className={`p-4 rounded-2xl border text-sm ${
                        ok ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'
                      }`}
                    >
                      <div className="font-bold flex items-start gap-1.5">
                        {ok ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <span>
                          ข้อ {idx + 1}: {ex.questionText}
                        </span>
                      </div>
                      <div className="text-xs mt-1 pl-5">
                        คำตอบของคุณ: <b>{ans?.rawAnswer || '-'}</b> • เฉลย: <b>{ans?.correctAnswer ?? ex.correctAnswer}</b>
                      </div>
                      {expPolicy.showExplanationText && (
                        <div className="text-xs mt-1 text-slate-600 whitespace-pre-line leading-relaxed pl-5">
                          {ans?.explanation ?? ex.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>
    );
  }

  // 3. Unauthorized Guard
  if (selectedLessonId && (!requestedLesson || !lessonAccess.allowed)) {
    return (
      <div className="min-h-screen bg-sky-50/70 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 border-2 border-rose-200 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold">ไม่มีสิทธิ์เข้าถึงบทเรียนนี้</h2>
          <p className="text-sm text-slate-600">{lessonAccess.reason}</p>
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              setSelectedLessonId(null);
              window.history.replaceState({}, '', window.location.pathname);
            }}
            className="min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700"
          >
            กลับหน้าหลัก
          </Button>
        </div>
      </div>
    );
  }

  // 4. Primary Lesson Reader
  if (activeLesson) {
    const activeEval = evaluateLessonScheduleForStudent({
      lesson: activeLesson,
      attempts: db.quizAttempts,
      studentId: student.id,
      nowMs,
    });
    const canStart = (!activeEval.isNotOpenYet && !activeEval.isBlockedAfterDue) || activeLessonSubmitted;
    return (
      <div className="min-h-screen bg-sky-50/70 pb-16 overflow-x-hidden">
        <header className="sticky top-0 z-10 bg-sky-600 text-white px-4 py-3 flex items-center justify-between gap-2 shadow-xs">
          <button
            type="button"
            onClick={() => {
              setSelectedLessonId(null);
              setAccessError('');
            }}
            className="min-h-[44px] px-2 flex items-center gap-1 text-sm font-bold rounded-xl hover:bg-white/15 transition"
          >
            <ChevronLeft className="w-5 h-5" /> กลับหน้าบทเรียน
          </button>
          <span className="text-xs font-bold bg-white/20 px-2.5 py-1 rounded-full shrink-0">
            {activeLesson.gradeLabel} • บทที่ {activeLesson.chapterNumber}
          </span>
        </header>

        <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-4">
          <div className="bg-white rounded-3xl p-5 border-2 border-sky-200 space-y-2">
            <div className="text-xs font-bold text-sky-700">{activeLesson.subject}</div>
            <h1 className="text-xl font-bold text-slate-900">{activeLesson.title}</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{activeLesson.description}</p>
            <ScheduleStatusPill lesson={activeLesson} evaluation={activeEval} />
          </div>
          {activeLesson.blocks.map((block, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl p-5 border border-sky-200 text-sm sm:text-base text-slate-800 whitespace-pre-line leading-relaxed"
            >
              {block.title && <div className="font-bold text-sky-700 mb-1.5">{block.title}</div>}
              {block.content}
            </div>
          ))}
          {accessError && (
            <AlertBanner variant="error" title={accessError} className="rounded-2xl" />
          )}
          {activeLesson.exercises.length > 0 && (
            <button
              type="button"
              disabled={!canStart}
              onClick={async () => {
                try {
                  const res = await onStartOrResumeQuiz(student.id, activeLesson.id);
                  if (!res.ok) setAccessError(res.error ?? 'เข้าทำไม่ได้');
                  else if (res.data?.status === 'submitted') setSubmittedAttempt(res.data);
                } catch (error) { setAccessError(error instanceof Error ? error.message : 'เริ่มแบบทดสอบไม่สำเร็จ'); }
              }}
              className="w-full min-h-[52px] py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 disabled:text-slate-600 text-white font-bold text-sm shadow-sm transition"
            >
              {activeEval.isNotOpenYet
                ? 'ยังไม่ถึงเวลาเปิดให้ทำ'
                : activeEval.isBlockedAfterDue
                  ? 'หมดเวลาส่งแล้ว (ปิดรับคำตอบ)'
                  : activeLessonSubmitted && !activeLesson.allowRetake
                    ? `ดูผลคะแนนเดิม (${activeLessonSubmitted.score}/${activeLessonSubmitted.maxScore})`
                    : activeLessonSubmitted
                      ? `ทำซ้ำอีกครั้ง (${activeLesson.exercises.length} ข้อ)`
                      : activeLessonInProgress
                        ? `ทำต่อแบบฝึกหัด (${activeLesson.exercises.length} ข้อ)`
                        : `เริ่มทำแบบฝึกหัด (${activeLesson.exercises.length} ข้อ)`}
            </button>
          )}
        </main>
      </div>
    );
  }

  // 5. Primary Home with Responsive Pill Nav & Achievement Progress
  const completionPct =
    visibleLessons.length > 0
      ? Math.round((studentScores.length / visibleLessons.length) * 100)
      : 0;
  const perfectCount = studentScores.filter(
    (s) => s.maxScore > 0 && s.bestScore >= s.maxScore
  ).length;

  return (
    <div className="lumio-student-home min-h-screen bg-sky-50/60 pb-12 overflow-x-hidden">
      <PrimaryFlyInOverlay
        visible={showFlyIn}
        fullMode={flyInFullMode}
        studentName={student.nickname ?? student.firstName}
        onFinish={() => {
          setShowFlyIn(false);
          if (flyInFullMode) markWorldEntrySeenToday('primary', student.id);
        }}
      />
      <header className="lumio-student-hero bg-sky-600 text-white px-4 py-5 sm:py-7">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-white/15 backdrop-blur-xs border border-white/20 px-3 py-1 rounded-full text-sky-50 truncate max-w-full">
              {db.school.name} • ห้อง {classroom?.roomName} • ปี {academicYear?.yearLabel}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold truncate tracking-tight">
              สวัสดี {profile.fullName}
            </h1>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="min-h-[38px] px-3.5 py-1.5 rounded-2xl bg-[linear-gradient(145deg,#fde047,#f59e0b)] text-amber-950 text-xs font-extrabold shadow-[0_4px_0_#b45309,inset_0_1px_2px_rgba(255,255,255,0.65)] inline-flex items-center gap-1.5 font-mono">
                <Star className="w-3.5 h-3.5 fill-amber-950 text-amber-950" aria-hidden="true" />
                {student.totalScore} แต้ม
              </span>
              <span className="min-h-[38px] px-3 py-1.5 rounded-2xl bg-white/15 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 font-mono">
                <Trophy className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                อันดับ #{myRank || '-'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Primary3DShapes />
            <button
              type="button"
              onClick={onLogout}
              aria-label="ออกจากระบบ"
              title="ออกจากระบบ"
              className="lumio-clay-btn min-w-[44px] min-h-[44px] p-2.5 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/25 shadow-[0_4px_0_rgba(7,56,120,0.35)] flex items-center justify-center transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Friendly Pill Navigation - zero overflow at 360px */}
        <div role="tablist" aria-label="เมนูนักเรียน" className="grid grid-cols-3 sm:inline-flex gap-1.5 bg-white p-1.5 rounded-2xl border border-sky-200">
          {[
            { id: 'lessons' as const, label: 'บทเรียน', icon: <BookOpen className="w-4 h-4 shrink-0" /> },
            { id: 'achievements' as const, label: 'ความสำเร็จ', icon: <Award className="w-4 h-4 shrink-0" /> },
            { id: 'leaderboard' as const, label: 'เพื่อนร่วมห้อง', icon: <Trophy className="w-4 h-4 shrink-0" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[44px] px-2.5 sm:px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                activeTab === t.id ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-600 hover:bg-sky-50'
              }`}
            >
              {t.icon}
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>

        {activeTab === 'lessons' && (
          <div className="space-y-4">
            <PrimaryAdventureHero
              studentName={student.nickname ?? student.firstName}
              completedCount={studentScores.length}
              lessonCount={visibleLessons.length}
              currentIndex={(() => {
                const idx = visibleLessons.findIndex((l) => !studentScores.some((s) => s.lessonId === l.id));
                return idx === -1 ? null : idx;
              })()}
              onContinue={() => {
                const next = visibleLessons.find((l) => !studentScores.some((s) => s.lessonId === l.id));
                if (next) setSelectedLessonId(next.id);
                else document.getElementById('primary-lessons-anchor')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
              }}
            />
            <div id="primary-lessons-anchor" aria-hidden="true" />
            <div className="lumio-progress-card bg-white rounded-3xl p-5 border-2 border-sky-200/90 shadow-[0_6px_0_rgba(14,165,233,0.14),0_14px_26px_rgba(14,116,180,0.07)] space-y-2.5">
              <div className="flex justify-between text-xs font-bold text-sky-900">
                <span>ความก้าวหน้าการเรียนของหนู</span>
                <span className="font-mono">
                  {studentScores.length}/{visibleLessons.length} บท ({completionPct}%)
                </span>
              </div>
              <div
                className="w-full h-3.5 bg-sky-100 rounded-full overflow-hidden shadow-[inset_0_2px_4px_rgba(2,132,199,0.14)]"
                role="progressbar"
                aria-valuenow={completionPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="ความก้าวหน้าการเรียน"
              >
                <div
                  className="lumio-progress-gloss h-full rounded-full bg-[linear-gradient(90deg,#0284c7_0%,#38bdf8_65%,#22d3ee_100%)] transition-all duration-500"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>

            {subjects.length > 1 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSubject('all')}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold border transition ${
                    selectedSubject === 'all'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-slate-700 border-sky-200 hover:bg-sky-50'
                  }`}
                >
                  ทุกวิชา ({visibleLessons.length})
                </button>
                {subjects.map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSelectedSubject(subj)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold border transition ${
                      selectedSubject === subj
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-700 border-sky-200 hover:bg-sky-50'
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
            )}

            {(() => {
              const evaluated = filteredLessons.map((les) => ({
                lesson: les,
                evaluation: evaluateLessonScheduleForStudent({
                  lesson: les,
                  attempts: db.quizAttempts,
                  studentId: student.id,
                  nowMs,
                }),
              }));
              const counts: Record<StudentTaskBucket, number> = {
                todo: evaluated.filter((item) => item.evaluation.bucket === 'todo').length,
                done: evaluated.filter((item) => item.evaluation.bucket === 'done').length,
                late: evaluated.filter((item) => item.evaluation.bucket === 'late').length,
              };
              const activeBucket: StudentTaskBucket = hasPickedBucket
                ? taskBucket
                : counts.todo > 0
                  ? 'todo'
                  : counts.late > 0
                    ? 'late'
                    : counts.done > 0
                      ? 'done'
                      : 'todo';
              const bucketItems = evaluated.filter((item) => item.evaluation.bucket === activeBucket);

              return (
                <>
                  <StudentTaskBucketTabs
                    variant="primary"
                    activeBucket={activeBucket}
                    counts={counts}
                    onChange={(b) => {
                      setHasPickedBucket(true);
                      setTaskBucket(b);
                    }}
                  />

                  {bucketItems.length === 0 ? (
                    <EmptyState
                      icon={<BookOpen className="w-6 h-6 text-sky-500" />}
                      title={
                        activeBucket === 'done'
                          ? 'ยังไม่มีงานที่ทำเสร็จแล้ว'
                          : activeBucket === 'late'
                            ? 'เยี่ยมมาก! ไม่มีงานเลยกำหนดส่ง'
                            : 'ยังไม่มีบทเรียนหรือแบบทดสอบที่ต้องทำ'
                      }
                      description={
                        visibleLessons.length === 0
                          ? 'รอคุณครูเปิดบทเรียนให้ห้องเรียนก่อนนะ'
                          : 'ลองสลับดูหมวดอื่นด้านบน'
                      }
                      className="bg-white rounded-3xl border-2 border-solid border-sky-200"
                    />
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {bucketItems.map(({ lesson: les, evaluation }) => {
                        const prog = studentScores.find((p) => p.lessonId === les.id);
                        return (
                          <PrimaryLessonCard
                            key={les.id}
                            lesson={les}
                            bestScore={prog?.bestScore}
                            maxScore={prog?.maxScore}
                            isInProgress={evaluation.isInProgress}
                            evaluation={evaluation}
                            onSelect={() => setSelectedLessonId(les.id)}
                          />
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {activeTab === 'achievements' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white rounded-2xl p-4 border-2 border-sky-200 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                  <Star className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs text-slate-500">คะแนนสะสม</div>
                  <div className="text-lg font-extrabold text-slate-900 font-mono">
                    {student.totalScore}
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border-2 border-sky-200 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs text-slate-500">เรียนจบแล้ว</div>
                  <div className="text-lg font-extrabold text-slate-900 font-mono">
                    {studentScores.length}/{visibleLessons.length}
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border-2 border-sky-200 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs text-slate-500">ได้คะแนนเต็ม</div>
                  <div className="text-lg font-extrabold text-slate-900 font-mono">
                    {perfectCount} บท
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl p-5 border-2 border-sky-200 space-y-3">
              <h2 className="font-bold text-slate-900">คะแนนรายบทเรียนของฉัน</h2>
              {studentScores.length === 0 ? (
                <EmptyState
                  icon={<Award className="w-6 h-6 text-sky-500" />}
                  title="ยังไม่มีคะแนน"
                  description="ลองทำแบบฝึกหัดบทแรกดูนะ!"
                />
              ) : (
                studentScores.map((s) => {
                  const les = db.lessons.find((l) => l.id === s.lessonId);
                  return (
                    <div
                      key={s.lessonId}
                      className="p-3.5 rounded-2xl bg-sky-50/60 border border-sky-100 flex justify-between items-center gap-2 text-sm"
                    >
                      <span className="font-bold text-slate-800 truncate">
                        {les?.title ?? s.lessonId}
                      </span>
                      <Badge variant="primary" className="font-mono shrink-0">
                        {s.bestScore}/{s.maxScore}
                      </Badge>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-sky-200/90 shadow-[0_7px_0_rgba(14,165,233,0.14),0_16px_30px_rgba(14,116,180,0.08)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900 text-base sm:text-lg">
                อันดับห้อง {classroom?.roomName}
              </h2>
              <Badge variant="primary" size="md" className="font-mono">
                {classmates.length} คน
              </Badge>
            </div>
            <StudentPodium3D
              topThree={classmates.slice(0, 3)}
              currentStudentId={student.id}
              variant="primary"
              formatName={(m) => m.nickname ?? m.firstName}
            />
            <div className="p-3.5 rounded-2xl bg-[linear-gradient(110deg,#0284c7,#0ea5e9)] text-white text-sm font-bold flex justify-between shadow-[0_5px_0_#0369a1]">
              <span>อันดับของคุณ: #{myRank || '-'}</span>
              <span className="font-mono">{student.totalScore} แต้ม</span>
            </div>
            <div className="space-y-2">
              {classmates.slice(0, 5).map((mate, idx) => (
                <div
                  key={mate.id}
                  className={`p-3.5 rounded-2xl border flex justify-between items-center gap-2 text-sm ${
                    mate.id === student.id
                      ? 'bg-sky-50 border-sky-400 shadow-xs'
                      : 'bg-slate-50/80 border-slate-200'
                  }`}
                >
                  <span className="font-semibold truncate flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs font-extrabold font-mono text-slate-700 shrink-0">
                      {idx + 1}
                    </span>
                    <span className="truncate">
                      {mate.nickname ?? mate.firstName} ({mate.studentCode})
                    </span>
                  </span>
                  <span className="font-bold text-sky-700 font-mono shrink-0">
                    {mate.totalScore} แต้ม
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
