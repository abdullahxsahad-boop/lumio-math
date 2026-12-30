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
  Play,
  Send,
  ShieldAlert,
  Trophy,
  User,
  XCircle,
} from 'lucide-react';
import { canStudentAccessLesson } from '../../services/accessControl';
import { getVisibleExplanationForStudent } from '../../services/experienceResolver';
import {
  evaluateLessonScheduleForStudent,
  LessonScheduleEvaluation,
  StudentTaskBucket,
} from '../../services/quizSchedule';
import { Lesson, QuizAttempt, StudentRecord } from '../../types';
import { AppShell } from '../AppShell';
import { AlertBanner, Badge, Button, Card, EmptyState, Modal } from '../ui';
import { MathText } from '../MathText';
import { StudentExperienceProps } from './KindergartenStudentView';
import { Secondary3DCube, StudentPodium3D, useCard3DTilt } from './Math3DVisuals';
import { ExerciseImageBlock, ExtraQuestionInput } from './QuestionInput';
import {
  AttemptCountdownBadge,
  ScheduleStatusPill,
  StudentTaskBucketTabs,
  useSyncedNow,
} from './QuizScheduleUI';
import { SecondaryFlyInOverlay, SecondaryStationHero } from '../universe/SecondaryStationEntry';
import { usePrefersReducedMotion } from '../universe/useMotionAndWebGL';
import {
  hasSeenWorldEntryToday,
  isLowPowerDevice,
  markWorldEntrySeenToday,
} from '../universe/worldEntryHelpers';

interface SecondaryTiltCardProps {
  lesson: Lesson;
  bestScore?: number;
  maxScore?: number;
  totalPoints: number;
  isInProgress: boolean;
  evaluation: LessonScheduleEvaluation;
  onSelect: () => void;
}

const SecondaryLessonCard: React.FC<SecondaryTiltCardProps> = ({
  lesson,
  bestScore,
  maxScore,
  totalPoints,
  isInProgress,
  evaluation,
  onSelect,
}) => {
  const tilt = useCard3DTilt(4.5);
  return (
    <button
      ref={tilt.ref}
      type="button"
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      onClick={onSelect}
      className="lumio-tilt-card bg-white rounded-2xl p-5 border border-slate-200/90 shadow-[0_8px_24px_rgba(15,23,42,0.05),0_1px_2px_rgba(15,23,42,0.04)] hover:border-blue-500/80 hover:shadow-[0_18px_36px_rgba(29,78,216,0.11)] text-left flex flex-col justify-between group"
    >
      <div className="w-full space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 text-white shadow-xs">
            <span className="font-mono">#{lesson.chapterNumber}</span>
            <span className="text-slate-300 font-medium">{lesson.gradeLabel}</span>
          </span>
          <span className="flex items-center gap-1 text-xs text-slate-500 shrink-0 font-medium">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" /> {lesson.estimatedMinutes} นาที
          </span>
        </div>
        <h3 className="font-bold text-slate-900 text-base group-hover:text-blue-700 transition">
          {lesson.title}
        </h3>
        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
          {lesson.description}
        </p>
        <ScheduleStatusPill lesson={lesson} evaluation={evaluation} />
      </div>

      <div className="w-full mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
        <span className="text-slate-500 font-mono">
          {lesson.exercises.length} ข้อ • {totalPoints} คะแนน
        </span>
        {bestScore !== undefined ? (
          <Badge variant="success" size="sm">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {bestScore}/{maxScore}
            </span>
          </Badge>
        ) : isInProgress ? (
          <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
            <Play className="w-3.5 h-3.5 shrink-0 fill-current" aria-hidden="true" />
            ทำต่อเลย
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 font-semibold text-blue-700 group-hover:translate-x-0.5 transition">
            เริ่มเรียน
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </span>
        )}
      </div>
    </button>
  );
};

type StudentTab = 'lessons' | 'leaderboard' | 'profile';

