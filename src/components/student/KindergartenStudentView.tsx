import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Delete,
  Lock,
  LogOut,
  Palette,
  Play,
  ShieldAlert,
  Sparkles,
  Star,
  XCircle,
} from 'lucide-react';
import { canStudentAccessLesson } from '../../services/accessControl';
import { getVisibleExplanationForStudent } from '../../services/experienceResolver';
import {
  evaluateLessonScheduleForStudent,
  LessonScheduleEvaluation,
  StudentTaskBucket,
} from '../../services/quizSchedule';
import { ActionResult } from '../../store/useAppStore';
import { AppDatabase, Lesson, QuizAttempt, StudentRecord, UserProfile } from '../../types';
import { AlertBanner, Badge, Button, Card, EmptyState, Modal } from '../ui';
import { MathText } from '../MathText';
import {
  KindergartenFlyInOverlay,
  KindergartenMascotHero,
} from '../universe/KindergartenSkyGarden';
import { usePrefersReducedMotion } from '../universe/useMotionAndWebGL';
import {
  hasSeenWorldEntryToday,
  isLowPowerDevice,
  loadSoundPreference,
  markWorldEntrySeenToday,
  saveSoundPreference,
} from '../universe/worldEntryHelpers';
import { Kindergarten3DOrnaments, useCard3DTilt } from './Math3DVisuals';
import { ExerciseImageBlock, ExtraQuestionInput } from './QuestionInput';
import {
  AttemptCountdownBadge,
  ScheduleStatusPill,
  StudentTaskBucketTabs,
  useSyncedNow,
} from './QuizScheduleUI';

export interface StudentExperienceProps {
  db: AppDatabase;
  student: StudentRecord;
  profile: UserProfile;
  modeLabel: string;
  visibleLessons: Lesson[];
  serverClockOffsetMs?: number;
  onStartOrResumeQuiz: (studentId: string, lessonId: string) => ActionResult<QuizAttempt> | Promise<ActionResult<QuizAttempt>>;
  onUpdateQuizDraft: (
    attemptId: string,
    updates: { questionIndex?: number; answer?: { questionId: string; value: string } }
  ) => void;
  onSubmitQuiz: (attemptId: string) => QuizAttempt | null | Promise<QuizAttempt | null>;
  onLogout: () => void;
}

const KINDERGARTEN_NUMPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.'];

const CLAY_PALETTES = [
  {
    border: 'border-amber-300',
    shadow: 'shadow-[0_8px_0_#f59e0b,0_16px_28px_rgba(245,158,11,0.18)] hover:shadow-[0_11px_0_#f59e0b,0_20px_34px_rgba(245,158,11,0.24)] active:shadow-[0_3px_0_#f59e0b]',
    medallion: 'bg-[linear-gradient(145deg,#fde047,#f59e0b)] shadow-[0_4px_0_#b45309,inset_0_2px_4px_rgba(255,255,255,0.6)] text-amber-950',
    pill: 'bg-amber-100 text-amber-900',
    cta: 'text-amber-700',
  },
  {
    border: 'border-sky-300',
    shadow: 'shadow-[0_8px_0_#38bdf8,0_16px_28px_rgba(14,165,233,0.18)] hover:shadow-[0_11px_0_#38bdf8,0_20px_34px_rgba(14,165,233,0.24)] active:shadow-[0_3px_0_#38bdf8]',
    medallion: 'bg-[linear-gradient(145deg,#7dd3fc,#0284c7)] shadow-[0_4px_0_#0369a1,inset_0_2px_4px_rgba(255,255,255,0.6)] text-white',
    pill: 'bg-sky-100 text-sky-900',
    cta: 'text-sky-700',
  },
  {
    border: 'border-emerald-300',
    shadow: 'shadow-[0_8px_0_#34d399,0_16px_28px_rgba(16,185,129,0.18)] hover:shadow-[0_11px_0_#34d399,0_20px_34px_rgba(16,185,129,0.24)] active:shadow-[0_3px_0_#34d399]',
    medallion: 'bg-[linear-gradient(145deg,#6ee7b7,#059669)] shadow-[0_4px_0_#047857,inset_0_2px_4px_rgba(255,255,255,0.6)] text-white',
    pill: 'bg-emerald-100 text-emerald-900',
    cta: 'text-emerald-700',
  },
  {
    border: 'border-rose-300',
    shadow: 'shadow-[0_8px_0_#fb7185,0_16px_28px_rgba(244,63,94,0.16)] hover:shadow-[0_11px_0_#fb7185,0_20px_34px_rgba(244,63,94,0.22)] active:shadow-[0_3px_0_#fb7185]',
    medallion: 'bg-[linear-gradient(145deg,#fda4af,#e11d48)] shadow-[0_4px_0_#be123c,inset_0_2px_4px_rgba(255,255,255,0.6)] text-white',
    pill: 'bg-rose-100 text-rose-900',
    cta: 'text-rose-700',
  },
];

