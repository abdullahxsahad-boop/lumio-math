import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Delete,
  Lock,
  LogOut,
  Send,
  ShieldAlert,
  Star,
  Trophy,
  XCircle,
} from 'lucide-react';
import { canStudentAccessLesson } from '../../services/accessControl';
import { getVisibleExplanationForStudent } from '../../services/experienceResolver';
import { StudentExperienceProps } from './KindergartenStudentView';

type PrimaryTab = 'lessons' | 'achievements' | 'leaderboard';

export const PrimaryStudentView: React.FC<StudentExperienceProps> = ({
  db,
  student,
  profile,
  visibleLessons,
  onStartOrResumeQuiz,
  onUpdateQuizDraft,
  onSubmitQuiz,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<PrimaryTab>('lessons');
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('lesson');
  });
  const [submittedAttempt, setSubmittedAttempt] = useState<ReturnType<typeof onSubmitQuiz>>(null);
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

  const handleConfirmSubmitQuiz = () => {
    if (!inProgressAttempt || isSubmitting) return;
    setIsSubmitting(true);
    const res = onSubmitQuiz(inProgressAttempt.id);
    setShowConfirmSubmit(false);
    setIsSubmitting(false);
    if (res) setSubmittedAttempt(res);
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
      <div className="min-h-screen bg-sky-50/70 pb-16">
        <header className="bg-sky-600 text-white px-4 py-3.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/15 px-3 py-1 rounded-xl">
            <Lock className="w-3.5 h-3.5" /> โหมดทำแบบฝึกหัด (ล็อกบทเรียน)
          </span>
          <button
            type="button"
            onClick={() => setShowLeaveWarning(true)}
            className="text-xs font-bold bg-white/15 px-3 py-1.5 rounded-xl"
          >
            ออก?
          </button>
        </header>

        <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-4">
          <div className="bg-white rounded-3xl p-5 border-2 border-sky-200 space-y-3">
            <div className="flex items-center justify-between">
              <h1 className="font-bold text-slate-900">{activeLesson.title}</h1>
              <span className="text-xs font-bold text-sky-700 bg-sky-100 px-3 py-1 rounded-full">
                ข้อ {currentIndex + 1} / {totalQ}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {questions.map((q, idx) => {
                const done = (inProgressAttempt.draftAnswers[q.id] ?? '').trim().length > 0;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() =>
                      onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: idx })
                    }
                    className={`w-10 h-10 rounded-xl text-xs font-bold border-2 ${
                      idx === currentIndex
                        ? 'bg-sky-600 text-white border-sky-600'
                        : done
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {currentQ && (
            <div className="bg-white rounded-3xl p-6 border-2 border-sky-200 space-y-4">
              <div className="flex justify-between text-xs font-bold text-sky-700">
                <span>{currentQ.type === 'numeric' ? 'กรอกตัวเลข' : 'เลือกคำตอบ'}</span>
                <span>{currentQ.points} คะแนน</span>
              </div>
              <p className="text-lg font-bold text-slate-900">{currentQ.questionText}</p>

              {currentQ.type === 'multiple_choice' && currentQ.options ? (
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
                      className={`w-full text-left px-4 py-3.5 rounded-2xl border-2 text-sm font-semibold flex items-center gap-3 ${
                        rawAns === opt
                          ? 'bg-sky-50 border-sky-600 text-sky-950'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <span className="w-7 h-7 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center font-bold text-xs">
                        {idx + 1}
                      </span>
                      {opt}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Calculator className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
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
                      className="w-full pl-10 pr-4 py-3 rounded-2xl border-2 border-sky-200 text-base font-mono focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div className="flex gap-2">
                    {['-', '.'].map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() =>
                          onUpdateQuizDraft(inProgressAttempt.id, {
                            answer: { questionId: currentQ.id, value: rawAns + sym },
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-mono font-bold"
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
                      className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold flex items-center gap-1"
                    >
                      <Delete className="w-3.5 h-3.5" /> ลบ
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() =>
                    onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex - 1 })
                  }
                  className="px-4 py-2.5 rounded-2xl border border-slate-200 text-sm font-bold disabled:opacity-40 flex items-center gap-1"
                >
                  <ChevronLeft className="w-4 h-4" /> ข้อก่อนหน้า
                </button>
                <button
                  type="button"
                  disabled={currentIndex >= totalQ - 1}
                  onClick={() =>
                    onUpdateQuizDraft(inProgressAttempt.id, { questionIndex: currentIndex + 1 })
                  }
                  className="px-4 py-2.5 rounded-2xl border border-slate-200 text-sm font-bold disabled:opacity-40 flex items-center gap-1"
                >
                  ข้อถัดไป <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowConfirmSubmit(true)}
            className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" /> ส่งแบบฝึกหัด ({answeredCount}/{totalQ} ข้อ)
          </button>
        </main>

        {showConfirmSubmit && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4">
              <h3 className="text-lg font-bold text-slate-900">ยืนยันส่งแบบฝึกหัด?</h3>
              <p className="text-sm text-slate-600">
                ตอบแล้ว {answeredCount} จาก {totalQ} ข้อ หลังส่งแล้วจะแก้ไขไม่ได้นะ
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmSubmit(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
                >
                  ทำต่อ
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmSubmitQuiz}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
                >
                  ยืนยันส่ง
                </button>
              </div>
            </div>
          </div>
        )}

        {showLeaveWarning && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 text-center">
              <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="text-sm text-slate-700 font-semibold">
                กรุณากดส่งแบบฝึกหัดก่อนออกจากหน้านี้นะ
              </p>
              <button
                type="button"
                onClick={() => setShowLeaveWarning(false)}
                className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-bold"
              >
                ทำต่อ
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 2. Primary Result Summary
  if (submittedAttempt && activeLesson) {
    const expPolicy = getVisibleExplanationForStudent(activeLesson);
    return (
      <div className="min-h-screen bg-sky-50/70 p-4 sm:p-6">
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="bg-white rounded-3xl p-6 border-2 border-sky-200 text-center space-y-4">
            <Award className="w-12 h-12 text-amber-500 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900">เยี่ยมมาก! ทำเสร็จแล้ว</h2>
            <div className="text-3xl font-extrabold text-sky-700 font-mono">
              {submittedAttempt.score} / {submittedAttempt.maxScore} ({submittedAttempt.percentage}%)
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setSubmittedAttempt(null)}
                className="flex-1 py-3 rounded-2xl border-2 border-slate-200 font-bold text-sm"
              >
                กลับไปอ่านบทเรียน
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubmittedAttempt(null);
                  setSelectedLessonId(null);
                }}
                className="flex-1 py-3 rounded-2xl bg-sky-600 text-white font-bold text-sm"
              >
                หน้ารายการบทเรียน
              </button>
            </div>
          </div>

          {expPolicy.showCorrectAnswer && submittedAttempt.gradedAnswers && (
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
                    <div className="font-bold flex items-center gap-1.5">
                      {ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600" />
                      )}
                      ข้อ {idx + 1}: {ex.questionText}
                    </div>
                    <div className="text-xs mt-1">
                      คำตอบของคุณ: <b>{ans?.rawAnswer || '-'}</b> • เฉลย: <b>{ex.correctAnswer}</b>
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
          <button
            type="button"
            onClick={() => {
              setSelectedLessonId(null);
              window.history.replaceState({}, '', window.location.pathname);
            }}
            className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-bold"
          >
            กลับหน้าหลัก
          </button>
        </div>
      </div>
    );
  }

  // 4. Primary Lesson Reader
  if (activeLesson) {
    return (
      <div className="min-h-screen bg-sky-50/70 pb-16">
        <header className="bg-sky-600 text-white px-4 py-3.5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSelectedLessonId(null)}
            className="flex items-center gap-1 text-sm font-bold"
          >
            <ChevronLeft className="w-5 h-5" /> กลับหน้าบทเรียน
          </button>
          <span className="text-xs font-bold bg-white/20 px-2.5 py-1 rounded-full">
            {activeLesson.gradeLabel} • บทที่ {activeLesson.chapterNumber}
          </span>
        </header>

        <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-4">
          <div className="bg-white rounded-3xl p-5 border-2 border-sky-200">
            <h1 className="text-xl font-bold text-slate-900">{activeLesson.title}</h1>
            <p className="text-sm text-slate-600 mt-1">{activeLesson.description}</p>
          </div>
          {activeLesson.blocks.map((block, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl p-5 border border-sky-200 text-sm text-slate-800 whitespace-pre-line leading-relaxed"
            >
              {block.title && <div className="font-bold text-sky-700 mb-1">{block.title}</div>}
              {block.content}
            </div>
          ))}
          {accessError && (
            <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold">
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
              className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm"
            >
              เริ่มทำแบบฝึกหัด ({activeLesson.exercises.length} ข้อ)
            </button>
          )}
        </main>
      </div>
    );
  }

  // 5. Primary Home with Top Pill Nav & Achievement Progress
  const completionPct =
    visibleLessons.length > 0
      ? Math.round((studentScores.length / visibleLessons.length) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-sky-50/60 pb-12">
      <header className="bg-sky-600 text-white px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-sky-100">
              {db.school.name} • ห้อง {classroom?.roomName} • ปี {academicYear?.yearLabel}
            </div>
            <h1 className="text-lg font-bold">{profile.fullName}</h1>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="px-3 py-1.5 rounded-full bg-white/20 text-xs font-bold flex items-center gap-1">
              <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" /> {student.totalScore} แต้ม
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Friendly Pill Navigation */}
        <div className="flex gap-2 bg-white p-1.5 rounded-2xl border border-sky-200 w-fit">
          {[
            { id: 'lessons' as const, label: 'บทเรียนของฉัน', icon: <BookOpen className="w-4 h-4" /> },
            { id: 'achievements' as const, label: 'ความสำเร็จ & คะแนน', icon: <Award className="w-4 h-4" /> },
            { id: 'leaderboard' as const, label: 'เพื่อนร่วมห้อง', icon: <Trophy className="w-4 h-4" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                activeTab === t.id ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-sky-50'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'lessons' && (
          <div className="space-y-4">
            <div className="bg-white rounded-3xl p-5 border-2 border-sky-200 space-y-2.5">
              <div className="flex justify-between text-xs font-bold text-sky-800">
                <span>ความก้าวหน้าการเรียนของหนู</span>
                <span>
                  {studentScores.length}/{visibleLessons.length} บท ({completionPct}%)
                </span>
              </div>
              <div className="w-full h-3 bg-sky-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>

            {visibleLessons.length === 0 ? (
              <div className="bg-white rounded-3xl p-10 text-center border-2 border-sky-200 text-sm text-slate-600">
                ยังไม่มีบทเรียนสำหรับห้องเรียนของคุณ
              </div>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2">
                {visibleLessons.map((les) => {
                  const prog = studentScores.find((p) => p.lessonId === les.id);
                  return (
                    <div
                      key={les.id}
                      onClick={() => setSelectedLessonId(les.id)}
                      className="bg-white rounded-3xl p-5 border-2 border-sky-200 hover:border-sky-500 cursor-pointer transition space-y-2"
                    >
                      <div className="text-xs font-bold text-sky-700">
                        บทที่ {les.chapterNumber} • {les.subject}
                      </div>
                      <h3 className="font-bold text-slate-900">{les.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-2">{les.description}</p>
                      <div className="pt-2 text-xs font-bold text-emerald-600">
                        {prog ? `คะแนนสูงสุด ${prog.bestScore}/${prog.maxScore} ⭐` : 'เริ่มเรียนเลย →'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'achievements' && (
          <div className="bg-white rounded-3xl p-5 border-2 border-sky-200 space-y-3">
            <h2 className="font-bold text-slate-900">คะแนนรายบทเรียนของฉัน</h2>
            {studentScores.length === 0 ? (
              <p className="text-xs text-slate-500">ยังไม่มีคะแนน ลองทำแบบฝึกหัดบทแรกดูนะ!</p>
            ) : (
              studentScores.map((s) => {
                const les = db.lessons.find((l) => l.id === s.lessonId);
                return (
                  <div
                    key={s.lessonId}
                    className="p-3.5 rounded-2xl bg-sky-50/60 border border-sky-100 flex justify-between items-center text-sm"
                  >
                    <span className="font-bold text-slate-800">{les?.title ?? s.lessonId}</span>
                    <span className="font-bold text-sky-700 font-mono">
                      {s.bestScore}/{s.maxScore}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <div className="bg-white rounded-3xl p-5 border-2 border-sky-200 space-y-3">
            <h2 className="font-bold text-slate-900">อันดับห้อง {classroom?.roomName}</h2>
            <div className="p-3.5 rounded-2xl bg-sky-600 text-white text-sm font-bold flex justify-between">
              <span>อันดับของคุณ: #{myRank || '-'}</span>
              <span>{student.totalScore} แต้ม</span>
            </div>
            {classmates.slice(0, 5).map((mate, idx) => (
              <div
                key={mate.id}
                className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex justify-between text-sm"
              >
                <span className="font-semibold">
                  #{idx + 1} {mate.nickname ?? mate.firstName} ({mate.studentCode})
                </span>
                <span className="font-bold text-sky-700">{mate.totalScore} แต้ม</span>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