function formatMaskedStudentName(stu: StudentRecord): string {
  if (stu.nickname) {
    return `${stu.nickname} (${stu.studentCode})`;
  }
  const initial = stu.lastName ? `${stu.lastName.charAt(0)}.` : '';
  return `${stu.firstName} ${initial} (${stu.studentCode})`.trim();
}

export const SecondaryStudentView: React.FC<StudentExperienceProps> = ({
  db,
  student,
  profile,
  modeLabel,
  visibleLessons,
  serverClockOffsetMs = 0,
  onStartOrResumeQuiz,
  onUpdateQuizDraft,
  onSubmitQuiz,
  onLogout,
}) => {
  const nowMs = useSyncedNow(serverClockOffsetMs);
  const reducedMotion = usePrefersReducedMotion();
  const [seenToday] = useState<boolean>(() => hasSeenWorldEntryToday('secondary', student.id));
  const flyInFullMode = !reducedMotion && !isLowPowerDevice() && !seenToday;
  const [showFlyIn, setShowFlyIn] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    const hasInProgress = db.quizAttempts.some((a) => a.studentId === student.id && a.status === 'in_progress');
    return !params.get('lesson') && !hasInProgress;
  });
  const [activeTab, setActiveTab] = useState<StudentTab>('lessons');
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
  const [accessError, setAccessError] = useState<string>('');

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
  const grade = db.grades.find((g) => g.id === student.gradeId);
  const academicYear = db.academicYears.find((y) => y.id === student.academicYearId);

  const requestedLesson: Lesson | null = selectedLessonId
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

  const subjects = Array.from(new Set(visibleLessons.map((l) => l.subject)));
  const filteredLessons =
    selectedSubject === 'all'
      ? visibleLessons
      : visibleLessons.filter((l) => l.subject === selectedSubject);

  const classmates = db.students
    .filter(
      (s) =>
        s.classroomId === student.classroomId &&
        s.academicYearId === student.academicYearId &&
        s.status === 'active'
    )
    .sort((a, b) => b.totalScore - a.totalScore);
  const myRank = classmates.findIndex((c) => c.id === student.id) + 1;
  const classAvg =
    classmates.length > 0
      ? Math.round(classmates.reduce((sum, c) => sum + c.totalScore, 0) / classmates.length)
      : 0;

  const avgScorePct =
    studentScores.length > 0
      ? Math.round(
          studentScores.reduce(
            (sum, s) => sum + (s.maxScore > 0 ? (s.bestScore / s.maxScore) * 100 : 0),
            0
          ) / studentScores.length
        )
      : 0;

  const handleConfirmSubmitQuiz = async () => {
    if (!inProgressAttempt || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const result = await onSubmitQuiz(inProgressAttempt.id);
      setShowConfirmSubmit(false);
      if (result) setSubmittedAttempt(result);
    } catch (error) {
      setAccessError(error instanceof Error ? error.message : 'ส่งคำตอบไม่สำเร็จ');
    } finally { setIsSubmitting(false); }
  };

  // 1. Secondary Quiz Mode
  if (inProgressAttempt && activeLesson && inProgressAttempt.lessonId === activeLesson.id) {
    const questions = activeLesson.exercises;
    const totalQ = questions.length;
    const currentIndex = Math.min(
      Math.max(0, inProgressAttempt.currentQuestionIndex),
      Math.max(0, totalQ - 1)
    );
    const currentQ = questions[currentIndex];
    const answeredCount = questions.filter(
      (q) => (inProgressAttempt.draftAnswers[q.id] ?? '').trim().length > 0
    ).length;
    const unansweredCount = totalQ - answeredCount;
    const rawAns = currentQ ? inProgressAttempt.draftAnswers[currentQ.id] ?? '' : '';

    return (
      <div className="min-h-screen bg-[#F6F7F9] pb-20 overflow-x-hidden">
        <header className="sticky top-0 z-20 bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 text-xs font-semibold border border-amber-500/20 truncate">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">ล็อกบทเรียนระหว่างทำข้อสอบ</span>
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
              className="min-h-[44px] text-xs font-semibold text-slate-200 hover:text-white px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 shrink-0 transition"
            >
              ออกจากหน้านี้
            </button>
          </div>
        </header>

        <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-4">
          <Card className="rounded-2xl space-y-3.5" padding="md">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-bold text-slate-900 text-base truncate">{activeLesson.title}</h1>
              <Badge variant="primary" size="md" className="shrink-0">
                ข้อที่ {currentIndex + 1} / {totalQ}
              </Badge>
            </div>

            <div
              className="w-full h-2 bg-slate-100 rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={totalQ > 0 ? Math.round((answeredCount / totalQ) * 100) : 0}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="ความคืบหน้าในการทำข้อสอบ"
            >
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: `${totalQ > 0 ? Math.round((answeredCount / totalQ) * 100) : 0}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>ตอบแล้ว {answeredCount} ข้อ</span>
              <span>ยังไม่ได้ตอบ {unansweredCount} ข้อ</span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {questions.map((q, idx) => {
                const isAnswered = (inProgressAttempt.draftAnswers[q.id] ?? '').trim().length > 0;
                const isCurrent = idx === currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() =>
                      onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: idx })
                    }
                    aria-label={`ไปข้อที่ ${idx + 1}`}
                    className={`min-w-[44px] min-h-[44px] px-2 rounded-xl text-xs font-bold transition border ${
                      isCurrent
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : isAnswered
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </Card>

          {currentQ ? (
            <Card className="rounded-2xl space-y-4" padding="md">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="neutral" size="md">
                  ข้อที่ {currentIndex + 1} •{' '}
                  {currentQ.type === 'numeric'
                    ? 'กรอกตัวเลข'
                    : currentQ.type === 'matching'
                      ? 'จับคู่คำตอบ'
                      : currentQ.type === 'written'
                        ? 'แสดงวิธีทำ (ครูตรวจ)'
                        : 'ปรนัย'}
                </Badge>
                <span className="text-xs font-bold text-blue-700">{currentQ.points} คะแนน</span>
              </div>

              <div className="text-base sm:text-lg font-semibold text-slate-900 leading-relaxed">
                <MathText text={currentQ.questionText} />
              </div>
              <ExerciseImageBlock imageUrl={currentQ.imageUrl} />

              {currentQ.type === 'matching' || currentQ.type === 'written' ? (
                <ExtraQuestionInput
                  exercise={currentQ}
                  value={rawAns}
                  accent="blue"
                  onChange={(value) =>
                    onUpdateQuizDraft(inProgressAttempt.id, {
                      answer: { questionId: currentQ.id, value },
                    })
                  }
                />
              ) : currentQ.type === 'multiple_choice' && currentQ.options ? (
                <div className="space-y-2.5">
                  {currentQ.options.map((opt, optIdx) => {
                    const selected = rawAns === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          onUpdateQuizDraft(inProgressAttempt.id, {
                            answer: { questionId: currentQ.id, value: opt },
                          })
                        }
                        className={`w-full min-h-[52px] text-left px-4 py-3.5 rounded-xl border text-sm font-medium transition flex items-center gap-3 ${
                          selected
                            ? 'border-blue-600 bg-blue-50/70 text-blue-950 ring-1 ring-blue-600'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {optIdx + 1}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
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
                      placeholder="พิมพ์คำตอบเป็นตัวเลข เช่น 180 หรือ -6"
                      className="w-full min-h-[48px] pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-base font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1 transition"
                    >
                      <Delete className="w-4 h-4" /> ลบ 1 ตัว
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2">
                <Button
                  variant="outline"
                  disabled={currentIndex === 0}
                  onClick={() =>
                    onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex - 1 })
                  }
                  leftIcon={<ChevronLeft className="w-4 h-4" />}
                  className="min-h-[44px]"
                >
                  ข้อก่อนหน้า
                </Button>
                <Button
                  variant="outline"
                  disabled={currentIndex >= totalQ - 1}
                  onClick={() =>
                    onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex + 1 })
                  }
                  rightIcon={<ChevronRight className="w-4 h-4" />}
                  className="min-h-[44px]"
                >
                  ข้อถัดไป
                </Button>
              </div>
            </Card>
          ) : null}

          <button
            type="button"
            onClick={() => setShowConfirmSubmit(true)}
            className="w-full min-h-[52px] py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition"
          >
            <Send className="w-4 h-4" /> ส่งแบบทดสอบ ({answeredCount}/{totalQ} ข้อ)
          </button>
        </main>

        <Modal
          open={showConfirmSubmit}
          onClose={() => setShowConfirmSubmit(false)}
          title="คุณต้องการส่งแบบทดสอบใช่หรือไม่?"
          size="sm"
          closeLabel="ปิดหน้าต่าง"
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              ตอบแล้ว <span className="font-bold text-emerald-700">{answeredCount}</span> ข้อ •
              ยังไม่ได้ตอบ <span className="font-bold text-amber-600">{unansweredCount}</span> ข้อ
            </p>
            <div className="flex gap-2.5 pt-1">
              <Button
                variant="outline"
                fullWidth
                onClick={() => setShowConfirmSubmit(false)}
                className="min-h-[44px]"
              >
                กลับไปทำต่อ
              </Button>
              <Button
                variant="primary"
                fullWidth
                loading={isSubmitting}
                onClick={handleConfirmSubmitQuiz}
                className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700"
              >
                ยืนยันส่งคำตอบ
              </Button>
            </div>
          </div>
        </Modal>

        <Modal
          open={showLeaveWarning}
          onClose={() => setShowLeaveWarning(false)}
          size="sm"
          closeLabel="ปิดหน้าต่าง"
        >
          <div className="py-2 space-y-4">
            <div className="flex items-center gap-2 text-amber-600 font-bold">
              <AlertTriangle className="w-5 h-5 shrink-0" /> อยู่ระหว่างทำแบบทดสอบ
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              ไม่สามารถย้อนกลับไปอ่านบทเรียนหรือออกจากหน้าแบบทดสอบได้จนกว่าจะกดส่งแบบทดสอบ
            </p>
            <Button
              variant="primary"
              fullWidth
              onClick={() => setShowLeaveWarning(false)}
              className="min-h-[44px] bg-slate-900 hover:bg-slate-800"
            >
              ทำแบบทดสอบต่อ
            </Button>
          </div>
        </Modal>
      </div>
    );
  }

  // 2. Secondary Result Summary (Respects 3-mode explanationPolicy)
  if (submittedAttempt && activeLesson) {
    const expPolicy = getVisibleExplanationForStudent(activeLesson);
    return (
      <div className="min-h-screen bg-[#F6F7F9] pb-12 overflow-x-hidden">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-3.5 flex items-center justify-between gap-2">
          <span className="font-bold text-slate-900 text-sm">สรุปผลแบบทดสอบ</span>
          <Badge variant="primary" size="md">
            {activeLesson.gradeLabel}
          </Badge>
        </header>

        <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-4">
          <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Award className="w-9 h-9" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">{activeLesson.title}</h2>
              <p className="text-xs text-slate-500 mt-1">บันทึกคะแนนเข้าสู่ระบบเรียบร้อยแล้ว</p>
              {(submittedAttempt.isLate || submittedAttempt.submittedReason === 'time_expired') && (
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {submittedAttempt.isLate && <Badge variant="warning" size="sm">ส่งช้า</Badge>}
                  {submittedAttempt.submittedReason === 'time_expired' && (
                    <Badge variant="neutral" size="sm">ส่งอัตโนมัติเมื่อหมดเวลา</Badge>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200/80">
                <div className="text-xs text-blue-700 font-medium">คะแนนที่ได้</div>
                <div className="text-2xl font-bold text-blue-950 font-mono mt-0.5">
                  {submittedAttempt.score}/{submittedAttempt.maxScore}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-600 font-medium">คิดเป็นเปอร์เซ็นต์</div>
                <div className="text-2xl font-bold text-slate-900 font-mono mt-0.5">
                  {submittedAttempt.percentage}%
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200/70">
                ถูก {submittedAttempt.correctCount} ข้อ
              </div>
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-800 font-semibold border border-rose-200/70">
                ผิด {submittedAttempt.wrongCount} ข้อ
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100 text-slate-700 font-semibold">
                ไม่ตอบ {submittedAttempt.unansweredCount} ข้อ
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                variant="outline"
                fullWidth
                onClick={() => setSubmittedAttempt(null)}
                className="min-h-[48px]"
              >
                กลับไปอ่านบทเรียน
              </Button>
              <Button
                variant="primary"
                fullWidth
                onClick={() => {
                  setSubmittedAttempt(null);
                  setSelectedLessonId(null);
                }}
                className="min-h-[48px] bg-slate-900 hover:bg-slate-800"
              >
                หน้ารายการบทเรียน
              </Button>
            </div>
          </div>

          {!expPolicy.showCorrectAnswer ? (
            <AlertBanner
              variant="info"
              title="ครูผู้สอนตั้งค่าซ่อนเฉลยและคำอธิบายสำหรับแบบทดสอบนี้"
              className="rounded-2xl"
            />
          ) : (
            submittedAttempt.gradedAnswers && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-800 px-1">
                  {expPolicy.showExplanationText ? 'เฉลยและคำอธิบายรายข้อ' : 'เฉลยคำตอบรายข้อ'}
                </h3>
                {activeLesson.exercises.map((ex, idx) => {
                  const ans = submittedAttempt.gradedAnswers?.find((a) => a.questionId === ex.id);
                  const isCorrect = ans?.isCorrect ?? false;
                  return (
                    <div
                      key={ex.id}
                      className={`rounded-2xl p-4 border text-sm space-y-1.5 ${
                        isCorrect
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-rose-50/60 border-rose-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 font-bold">
                        <span className="flex items-start gap-1.5">
                          {isCorrect ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          )}
                          <span>
                            ข้อที่ {idx + 1}: {ex.questionText}
                          </span>
                        </span>
                        <span className="text-xs font-mono shrink-0">
                          +{ans?.earnedPoints ?? 0}/{ex.points}
                        </span>
                      </div>
                      <div className="text-xs text-slate-700 pl-5">
                        คำตอบของคุณ: <span className="font-semibold">{ans?.rawAnswer || '-'}</span>{' '}
                        • เฉลย: <span className="font-semibold">{ans?.correctAnswer ?? ex.correctAnswer}</span>
                      </div>
                      {expPolicy.showExplanationText && (
                        <div className="text-xs text-slate-600 whitespace-pre-line leading-relaxed pl-5">
                          {ans?.explanation ?? ex.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          )}
        </main>
      </div>
    );
  }

  // 3. Unauthorized Lesson Guard
  if (selectedLessonId && (!requestedLesson || !lessonAccess.allowed)) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 border border-slate-200 shadow-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">ไม่มีสิทธิ์เข้าถึงบทเรียนนี้</h2>
          <p className="text-sm text-slate-600">
            {lessonAccess.reason ?? 'ไม่พบบทเรียนหรือบทเรียนไม่ได้เผยแพร่ให้ห้องเรียนของคุณ'}
          </p>
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              setSelectedLessonId(null);
              window.history.replaceState({}, '', window.location.pathname);
            }}
            className="min-h-[44px] bg-slate-900 hover:bg-slate-800"
          >
            กลับหน้ารายการบทเรียนของฉัน
          </Button>
        </div>
      </div>
    );
  }

  // 4. Secondary Lesson Reader
  if (activeLesson) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] pb-20 overflow-x-hidden">
        <header className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedLessonId(null);
              setAccessError('');
            }}
            className="min-h-[44px] px-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition"
          >
            <ChevronLeft className="w-5 h-5" /> กลับหน้าบทเรียน
          </button>
          <Badge variant="primary" size="md" className="shrink-0">
            {activeLesson.gradeLabel} • บทที่ {activeLesson.chapterNumber}
          </Badge>
        </header>

        <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-4">
          <Card className="rounded-2xl" padding="md">
            <div className="text-xs font-semibold text-blue-700 mb-1">{activeLesson.subject}</div>
            <h1 className="text-xl font-bold text-slate-900">{activeLesson.title}</h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              {activeLesson.description}
            </p>
          </Card>

          {activeLesson.blocks.map((block, idx) => {
            if (block.type === 'heading') {
              return (
                <h2 key={idx} className="text-lg font-bold text-slate-900 pt-2">
                  {block.content}
                </h2>
              );
            }
            if (block.type === 'formula') {
              return (
                <div key={idx} className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4">
                  {block.title && (
                    <div className="text-xs font-bold uppercase text-blue-800 mb-1">
                      {block.title}
                    </div>
                  )}
                  <div className="text-sm font-semibold text-slate-900 whitespace-pre-line">
                    {block.content}
                  </div>
                </div>
              );
            }
            if (block.type === 'example') {
              return (
                <div
                  key={idx}
                  className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4"
                >
                  {block.title && (
                    <div className="text-xs font-bold text-emerald-800 mb-1">{block.title}</div>
                  )}
                  <div className="text-sm text-emerald-950 whitespace-pre-line leading-relaxed">
                    {block.content}
                  </div>
                </div>
              );
            }
            return (
              <p
                key={idx}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 text-sm text-slate-700 leading-relaxed"
              >
                {block.content}
              </p>
            );
          })}

          {accessError && (
            <AlertBanner variant="error" title={accessError} className="rounded-xl" />
          )}

          {activeLesson.exercises.length > 0 && (() => {
            const activeEval = evaluateLessonScheduleForStudent({
              lesson: activeLesson,
              attempts: db.quizAttempts,
              studentId: student.id,
              nowMs,
            });
            const canStart = (!activeEval.isNotOpenYet && !activeEval.isBlockedAfterDue) || activeLessonSubmitted;
            return (
              <div className="space-y-2.5">
                <div className="flex justify-center">
                  <ScheduleStatusPill lesson={activeLesson} evaluation={activeEval} />
                </div>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={async () => {
                    try {
                      const res = await onStartOrResumeQuiz(student.id, activeLesson.id);
                      if (!res.ok) setAccessError(res.error ?? 'ไม่สามารถเริ่มทำแบบทดสอบได้');
                      else if (res.data?.status === 'submitted') setSubmittedAttempt(res.data);
                    } catch (error) { setAccessError(error instanceof Error ? error.message : 'เริ่มแบบทดสอบไม่สำเร็จ'); }
                  }}
                  className="w-full min-h-[52px] py-3.5 rounded-2xl bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600 text-white font-semibold text-sm shadow-sm transition"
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
                            ? `ทำต่อแบบทดสอบ (${activeLesson.exercises.length} ข้อ)`
                            : `เริ่มทำแบบทดสอบ (${activeLesson.exercises.length} ข้อ)`}
                </button>
              </div>
            );
          })()}
        </main>
      </div>
    );
  }

  // 5. Secondary Home (Editorial AppShell)
  return (
    <AppShell
      schoolName={db.school.name}
      userName={profile.fullName}
      userSubtitle={`ปี ${academicYear?.yearLabel ?? '-'} • ${grade?.name ?? '-'} • ${classroom?.roomName ?? '-'}`}
      modeLabel={modeLabel}
      accentColor="blue"
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as StudentTab)}
      onLogout={onLogout}
      navItems={[
        { id: 'lessons', label: 'บทเรียนของฉัน', icon: <BookOpen className="w-4 h-4" /> },
        { id: 'leaderboard', label: 'อันดับห้องเรียน', icon: <Trophy className="w-4 h-4" /> },
        { id: 'profile', label: 'ข้อมูลของฉัน', icon: <User className="w-4 h-4" /> },
      ]}
      headerRight={
        <div className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold font-mono">
          {student.totalScore} คะแนน
        </div>
      }
    >
      <SecondaryFlyInOverlay
        visible={showFlyIn}
        fullMode={flyInFullMode}
        studentName={student.nickname ?? student.firstName}
        onFinish={() => {
          setShowFlyIn(false);
          if (flyInFullMode) markWorldEntrySeenToday('secondary', student.id);
        }}
      />
      {activeTab === 'lessons' && (
        <div className="space-y-5">
          <SecondaryStationHero
            studentName={student.nickname ?? student.firstName}
            completedCount={studentScores.length}
            lessonCount={visibleLessons.length}
            avgScorePct={avgScorePct}
            totalScore={student.totalScore}
            onContinue={() => {
              const next = visibleLessons.find((l) => !studentScores.some((s) => s.lessonId === l.id));
              if (next) setSelectedLessonId(next.id);
              else window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
            }}
          />
          <div className="lumio-secondary-hero rounded-[28px] p-6 sm:p-7 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="min-w-0 space-y-3 relative z-10">
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold bg-white/10 backdrop-blur-md border border-white/15 px-3 py-1 rounded-full text-sky-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                ห้องเรียน {classroom?.roomName} • ปีการศึกษา {academicYear?.yearLabel}
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight truncate">
                  สวัสดี {student.nickname ?? student.firstName}
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 mt-1">
                  แสดงเฉพาะบทเรียนที่เปิดสอนสำหรับห้อง {classroom?.roomName}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2.5 max-w-sm">
                <div className="px-3 py-2.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 text-center">
                  <div className="text-[11px] text-slate-300">บทเรียน</div>
                  <div className="text-lg font-extrabold text-white font-mono">
                    {visibleLessons.length}
                  </div>
                </div>
                <div className="px-3 py-2.5 rounded-xl bg-sky-500/20 backdrop-blur-md border border-sky-300/25 text-center">
                  <div className="text-[11px] text-sky-200">สำเร็จแล้ว</div>
                  <div className="text-lg font-extrabold text-white font-mono">
                    {studentScores.length}
                  </div>
                </div>
                <div className="px-3 py-2.5 rounded-xl bg-emerald-500/20 backdrop-blur-md border border-emerald-300/25 text-center">
                  <div className="text-[11px] text-emerald-200">เฉลี่ย</div>
                  <div className="text-lg font-extrabold text-white font-mono">
                    {avgScorePct}%
                  </div>
                </div>
              </div>
            </div>
            <Secondary3DCube />
          </div>

          {subjects.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedSubject('all')}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border transition ${
                  selectedSubject === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                ทุกวิชา ({visibleLessons.length})
              </button>
              {subjects.map((subj) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setSelectedSubject(subj)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border transition ${
                    selectedSubject === subj
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>
          )}

          {(() => {
            const evaluated = filteredLessons.map((lesson) => ({
              lesson,
              evaluation: evaluateLessonScheduleForStudent({
                lesson,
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
            const bucketBySubject = bucketItems.reduce<Record<string, typeof bucketItems>>((acc, item) => {
              if (!acc[item.lesson.subject]) acc[item.lesson.subject] = [];
              acc[item.lesson.subject].push(item);
              return acc;
            }, {});

            return (
              <>
                <StudentTaskBucketTabs
                  variant="secondary"
                  activeBucket={activeBucket}
                  counts={counts}
                  onChange={(b) => {
                    setHasPickedBucket(true);
                    setTaskBucket(b);
                  }}
                />

                {bucketItems.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen className="w-6 h-6 text-slate-400" />}
                    title={
                      activeBucket === 'done'
                        ? 'ยังไม่มีงานที่ทำเสร็จแล้ว'
                        : activeBucket === 'late'
                          ? 'เยี่ยมมาก ไม่มีงานเลยกำหนดส่ง'
                          : 'ยังไม่มีบทเรียนหรือแบบทดสอบที่ต้องทำ'
                    }
                    description={
                      visibleLessons.length === 0
                        ? 'เมื่อครูผู้สอนเผยแพร่บทเรียนให้ห้องเรียนของคุณ รายการบทเรียนจะปรากฏที่นี่'
                        : 'ลองสลับดูหมวดอื่นด้านบน'
                    }
                  />
                ) : (
                  Object.entries(bucketBySubject).map(([subject, items]) => (
                    <div key={subject} className="space-y-3">
                      <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider px-1">
                        วิชา{subject}
                      </h2>
                      <div className="grid gap-3.5 sm:grid-cols-2">
                        {items.map(({ lesson, evaluation }) => {
                          const prog = studentScores.find((p) => p.lessonId === lesson.id);
                          const maxPts = lesson.exercises.reduce((s, e) => s + e.points, 0);
                          return (
                            <SecondaryLessonCard
                              key={lesson.id}
                              lesson={lesson}
                              bestScore={prog?.bestScore}
                              maxScore={prog?.maxScore}
                              totalPoints={maxPts}
                              isInProgress={evaluation.isInProgress}
                              evaluation={evaluation}
                              onSelect={() => setSelectedLessonId(lesson.id)}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </>
            );
          })()}
        </div>
      )}

      {activeTab === 'leaderboard' && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-[0_8px_28px_rgba(15,23,42,0.06)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                ตารางคะแนนห้อง {classroom?.roomName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                แสดงเฉพาะนักเรียนในห้องเดียวกัน • เฉลี่ยห้อง: {classAvg} คะแนน
              </p>
            </div>
            <Badge variant="primary" size="md" className="font-mono">
              {classmates.length} คน
            </Badge>
          </div>

          <StudentPodium3D
            topThree={classmates.slice(0, 3)}
            currentStudentId={student.id}
            variant="secondary"
            formatName={formatMaskedStudentName}
          />

          <div className="p-4 rounded-2xl bg-[linear-gradient(120deg,#0f172a,#1e3a8a)] text-white flex items-center justify-between gap-2 shadow-[0_10px_24px_rgba(15,23,42,0.18)]">
            <div className="text-sm font-medium">
              อันดับของคุณในห้อง: <span className="text-lg font-extrabold font-mono">#{myRank || '-'}</span>
            </div>
            <div className="text-sm font-extrabold font-mono text-sky-300 shrink-0">
              {student.totalScore} คะแนน
            </div>
          </div>

          <div className="space-y-2">
            {classmates.slice(0, 5).map((mate, idx) => (
              <div
                key={mate.id}
                className={`flex items-center justify-between gap-2 p-3.5 rounded-xl border ${
                  mate.id === student.id
                    ? 'border-blue-400 bg-blue-50/50'
                    : 'border-slate-200/80 bg-slate-50/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs font-bold text-slate-700 font-mono shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-semibold text-slate-800 truncate">
                    {formatMaskedStudentName(mate)}
                  </span>
                </div>
                <span className="text-sm font-bold text-slate-900 font-mono shrink-0">
                  {mate.totalScore} คะแนน
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-5">
          <h2 className="text-lg font-bold text-slate-900">ข้อมูลบัญชีและความก้าวหน้า</h2>
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs text-slate-500">ชื่อ-นามสกุล</div>
              <div className="font-semibold text-slate-900 mt-0.5">{profile.fullName}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs text-slate-500">ระดับชั้น / ห้อง / ปีการศึกษา</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {grade?.name} • {classroom?.roomName} • ปี {academicYear?.yearLabel}
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-800 mb-2.5">ประวัติคะแนนรายบทเรียน</h3>
            {studentScores.length === 0 ? (
              <EmptyState
                icon={<Award className="w-6 h-6 text-slate-400" />}
                title="ยังไม่มีประวัติการทำแบบฝึกหัด"
                description="เลือกบทเรียนแล้วเริ่มทำแบบฝึกหัดเพื่อสะสมคะแนน"
              />
            ) : (
              <div className="space-y-2">
                {studentScores.map((s) => {
                  const les = db.lessons.find((l) => l.id === s.lessonId);
                  return (
                    <div
                      key={s.lessonId}
                      className="flex items-center justify-between gap-2 p-3.5 rounded-xl border border-slate-200/80"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-800 truncate">
                          {les?.title ?? s.lessonId}
                        </div>
                        <div className="text-xs text-slate-500">ส่งแล้ว {s.attemptsCount} ครั้ง</div>
                      </div>
                      <Badge variant="success" className="font-mono shrink-0">
                        {s.bestScore} / {s.maxScore}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
};