interface ClayLessonCardProps {
  lesson: Lesson;
  paletteIndex: number;
  bestScore?: number;
  isInProgress: boolean;
  evaluation: LessonScheduleEvaluation;
  onSelect: () => void;
}

const ClayLessonCard: React.FC<ClayLessonCardProps> = ({
  lesson,
  paletteIndex,
  bestScore,
  isInProgress,
  evaluation,
  onSelect,
}) => {
  const tilt = useCard3DTilt(4);
  const pal = CLAY_PALETTES[paletteIndex % CLAY_PALETTES.length];
  return (
    <button
      ref={tilt.ref}
      type="button"
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
      onClick={onSelect}
      className={`lumio-clay-card min-h-[168px] bg-white rounded-[28px] p-5 sm:p-6 border-2 ${pal.border} ${pal.shadow} text-left space-y-3 flex flex-col justify-between`}
    >
      <div className="space-y-2.5 w-full">
        <div className="flex items-start justify-between gap-3">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-extrabold text-lg font-mono shrink-0 ${pal.medallion}`}>
            {lesson.chapterNumber}
          </div>
          <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold ${pal.pill}`}>
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> {lesson.gradeLabel}
          </span>
        </div>
        <h3 className="text-xl font-extrabold text-slate-900 leading-snug">{lesson.title}</h3>
        <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">{lesson.description}</p>
        <ScheduleStatusPill lesson={lesson} evaluation={evaluation} />
      </div>
      <div className="pt-2 flex items-center justify-between text-sm font-extrabold w-full">
        {bestScore !== undefined ? (
          <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-2xl border border-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            เก่งมาก! {bestScore} ดาว
            <Star className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" aria-hidden="true" />
          </span>
        ) : isInProgress ? (
          <span className={`inline-flex items-center gap-1.5 ${pal.cta}`}>
            <Play className="w-5 h-5 shrink-0 fill-current" aria-hidden="true" />
            กำลังเล่นอยู่ • เล่นต่อเลย
          </span>
        ) : (
          <span className={`inline-flex items-center gap-1 ${pal.cta}`}>
            กดเพื่อเริ่มเล่น
            <ChevronRight className="w-5 h-5 shrink-0" aria-hidden="true" />
          </span>
        )}
      </div>
    </button>
  );
};

