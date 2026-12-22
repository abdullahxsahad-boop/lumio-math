import React, { useEffect, useState } from 'react';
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
import { ActionResult } from '../../store/useAppStore';
import { AppDatabase, Lesson, QuizAttempt, StudentRecord, UserProfile } from '../../types';
import { AlertBanner, Badge, Button, Card, EmptyState, Modal } from '../ui';

export interface StudentExperienceProps {
  db: AppDatabase;
  student: StudentRecord;
  profile: UserProfile;
  modeLabel: string;
  visibleLessons: Lesson[];
  onStartOrResumeQuiz: (studentId: string, lessonId: string) => ActionResult<QuizAttempt> | Promise<ActionResult<QuizAttempt>>;
  onUpdateQuizDraft: (
    attemptId: string,
    updates: { questionIndex?: number; answer?: { questionId: string; value: string } }
  ) => void;
  onSubmitQuiz: (attemptId: string) => QuizAttempt | null | Promise<QuizAttempt | null>;
  onLogout: () => void;
}

const KINDERGARTEN_NUMPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.'];

export const KindergartenStudentView: React.FC<StudentExperienceProps> = ({
  db,
  student,
  profile,
  visibleLessons,
  onStartOrResumeQuiz,
  onUpdateQuizDraft,
  onSubmitQuiz,
  onLogout,
}) => {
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
      <div className="min-h-screen bg-[#FFFBF2] pb-12 overflow-x-hidden">
        <header className="sticky top-0 z-20 bg-amber-400 text-amber-950 px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2 font-bold text-sm sm:text-base min-w-0 truncate">
            <Lock className="w-4 h-4 shrink-0" />
            <span className="truncate">กำลังเล่นตอบคำถาม</span>
          </div>
          <button
            type="button"
            onClick={() => setShowLeaveWarning(true)}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/90 hover:bg-white font-bold text-sm text-amber-950 shrink-0 transition"
          >
            หยุดพัก?
          </button>
        </header>

        <main className="max-w-xl mx-auto p-4 sm:p-5 space-y-5">
          {/* Giant Star Progress */}
          <Card className="rounded-3xl border-2 border-amber-200 p-4 sm:p-5 space-y-3" padding="none">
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
                    className={`min-w-[44px] min-h-[44px] px-2 rounded-2xl font-extrabold text-base border-2 transition ${
                      idx === currentIndex
                        ? 'bg-amber-400 border-amber-600 text-amber-950 scale-105 shadow-xs'
                        : done
                          ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-amber-50'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </Card>

          {currentQ && (
            <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-amber-200 shadow-sm space-y-5">
              <p className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-relaxed text-center">
                {currentQ.questionText}
              </p>

              {currentQ.type === 'multiple_choice' && currentQ.options ? (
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
                        className={`min-h-[60px] px-5 py-4 rounded-3xl border-2 text-lg font-extrabold transition flex items-center justify-center text-center ${
                          selected
                            ? 'bg-amber-400 border-amber-600 text-amber-950 shadow-sm scale-[1.01]'
                            : 'bg-amber-50/60 border-amber-200 text-slate-800 hover:bg-amber-100/70'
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
                    className="w-full min-h-[60px] py-4 px-5 rounded-3xl border-2 border-amber-300 bg-amber-50/30 text-2xl font-extrabold text-center font-mono focus:outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-200/70 transition"
                  />
                  {/* Kid-friendly giant tap keypad for minimal typing */}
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
                        className="min-h-[52px] rounded-2xl bg-amber-50 hover:bg-amber-100 active:bg-amber-200 border-2 border-amber-200 text-xl font-extrabold font-mono text-amber-950 transition"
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
                      className="min-h-[52px] rounded-2xl bg-rose-50 hover:bg-rose-100 border-2 border-rose-200 text-rose-700 font-bold flex items-center justify-center gap-1 transition"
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
                  className="flex-1 min-h-[56px] py-3.5 px-4 rounded-2xl border-2 border-slate-200 bg-white text-base font-bold text-slate-700 disabled:opacity-40 flex items-center justify-center gap-1.5 hover:bg-slate-50 transition"
                >
                  <ChevronLeft className="w-5 h-5" /> ย้อนกลับ
                </button>
                {currentIndex < totalQ - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex + 1 })
                    }
                    className="flex-1 min-h-[56px] py-3.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-500 text-amber-950 text-base font-extrabold flex items-center justify-center gap-1.5 transition"
                  >
                    ข้อต่อไป <ChevronRight className="w-5 h-5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowConfirmSubmit(true)}
                    className="flex-1 min-h-[56px] py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-base font-extrabold transition"
                  >
                    ส่งคำตอบเลย! ✨
                  </button>
                )}
              </div>
            </div>
          )}

          {currentIndex < totalQ - 1 && (
            <button
              type="button"
              onClick={() => setShowConfirmSubmit(true)}
              className="w-full min-h-[56px] py-4 rounded-3xl bg-emerald-500 hover:bg-emerald-600 text-white text-base font-extrabold shadow-sm transition"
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
          <div className="p-6 space-y-4 text-center">
            <div className="text-4xl">🌟</div>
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
          <div className="p-6 space-y-4 text-center">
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
      <div className="min-h-screen bg-[#FFFBF2] p-4 sm:p-5 flex flex-col items-center justify-center overflow-x-hidden">
        <div className="max-w-lg w-full bg-white rounded-3xl p-6 sm:p-7 border-2 border-amber-200 shadow-sm text-center space-y-5">
          <div className="w-20 h-20 rounded-3xl bg-amber-100 text-amber-500 flex items-center justify-center mx-auto">
            <Sparkles className="w-11 h-11" />
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900">เก่งมากเลย! 🎉</h2>
          <div className="p-5 rounded-3xl bg-amber-50 border-2 border-amber-200">
            <div className="text-sm font-bold text-amber-900">ได้คะแนน</div>
            <div className="text-4xl font-extrabold text-amber-600 mt-1 font-mono">
              {submittedAttempt.score} / {submittedAttempt.maxScore}
            </div>
            <div className="mt-2 flex items-center justify-center gap-2">
              <Badge variant="success" size="md">
                ถูก {submittedAttempt.correctCount} ข้อ
              </Badge>
              <Badge variant="warning" size="md">
                {submittedAttempt.percentage}%
              </Badge>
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
          <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-amber-200 text-center">
            <h1 className="text-2xl font-extrabold text-slate-900">{activeLesson.title}</h1>
            <p className="text-sm sm:text-base text-slate-600 mt-1.5">{activeLesson.description}</p>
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
              onClick={async () => {
                try {
                  const res = await onStartOrResumeQuiz(student.id, activeLesson.id);
                  if (!res.ok) setAccessError(res.error ?? 'เข้าทำไม่ได้');
                  else if (res.data?.status === 'submitted') setSubmittedAttempt(res.data);
                } catch (error) { setAccessError(error instanceof Error ? error.message : 'เริ่มแบบทดสอบไม่สำเร็จ'); }
              }}
              className="w-full min-h-[60px] py-4 px-5 rounded-3xl bg-emerald-500 hover:bg-emerald-600 text-white text-lg font-extrabold shadow-sm transition flex items-center justify-center gap-2"
            >
              {activeLessonSubmitted && !activeLesson.allowRetake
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

  // 5. Kindergarten Home (Simple, Giant Cards, Zero Dense Tables)
  return (
    <div className="min-h-screen bg-[#FFFBF2] pb-12 overflow-x-hidden">
      <header className="bg-amber-400 text-amber-950 px-4 sm:px-5 py-4 sm:py-5">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold opacity-85 truncate">
              {db.school.name} • ห้อง {classroom?.roomName}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5 truncate">
              สวัสดีน้อง{student.nickname ?? student.firstName}! 🌟
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white/95 font-extrabold text-sm flex items-center gap-1.5 shadow-xs">
              <Star className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" />
              <span>{student.totalScore} ดาว</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label="ออกจากระบบ"
              className="min-w-[44px] min-h-[44px] p-2.5 rounded-2xl bg-white/85 hover:bg-white text-amber-950 flex items-center justify-center transition"
              title="ออก"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 sm:p-5 space-y-5">
        <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
          เลือกบทเรียนสนุกๆ ของหนู 👇
        </h2>

        {visibleLessons.length === 0 ? (
          <EmptyState
            icon={<Palette className="w-9 h-9 text-amber-500" aria-hidden="true" />}
            title="ยังไม่มีบทเรียนสำหรับห้องเรียนของคุณ"
            description={`รอคุณครูใจดีเปิดบทเรียนให้นะจ๊ะ (${profile.fullName})`}
            className="bg-white rounded-3xl border-2 border-solid border-amber-200 py-10"
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {visibleLessons.map((lesson) => {
              const prog = studentScores.find((p) => p.lessonId === lesson.id);
              const inProg = db.quizAttempts.find(
                (a) => a.studentId === student.id && a.lessonId === lesson.id && a.status === 'in_progress'
              );
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => setSelectedLessonId(lesson.id)}
                  className="min-h-[140px] bg-white rounded-3xl p-5 sm:p-6 border-2 border-amber-200 hover:border-amber-400 hover:shadow-md text-left space-y-3 shadow-xs transition flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-extrabold">
                      <Sparkles className="w-3.5 h-3.5" /> {lesson.gradeLabel}
                    </div>
                    <h3 className="text-xl font-extrabold text-slate-900">{lesson.title}</h3>
                    <p className="text-sm text-slate-600 line-clamp-2">{lesson.description}</p>
                  </div>
                  <div className="pt-2 flex items-center justify-between text-sm font-extrabold">
                    {prog ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-600">
                        <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                        เล่นจบแล้ว • ได้ {prog.bestScore} ดาว
                        <Star className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" aria-hidden="true" />
                      </span>
                    ) : inProg ? (
                      <span className="inline-flex items-center gap-1.5 text-amber-700">
                        <Play className="w-5 h-5 shrink-0" aria-hidden="true" />
                        กำลังเล่นอยู่ • เล่นต่อเลย
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        กดเพื่อเริ่มเล่น
                        <ChevronRight className="w-5 h-5 shrink-0" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
