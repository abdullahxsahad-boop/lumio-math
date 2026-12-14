import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  LogOut,
  ShieldAlert,
  Sparkles,
  Star,
  XCircle,
} from 'lucide-react';
import { canStudentAccessLesson } from '../../services/accessControl';
import { getVisibleExplanationForStudent } from '../../services/experienceResolver';
import { ActionResult } from '../../store/useAppStore';
import { AppDatabase, Lesson, QuizAttempt, StudentRecord, UserProfile } from '../../types';

export interface StudentExperienceProps {
  db: AppDatabase;
  student: StudentRecord;
  profile: UserProfile;
  modeLabel: string;
  visibleLessons: Lesson[];
  onStartOrResumeQuiz: (studentId: string, lessonId: string) => ActionResult<QuizAttempt>;
  onUpdateQuizDraft: (
    attemptId: string,
    updates: { questionIndex?: number; answer?: { questionId: string; value: string } }
  ) => void;
  onSubmitQuiz: (attemptId: string) => QuizAttempt | null;
  onLogout: () => void;
}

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

  const studentScores = db.scores.filter(
    (s) => s.studentId === student.id && s.academicYearId === student.academicYearId
  );

  const handleConfirmSubmitQuiz = () => {
    if (!inProgressAttempt || isSubmitting) return;
    setIsSubmitting(true);
    const res = onSubmitQuiz(inProgressAttempt.id);
    setShowConfirmSubmit(false);
    setIsSubmitting(false);
    if (res) setSubmittedAttempt(res);
  };

  // 1. Kindergarten Quiz Mode: Big tactile buttons, 1 question at a time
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
      <div className="min-h-screen bg-[#FFFBF2] pb-12">
        <header className="bg-amber-400 text-amber-950 px-5 py-4 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Lock className="w-4 h-4" /> กำลังเล่นตอบคำถาม
          </div>
          <button
            type="button"
            onClick={() => setShowLeaveWarning(true)}
            className="px-4 py-2 rounded-2xl bg-white/80 font-bold text-xs text-amber-950"
          >
            หยุดพัก?
          </button>
        </header>

        <main className="max-w-xl mx-auto p-5 space-y-5">
          {/* Giant Star Progress */}
          <div className="bg-white rounded-3xl p-5 border-2 border-amber-200 flex items-center justify-between">
            <div className="text-base font-bold text-amber-950">
              ข้อที่ {currentIndex + 1} จาก {totalQ}
            </div>
            <div className="flex gap-1.5">
              {questions.map((q, idx) => {
                const done = (inProgressAttempt.draftAnswers[q.id] ?? '').trim().length > 0;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() =>
                      onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: idx })
                    }
                    className={`w-10 h-10 rounded-2xl font-bold text-sm border-2 transition ${
                      idx === currentIndex
                        ? 'bg-amber-400 border-amber-500 text-amber-950 scale-105'
                        : done
                          ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {currentQ && (
            <div className="bg-white rounded-3xl p-6 border-2 border-amber-200 shadow-sm space-y-5">
              <p className="text-xl sm:text-2xl font-bold text-slate-900 leading-relaxed text-center">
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
                        className={`min-h-16 px-5 py-4 rounded-3xl border-2 text-lg font-bold transition ${
                          selected
                            ? 'bg-amber-400 border-amber-600 text-amber-950 shadow-sm scale-[1.01]'
                            : 'bg-amber-50/50 border-amber-200 text-slate-800 hover:bg-amber-100/70'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  inputMode="decimal"
                  value={rawAns}
                  onChange={(e) =>
                    onUpdateQuizDraft(inProgressAttempt.id, {
                      answer: { questionId: currentQ.id, value: e.target.value },
                    })
                  }
                  placeholder="พิมพ์ตัวเลขตรงนี้"
                  className="w-full py-4 px-5 rounded-3xl border-2 border-amber-300 text-2xl font-bold text-center font-mono focus:outline-none focus:border-amber-500"
                />
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() =>
                    onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex - 1 })
                  }
                  className="flex-1 py-4 rounded-2xl border-2 border-slate-200 text-base font-bold text-slate-700 disabled:opacity-40 flex items-center justify-center gap-1"
                >
                  <ChevronLeft className="w-5 h-5" /> ย้อนกลับ
                </button>
                {currentIndex < totalQ - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex + 1 })
                    }
                    className="flex-1 py-4 rounded-2xl bg-amber-400 hover:bg-amber-500 text-amber-950 text-base font-bold flex items-center justify-center gap-1"
                  >
                    ข้อต่อไป <ChevronRight className="w-5 h-5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowConfirmSubmit(true)}
                    className="flex-1 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-base font-bold"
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
              className="w-full py-4 rounded-3xl bg-emerald-500 hover:bg-emerald-600 text-white text-base font-bold shadow-sm"
            >
              ส่งคำตอบ ({answeredCount}/{totalQ} ข้อ)
            </button>
          )}
        </main>

        {showConfirmSubmit && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 text-center border-2 border-amber-200">
              <h3 className="text-xl font-bold text-slate-900">ส่งคำตอบเลยไหมจ๊ะ? 🌟</h3>
              <p className="text-sm text-slate-600">
                ตอบไปแล้ว {answeredCount} จาก {totalQ} ข้อ
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowConfirmSubmit(false)}
                  className="flex-1 py-3.5 rounded-2xl border-2 border-slate-200 font-bold text-slate-700"
                >
                  ทำต่ออีกนิด
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmSubmitQuiz}
                  className="flex-1 py-3.5 rounded-2xl bg-emerald-500 text-white font-bold"
                >
                  ส่งเลย!
                </button>
              </div>
            </div>
          </div>
        )}

        {showLeaveWarning && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 text-center border-2 border-amber-200">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
              <h3 className="text-lg font-bold text-slate-900">ทำคำถามให้เสร็จก่อนนะ!</h3>
              <p className="text-sm text-slate-600">
                กดปุ่ม "ส่งคำตอบ" ก่อนถึงจะกลับไปหน้าแรกได้จ้า
              </p>
              <button
                type="button"
                onClick={() => setShowLeaveWarning(false)}
                className="w-full py-3.5 rounded-2xl bg-amber-400 text-amber-950 font-bold"
              >
                เล่นต่อเลย
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 2. Kindergarten Result Screen
  if (submittedAttempt && activeLesson) {
    const expPolicy = getVisibleExplanationForStudent(activeLesson);
    return (
      <div className="min-h-screen bg-[#FFFBF2] p-5 flex flex-col items-center justify-center">
        <div className="max-w-lg w-full bg-white rounded-3xl p-7 border-2 border-amber-200 shadow-sm text-center space-y-5">
          <div className="w-20 h-20 rounded-3xl bg-amber-100 text-amber-500 flex items-center justify-center mx-auto">
            <Sparkles className="w-11 h-11" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900">เก่งมากเลย! 🎉</h2>
          <div className="p-5 rounded-3xl bg-amber-50 border-2 border-amber-200">
            <div className="text-sm font-bold text-amber-900">ได้คะแนน</div>
            <div className="text-4xl font-extrabold text-amber-600 mt-1">
              {submittedAttempt.score} / {submittedAttempt.maxScore}
            </div>
          </div>

          {expPolicy.showCorrectAnswer && submittedAttempt.gradedAnswers && (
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
                    <div className="font-bold flex items-center gap-2">
                      {ok ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-500" />
                      )}
                      ข้อ {idx + 1}: {ex.questionText}
                    </div>
                    <div className="text-xs mt-1 text-slate-700">
                      คำตอบที่ถูก: <span className="font-bold">{ex.correctAnswer}</span>
                    </div>
                    {expPolicy.showExplanationText && (
                      <div className="text-xs mt-1 text-slate-600 whitespace-pre-line leading-relaxed">
                        {ex.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setSubmittedAttempt(null);
              setSelectedLessonId(null);
            }}
            className="w-full py-4 rounded-2xl bg-amber-400 hover:bg-amber-500 text-amber-950 text-base font-bold"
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
      <div className="min-h-screen bg-[#FFFBF2] flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-white rounded-3xl p-7 border-2 border-rose-200 text-center space-y-4">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">เข้าดูบทเรียนนี้ไม่ได้นะ</h2>
          <p className="text-sm text-slate-600">{lessonAccess.reason}</p>
          <button
            type="button"
            onClick={() => {
              setSelectedLessonId(null);
              window.history.replaceState({}, '', window.location.pathname);
            }}
            className="w-full py-3.5 rounded-2xl bg-amber-400 text-amber-950 font-bold"
          >
            กลับหน้าหลัก
          </button>
        </div>
      </div>
    );
  }

  // 4. Kindergarten Lesson Reader
  if (activeLesson) {
    return (
      <div className="min-h-screen bg-[#FFFBF2] pb-16">
        <header className="bg-amber-400 text-amber-950 px-5 py-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSelectedLessonId(null)}
            className="flex items-center gap-1 font-bold text-base bg-white/80 px-4 py-2 rounded-2xl"
          >
            <ChevronLeft className="w-5 h-5" /> กลับ
          </button>
          <span className="font-bold text-sm">{activeLesson.gradeLabel}</span>
        </header>

        <main className="max-w-xl mx-auto p-5 space-y-5">
          <div className="bg-white rounded-3xl p-6 border-2 border-amber-200 text-center">
            <h1 className="text-2xl font-bold text-slate-900">{activeLesson.title}</h1>
            <p className="text-sm text-slate-600 mt-1">{activeLesson.description}</p>
          </div>

          {activeLesson.blocks.map((block, idx) => (
            <div
              key={idx}
              className="bg-white rounded-3xl p-6 border-2 border-amber-200 text-base text-slate-800 whitespace-pre-line leading-relaxed"
            >
              {block.title && <div className="font-bold text-amber-700 mb-2">{block.title}</div>}
              {block.content}
            </div>
          ))}

          {accessError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">
              {accessError}
            </div>
          )}

          {activeLesson.exercises.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = onStartOrResumeQuiz(student.id, activeLesson.id);
                if (!res.ok) setAccessError(res.error ?? 'เข้าทำไม่ได้');
              }}
              className="w-full py-5 rounded-3xl bg-emerald-500 hover:bg-emerald-600 text-white text-lg font-bold shadow-sm"
            >
              มาลองตอบคำถามกัน! ({activeLesson.exercises.length} ข้อ) 🌟
            </button>
          )}
        </main>
      </div>
    );
  }

  // 5. Kindergarten Home (Simple, Giant Cards, Zero Dense Tables)
  return (
    <div className="min-h-screen bg-[#FFFBF2] pb-12">
      <header className="bg-amber-400 text-amber-950 px-5 py-5">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold opacity-80">
              {db.school.name} • ห้อง {classroom?.roomName}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
              สวัสดีน้อง{student.nickname ?? student.firstName}! 🌟
            </h1>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="px-4 py-2 rounded-2xl bg-white/90 font-bold text-sm flex items-center gap-1.5">
              <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
              {student.totalScore} ดาว
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="p-3 rounded-2xl bg-white/80 hover:bg-white text-amber-950"
              title="ออก"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-5 space-y-5">
        <h2 className="text-lg font-bold text-slate-900">เลือกบทเรียนสนุกๆ ของหนู 👇</h2>

        {visibleLessons.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center border-2 border-amber-200 space-y-2">
            <div className="text-3xl">🎨</div>
            <div className="text-base font-bold text-slate-800">
              ยังไม่มีบทเรียนสำหรับห้องเรียนของคุณ
            </div>
            <p className="text-xs text-slate-500">รอคุณครูใจดีเปิดบทเรียนให้นะจ๊ะ ({profile.fullName})</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {visibleLessons.map((lesson) => {
              const prog = studentScores.find((p) => p.lessonId === lesson.id);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => setSelectedLessonId(lesson.id)}
                  className="bg-white rounded-3xl p-6 border-2 border-amber-200 hover:border-amber-400 text-left space-y-3 shadow-xs transition"
                >
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                    <Sparkles className="w-3.5 h-3.5" /> {lesson.gradeLabel}
                  </div>
                  <h3 className="text-xl font-extrabold text-slate-900">{lesson.title}</h3>
                  <p className="text-sm text-slate-600">{lesson.description}</p>
                  <div className="pt-2 flex items-center justify-between text-sm font-bold">
                    <span className="text-emerald-600">
                      {prog ? `ได้ ${prog.bestScore} ดาวแล้ว! ⭐` : 'กดเพื่อเริ่มเล่น →'}
                    </span>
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