export const KindergartenStudentView: React.FC<StudentExperienceProps> = ({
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
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundPreference());
  const [seenToday] = useState<boolean>(() => hasSeenWorldEntryToday('kindergarten', student.id));
  const flyInFullMode = !reducedMotion && !isLowPowerDevice() && !seenToday;
  const [showFlyIn, setShowFlyIn] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return !params.get('lesson');
  });
  const [taskBucket, setTaskBucket] = useState<StudentTaskBucket>('todo');
  const [hasPickedBucket, setHasPickedBucket] = useState(false);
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

  // 1. Kindergarten Quiz Mode: Big tactile buttons (>=56px), 1 question at a time, tap-friendly numpad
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
      <div className="min-h-screen lumio-kindergarten-bg pb-12 overflow-x-hidden">
        <header className="sticky top-0 z-20 bg-[linear-gradient(90deg,#fbbf24_0%,#f59e0b_100%)] text-amber-950 px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 shadow-[0_5px_0_rgba(180,83,9,0.22),0_10px_20px_rgba(245,158,11,0.16)]">
          <div className="flex items-center gap-2 font-extrabold text-sm sm:text-base min-w-0 truncate">
            <Lock className="w-4 h-4 shrink-0" />
            <span className="truncate">กำลังเล่นตอบคำถาม</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <AttemptCountdownBadge
              attempt={inProgressAttempt}
              nowMs={nowMs}
              onExpire={() => void handleConfirmSubmitQuiz()}
            />
            <button
              type="button"
              onClick={() => setShowLeaveWarning(true)}
              className="lumio-clay-btn min-h-[44px] px-4 py-2 rounded-2xl bg-white border-2 border-amber-200 shadow-[0_4px_0_#d97706] font-extrabold text-sm text-amber-950 shrink-0"
            >
              หยุดพัก?
            </button>
          </div>
        </header>

        <main className="max-w-xl mx-auto p-4 sm:p-5 space-y-5 lumio-enter">
          {/* Giant Star Progress */}
          <Card className="rounded-[28px] border-2 border-amber-300 shadow-[0_6px_0_#fbbf24,0_14px_24px_rgba(245,158,11,0.12)] p-4 sm:p-5 space-y-3" padding="none">
            <div className="flex items-center justify-between gap-2">
              <div className="text-base sm:text-lg font-extrabold text-amber-950">
                ข้อที่ {currentIndex + 1} จาก {totalQ}
              </div>
              <Badge variant="warning" size="md">
                ตอบแล้ว {answeredCount}/{totalQ}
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
                    className={`lumio-clay-btn min-w-[46px] min-h-[46px] px-2 rounded-2xl font-extrabold text-base border-2 ${
                      idx === currentIndex
                        ? 'bg-[linear-gradient(180deg,#fde047,#f59e0b)] border-amber-500 text-amber-950 shadow-[0_4px_0_#b45309]'
                        : done
                          ? 'bg-emerald-100 border-emerald-400 text-emerald-800 shadow-[0_3px_0_#10b981]'
                          : 'bg-slate-50 border-slate-200 text-slate-500 shadow-[0_3px_0_#cbd5e1] hover:bg-amber-50'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </Card>

          {currentQ && (
            <div className="bg-white rounded-[30px] p-5 sm:p-6 border-2 border-amber-300 shadow-[0_8px_0_#fcd34d,0_18px_32px_rgba(245,158,11,0.14)] space-y-5">
              <div className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-relaxed text-center">
                <MathText text={currentQ.questionText} />
              </div>
              <ExerciseImageBlock imageUrl={currentQ.imageUrl} />

              {currentQ.type === 'matching' || currentQ.type === 'written' ? (
                <ExtraQuestionInput
                  exercise={currentQ}
                  value={rawAns}
                  accent="amber"
                  onChange={(value) =>
                    onUpdateQuizDraft(inProgressAttempt.id, {
                      answer: { questionId: currentQ.id, value },
                    })
                  }
                />
              ) : currentQ.type === 'multiple_choice' && currentQ.options ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {currentQ.options.map((opt) => {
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
                        className={`lumio-clay-btn min-h-[64px] px-5 py-4 rounded-3xl border-2 text-lg font-extrabold flex items-center justify-center text-center ${
                          selected
                            ? 'bg-[linear-gradient(180deg,#fde047,#f59e0b)] border-amber-500 text-amber-950 shadow-[0_6px_0_#b45309,inset_0_2px_4px_rgba(255,255,255,0.6)]'
                            : 'bg-amber-50/70 border-amber-200 text-slate-800 shadow-[0_5px_0_#fcd34d] hover:bg-amber-100/80'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3.5">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={rawAns}
                    onChange={(e) =>
                      onUpdateQuizDraft(inProgressAttempt.id, {
                        answer: { questionId: currentQ.id, value: e.target.value },
                      })
                    }
                    placeholder="กดตัวเลขด้านล่าง"
                    className="w-full min-h-[64px] py-4 px-5 rounded-3xl border-2 border-amber-300 bg-amber-50/40 shadow-[inset_0_3px_8px_rgba(245,158,11,0.12)] text-2xl font-extrabold text-center font-mono focus:outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-200/70 transition"
                  />
                  {/* Kid-friendly 3D clay tap keypad */}
                  <div className="grid grid-cols-4 gap-2.5">
                    {KINDERGARTEN_NUMPAD.map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() =>
                          onUpdateQuizDraft(inProgressAttempt.id, {
                            answer: { questionId: currentQ.id, value: rawAns + digit },
                          })
                        }
                        className="lumio-clay-btn min-h-[56px] rounded-2xl bg-[linear-gradient(180deg,#ffffff_0%,#fef3c7_100%)] border-2 border-amber-300 shadow-[0_5px_0_#f59e0b,inset_0_2px_0_rgba(255,255,255,0.9)] active:shadow-[0_1px_0_#f59e0b] text-xl font-extrabold font-mono text-amber-950"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateQuizDraft(inProgressAttempt.id, {
                          answer: { questionId: currentQ.id, value: rawAns.slice(0, -1) },
                        })
                      }
                      aria-label="ลบตัวเลข"
                      className="lumio-clay-btn min-h-[56px] rounded-2xl bg-[linear-gradient(180deg,#fff1f2_0%,#fecdd3_100%)] border-2 border-rose-300 shadow-[0_5px_0_#e11d48,inset_0_2px_0_rgba(255,255,255,0.85)] active:shadow-[0_1px_0_#e11d48] text-rose-700 font-extrabold flex items-center justify-center gap-1"
                    >
                      <Delete className="w-5 h-5" />
                      <span className="text-sm">ลบ</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() =>
                    onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex - 1 })
                  }
                  className="lumio-clay-btn flex-1 min-h-[56px] py-3.5 px-4 rounded-2xl border-2 border-slate-200 bg-white shadow-[0_5px_0_#cbd5e1] text-base font-extrabold text-slate-700 disabled:opacity-40 flex items-center justify-center gap-1.5"
                >
                  <ChevronLeft className="w-5 h-5" /> ย้อนกลับ
                </button>
                {currentIndex < totalQ - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex + 1 })
                    }
                    className="lumio-clay-btn flex-1 min-h-[56px] py-3.5 px-4 rounded-2xl bg-[linear-gradient(180deg,#fde047,#f59e0b)] border-2 border-amber-400 shadow-[0_5px_0_#b45309,inset_0_2px_0_rgba(255,255,255,0.65)] text-amber-950 text-base font-extrabold flex items-center justify-center gap-1.5"
                  >
                    ข้อต่อไป <ChevronRight className="w-5 h-5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowConfirmSubmit(true)}
                    className="lumio-clay-btn flex-1 min-h-[56px] py-3.5 px-4 rounded-2xl bg-[linear-gradient(180deg,#34d399,#059669)] border-2 border-emerald-400 shadow-[0_5px_0_#047857,inset_0_2px_0_rgba(255,255,255,0.45)] text-white text-base font-extrabold"
                  >
                    ส่งคำตอบเลย!
                  </button>
                )}
              </div>
            </div>
          )}

          {currentIndex < totalQ - 1 && (
            <button
              type="button"
              onClick={() => setShowConfirmSubmit(true)}
              className="lumio-clay-btn w-full min-h-[58px] py-4 rounded-3xl bg-[linear-gradient(180deg,#34d399,#059669)] border-2 border-emerald-400 shadow-[0_6px_0_#047857,0_14px_24px_rgba(5,150,105,0.22),inset_0_2px_0_rgba(255,255,255,0.45)] text-white text-base font-extrabold"
            >
              ส่งคำตอบ ({answeredCount}/{totalQ} ข้อ)
            </button>
          )}
        </main>

        <Modal
          open={showConfirmSubmit}
          onClose={() => setShowConfirmSubmit(false)}
          size="sm"
          closeLabel="ปิดหน้าต่าง"
          className="rounded-3xl border-2 border-amber-200"
        >
          <div className="py-2 space-y-4 text-center">
            <div className="w-16 h-16 rounded-3xl bg-amber-100 text-amber-500 flex items-center justify-center mx-auto">
              <Sparkles className="w-8 h-8" aria-hidden="true" />
            </div>
            <h3 className="text-xl font-extrabold text-slate-900">ส่งคำตอบเลยไหมจ๊ะ?</h3>
            <p className="text-base text-slate-600">
              ตอบไปแล้ว <span className="font-bold text-emerald-600">{answeredCount}</span> จาก {totalQ} ข้อ
            </p>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowConfirmSubmit(false)}
                className="flex-1 min-h-[48px] py-3 rounded-2xl border-2 border-slate-200 font-bold text-slate-700 hover:bg-slate-50"
              >
                ทำต่ออีกนิด
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmSubmitQuiz}
                className="flex-1 min-h-[48px] py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-extrabold"
              >
                {isSubmitting ? 'กำลังส่ง...' : 'ส่งเลย!'}
              </button>
            </div>
          </div>
        </Modal>

        <Modal
          open={showLeaveWarning}
          onClose={() => setShowLeaveWarning(false)}
          size="sm"
          closeLabel="ปิดหน้าต่าง"
          className="rounded-3xl border-2 border-amber-200"
        >
          <div className="py-2 space-y-4 text-center">
            <AlertTriangle className="w-11 h-11 text-amber-500 mx-auto" />
            <h3 className="text-lg font-extrabold text-slate-900">ทำคำถามให้เสร็จก่อนนะ!</h3>
            <p className="text-sm text-slate-600">
              กดปุ่ม "ส่งคำตอบ" ก่อนถึงจะกลับไปหน้าแรกได้จ้า
            </p>
            <button
              type="button"
              onClick={() => setShowLeaveWarning(false)}
              className="w-full min-h-[48px] py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-500 text-amber-950 font-extrabold"
            >
              เล่นต่อเลย
            </button>
          </div>
        </Modal>
      </div>
    );
  }

  // 2. Kindergarten Result Screen
  if (submittedAttempt && activeLesson) {
    const expPolicy = getVisibleExplanationForStudent(activeLesson);
    return (
      <div className="min-h-screen lumio-kindergarten-bg p-4 sm:p-5 flex flex-col items-center justify-center overflow-x-hidden">
        <div className="lumio-enter max-w-lg w-full bg-white rounded-[32px] p-6 sm:p-7 border-2 border-amber-300 shadow-[0_10px_0_#f59e0b,0_24px_40px_rgba(245,158,11,0.18)] text-center space-y-5">
          <div className="lumio-float w-24 h-24 rounded-[28px] bg-[linear-gradient(145deg,#fef08a,#f59e0b)] text-amber-950 shadow-[0_8px_0_#b45309,0_16px_28px_rgba(180,83,9,0.28),inset_0_3px_6px_rgba(255,255,255,0.7)] flex items-center justify-center mx-auto">
            <Sparkles className="w-12 h-12" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">เก่งมากเลย!</h2>
          <div className="p-5 rounded-3xl bg-[linear-gradient(180deg,#fffbeb,#fef3c7)] border-2 border-amber-300 shadow-[inset_0_2px_8px_rgba(245,158,11,0.12)]">
            <div className="text-sm font-bold text-amber-900">ได้คะแนน</div>
            <div className="text-4xl font-extrabold text-amber-600 mt-1 font-mono">
              {submittedAttempt.score} / {submittedAttempt.maxScore}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Badge variant="success" size="md">
                ถูก {submittedAttempt.correctCount} ข้อ
              </Badge>
              <Badge variant="warning" size="md">
                {submittedAttempt.percentage}%
              </Badge>
              {submittedAttempt.isLate && (
                <Badge variant="danger" size="md">ส่งช้า</Badge>
              )}
              {submittedAttempt.submittedReason === 'time_expired' && (
                <Badge variant="neutral" size="md">ส่งอัตโนมัติเมื่อหมดเวลา</Badge>
              )}
            </div>
          </div>

          {!expPolicy.showCorrectAnswer ? (
            <AlertBanner
              variant="info"
              title="ส่งคำตอบเรียบร้อยแล้วนะ"
              description="คุณครูเก็บคะแนนไว้ให้แล้วจ้า"
              className="text-left rounded-2xl"
            />
          ) : (
            submittedAttempt.gradedAnswers && (
              <div className="space-y-2.5 text-left">
                {activeLesson.exercises.map((ex, idx) => {
                  const ans = submittedAttempt.gradedAnswers?.find((a) => a.questionId === ex.id);
                  const ok = ans?.isCorrect ?? false;
                  return (
                    <div
                      key={ex.id}
                      className={`p-4 rounded-2xl border-2 text-sm ${
                        ok ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'
                      }`}
                    >
                      <div className="font-bold flex items-start gap-2">
                        {ok ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                        )}
                        <span>
                          ข้อ {idx + 1}: {ex.questionText}
                        </span>
                      </div>
                      <div className="text-xs mt-1.5 text-slate-700 pl-7">
                        คำตอบที่ถูก: <span className="font-bold">{ans?.correctAnswer ?? ex.correctAnswer}</span>
                      </div>
                      {expPolicy.showExplanationText && (
                        <div className="text-xs mt-1 text-slate-600 whitespace-pre-line leading-relaxed pl-7">
                          {ans?.explanation ?? ex.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          )}

          <button
            type="button"
            onClick={() => {
              setSubmittedAttempt(null);
              setSelectedLessonId(null);
            }}
            className="w-full min-h-[56px] py-4 rounded-2xl bg-amber-400 hover:bg-amber-500 text-amber-950 text-base font-extrabold transition"
          >
            กลับไปเลือกบทเรียน 🏠
          </button>
        </div>
      </div>
    );
  }

  // 3. Unauthorized Guard
  if (selectedLessonId && (!requestedLesson || !lessonAccess.allowed)) {
    return (
      <div className="min-h-screen bg-[#FFFBF2] flex items-center justify-center p-4 sm:p-5">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-7 border-2 border-rose-200 text-center space-y-4">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-xl font-extrabold text-slate-900">เข้าดูบทเรียนนี้ไม่ได้นะ</h2>
          <p className="text-sm text-slate-600">{lessonAccess.reason}</p>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              setSelectedLessonId(null);
              window.history.replaceState({}, '', window.location.pathname);
            }}
            className="min-h-[48px] bg-amber-400 hover:bg-amber-500 text-amber-950 font-extrabold rounded-2xl"
          >
            กลับหน้าหลัก
          </Button>
        </div>
      </div>
    );
  }

  // 4. Kindergarten Lesson Reader
  if (activeLesson) {
    const activeEval = evaluateLessonScheduleForStudent({
      lesson: activeLesson,
      attempts: db.quizAttempts,
      studentId: student.id,
      nowMs,
    });
    const canStart = (!activeEval.isNotOpenYet && !activeEval.isBlockedAfterDue) || activeLessonSubmitted;
    return (
      <div className="min-h-screen bg-[#FFFBF2] pb-16 overflow-x-hidden">
        <header className="sticky top-0 z-10 bg-amber-400 text-amber-950 px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 shadow-xs">
          <button
            type="button"
            onClick={() => {
              setSelectedLessonId(null);
              setAccessError('');
            }}
            className="min-h-[44px] flex items-center gap-1 font-extrabold text-base bg-white/90 hover:bg-white px-4 py-2 rounded-2xl transition"
          >
            <ChevronLeft className="w-5 h-5" /> กลับ
          </button>
          <span className="font-bold text-sm truncate">{activeLesson.gradeLabel}</span>
        </header>

        <main className="max-w-xl mx-auto p-4 sm:p-5 space-y-5">
          <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-amber-200 text-center space-y-2.5">
            <h1 className="text-2xl font-extrabold text-slate-900">{activeLesson.title}</h1>
            <p className="text-sm sm:text-base text-slate-600">{activeLesson.description}</p>
            <div className="flex justify-center">
              <ScheduleStatusPill lesson={activeLesson} evaluation={activeEval} />
            </div>
          </div>

          {activeLesson.blocks.map((block, idx) => (
            <div
              key={idx}
              className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-amber-200 text-base text-slate-800 whitespace-pre-line leading-relaxed"
            >
              {block.title && (
                <div className="font-extrabold text-amber-700 mb-2">{block.title}</div>
              )}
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
              className="lumio-clay-btn w-full min-h-[60px] py-4 px-5 rounded-3xl bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-300 disabled:text-slate-600 disabled:shadow-none text-white text-lg font-extrabold shadow-[0_6px_0_#047857] transition flex items-center justify-center gap-2"
            >
              {activeEval.isNotOpenYet
                ? 'ยังไม่ถึงเวลาเล่นนะจ๊ะ'
                : activeEval.isBlockedAfterDue
                  ? 'หมดเวลาเล่นแล้วนะ'
                  : activeLessonSubmitted && !activeLesson.allowRetake
                    ? `ดูดาวที่ได้แล้ว! (${activeLessonSubmitted.score} ดาว)`
                    : activeLessonSubmitted
                      ? `เล่นอีกครั้ง! (${activeLesson.exercises.length} ข้อ)`
                      : activeLessonInProgress
                        ? `เล่นต่อเลย! (${activeLesson.exercises.length} ข้อ)`
                        : `มาลองตอบคำถามกัน! (${activeLesson.exercises.length} ข้อ)`}
              <Sparkles className="w-6 h-6 shrink-0" aria-hidden="true" />
            </button>
          )}
        </main>
      </div>
    );
  }

  // 5. Kindergarten Home (3D Clay Toybox World)
  const evaluatedLessons = visibleLessons.map((lesson) => ({
    lesson,
    evaluation: evaluateLessonScheduleForStudent({
      lesson,
      attempts: db.quizAttempts,
      studentId: student.id,
      nowMs,
    }),
  }));
  const bucketCounts: Record<StudentTaskBucket, number> = {
    todo: evaluatedLessons.filter((item) => item.evaluation.bucket === 'todo').length,
    done: evaluatedLessons.filter((item) => item.evaluation.bucket === 'done').length,
    late: evaluatedLessons.filter((item) => item.evaluation.bucket === 'late').length,
  };
  const activeBucket: StudentTaskBucket = hasPickedBucket
    ? taskBucket
    : bucketCounts.todo > 0
      ? 'todo'
      : bucketCounts.late > 0
        ? 'late'
        : bucketCounts.done > 0
          ? 'done'
          : 'todo';
  const bucketItems = evaluatedLessons.filter((item) => item.evaluation.bucket === activeBucket);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen lumio-kindergarten-bg pb-14 overflow-x-hidden">
      <KindergartenFlyInOverlay
        visible={showFlyIn}
        fullMode={flyInFullMode}
        studentName={student.nickname ?? student.firstName}
        onFinish={() => {
          setShowFlyIn(false);
          if (flyInFullMode) markWorldEntrySeenToday('kindergarten', student.id);
        }}
      />
      <header className="bg-[linear-gradient(110deg,#fbbf24_0%,#f59e0b_60%,#fb923c_100%)] text-amber-950 px-4 sm:px-5 pt-5 pb-6 shadow-[0_6px_0_rgba(180,83,9,0.2),0_14px_28px_rgba(245,158,11,0.18)]">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-white/65 backdrop-blur-xs px-3 py-1 rounded-full text-amber-950 truncate max-w-full">
              {db.school.name} • ห้อง {classroom?.roomName}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight truncate">
              สวัสดีน้อง{student.nickname ?? student.firstName}!
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-amber-950/80">
              มาสนุกกับเกมคณิตศาสตร์กันเถอะ
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Kindergarten3DOrnaments />
          </div>
        </div>
        <div className="max-w-3xl mx-auto mt-4 flex items-center justify-between gap-2">
          <div className="min-h-[46px] px-4 py-2 rounded-2xl bg-white border-2 border-amber-200 shadow-[0_4px_0_#d97706] font-extrabold text-sm sm:text-base flex items-center gap-2 text-amber-950 font-mono">
            <Star className="w-5 h-5 text-amber-500 fill-amber-400 shrink-0" />
            <span>{student.totalScore} ดาว</span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="ออกจากระบบ"
            className="lumio-clay-btn min-h-[46px] px-4 py-2 rounded-2xl bg-white/95 border-2 border-amber-200 shadow-[0_4px_0_#d97706] text-amber-950 text-sm font-extrabold flex items-center gap-1.5"
            title="ออก"
          >
            <LogOut className="w-4 h-4" />
            <span>ออก</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5 lumio-enter">
        <KindergartenMascotHero
          studentName={student.nickname ?? student.firstName}
          soundEnabled={soundEnabled}
          reducedMotion={reducedMotion}
          onToggleSound={() => {
            setSoundEnabled((prev) => {
              const next = !prev;
              saveSoundPreference(next);
              return next;
            });
          }}
          onStartPlay={() => {
            const firstTodo = evaluatedLessons.find((item) => item.evaluation.bucket === 'todo' && !item.evaluation.isNotOpenYet && !item.evaluation.isBlockedAfterDue);
            if (firstTodo) {
              setSelectedLessonId(firstTodo.lesson.id);
            } else {
              document.getElementById('kindergarten-lessons-anchor')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
            }
          }}
        />

        <div id="kindergarten-lessons-anchor" className="flex items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
            เลือกบทเรียนสนุก ๆ ของหนู
          </h2>
          {visibleLessons.length > 0 && (
            <span className="px-3 py-1 rounded-full bg-white border-2 border-amber-200 text-xs font-extrabold text-amber-900 font-mono shadow-xs">
              {studentScores.length}/{visibleLessons.length} บท
            </span>
          )}
        </div>

        <StudentTaskBucketTabs
          variant="kindergarten"
          activeBucket={activeBucket}
          counts={bucketCounts}
          onChange={(b) => {
            setHasPickedBucket(true);
            setTaskBucket(b);
          }}
        />

        {bucketItems.length === 0 ? (
          <EmptyState
            icon={<Palette className="w-9 h-9 text-amber-500" aria-hidden="true" />}
            title={
              activeBucket === 'done'
                ? 'ยังไม่มีบทเรียนที่เล่นจบนะ'
                : activeBucket === 'late'
                  ? 'เก่งมาก! ไม่มีงานเลยเวลาเลย'
                  : 'ยังไม่มีบทเรียนที่รอเล่นอยู่'
            }
            description={
              visibleLessons.length === 0
                ? `รอคุณครูใจดีเปิดบทเรียนให้นะจ๊ะ (${profile.fullName})`
                : 'ลองสลับดูหมวดอื่นด้านบนนะจ๊ะ'
            }
            className="bg-white rounded-[28px] border-2 border-solid border-amber-300 shadow-[0_6px_0_#fcd34d] py-10"
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {bucketItems.map(({ lesson, evaluation }, idx) => {
              const prog = studentScores.find((p) => p.lessonId === lesson.id);
              return (
                <ClayLessonCard
                  key={lesson.id}
                  lesson={lesson}
                  paletteIndex={idx}
                  bestScore={prog?.bestScore}
                  isInProgress={evaluation.isInProgress}
                  evaluation={evaluation}
                  onSelect={() => setSelectedLessonId(lesson.id)}
                />
              );
            })}
          </div>
        )}
      </main>
    </div>
    </MotionConfig>
  );
};
