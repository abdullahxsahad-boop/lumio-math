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
import { QuizAttempt } from '../../types';
import { AlertBanner, Badge, Button, Card, EmptyState, Modal } from '../ui';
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
          <button
            type="button"
            onClick={() => setShowLeaveWarning(true)}
            className="min-h-[44px] px-4 py-2 text-xs font-bold bg-white/15 hover:bg-white/25 rounded-xl shrink-0 transition"
          >
            ออก?
          </button>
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
                <span>{currentQ.type === 'numeric' ? 'กรอกตัวเลข' : 'เลือกคำตอบ'}</span>
                <Badge variant="primary" size="sm">
                  {currentQ.points} คะแนน
                </Badge>
              </div>
              <p className="text-lg font-bold text-slate-900 leading-relaxed">
                {currentQ.questionText}
              </p>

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
                    <Calculator className="w-4 h-4 text-slate-400 absolute left-3.5 top-4" />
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
          <div className="p-5 sm:p-6 space-y-4">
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
          <div className="p-6 space-y-4 text-center">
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
          <div className="bg-white rounded-3xl p-5 border-2 border-sky-200">
            <div className="text-xs font-bold text-sky-700 mb-1">{activeLesson.subject}</div>
            <h1 className="text-xl font-bold text-slate-900">{activeLesson.title}</h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{activeLesson.description}</p>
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
              onClick={async () => {
                try {
                  const res = await onStartOrResumeQuiz(student.id, activeLesson.id);
                  if (!res.ok) setAccessError(res.error ?? 'เข้าทำไม่ได้');
                  else if (res.data?.status === 'submitted') setSubmittedAttempt(res.data);
                } catch (error) { setAccessError(error instanceof Error ? error.message : 'เริ่มแบบทดสอบไม่สำเร็จ'); }
              }}
              className="w-full min-h-[52px] py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm shadow-sm transition"
            >
              {activeLessonSubmitted && !activeLesson.allowRetake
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
      <header className="lumio-student-hero bg-sky-600 text-white px-4 py-5 sm:py-7">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-sky-100 truncate">
              {db.school.name} • ห้อง {classroom?.roomName} • ปี {academicYear?.yearLabel}
            </div>
            <h1 className="text-lg font-bold truncate">{profile.fullName}</h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="min-h-[44px] px-3 py-1.5 rounded-full bg-white/20 text-xs font-bold flex items-center gap-1">
              <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" /> {student.totalScore} แต้ม
            </span>
            <button
              type="button"
              onClick={onLogout}
              aria-label="ออกจากระบบ"
              className="min-w-[44px] min-h-[44px] p-2.5 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Friendly Pill Navigation - zero overflow at 360px */}
        <div className="grid grid-cols-3 sm:inline-flex gap-1.5 bg-white p-1.5 rounded-2xl border border-sky-200">
          {[
            { id: 'lessons' as const, label: 'บทเรียน', icon: <BookOpen className="w-4 h-4 shrink-0" /> },
            { id: 'achievements' as const, label: 'ความสำเร็จ', icon: <Award className="w-4 h-4 shrink-0" /> },
            { id: 'leaderboard' as const, label: 'เพื่อนร่วมห้อง', icon: <Trophy className="w-4 h-4 shrink-0" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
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
            <div className="lumio-progress-card bg-white rounded-3xl p-5 border-2 border-sky-200 space-y-2.5">
              <div className="flex justify-between text-xs font-bold text-sky-800">
                <span>ความก้าวหน้าการเรียนของหนู</span>
                <span>
                  {studentScores.length}/{visibleLessons.length} บท ({completionPct}%)
                </span>
              </div>
              <div
                className="w-full h-3 bg-sky-100 rounded-full overflow-hidden"
                role="progressbar"
                aria-valuenow={completionPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="ความก้าวหน้าการเรียน"
              >
                <div
                  className="h-full bg-sky-500 transition-all"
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

            {filteredLessons.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="w-6 h-6 text-sky-500" />}
                title="ยังไม่มีบทเรียนสำหรับห้องเรียนของคุณ"
                description="รอคุณครูเปิดบทเรียนให้ห้องเรียนก่อนนะ"
                className="bg-white rounded-3xl border-2 border-solid border-sky-200"
              />
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2">
                {filteredLessons.map((les) => {
                  const prog = studentScores.find((p) => p.lessonId === les.id);
                  const inProg = db.quizAttempts.find(
                    (a) => a.studentId === student.id && a.lessonId === les.id && a.status === 'in_progress'
                  );
                  return (
                    <button
                      key={les.id}
                      type="button"
                      onClick={() => setSelectedLessonId(les.id)}
                      className="lumio-lesson-card bg-white rounded-3xl p-5 border-2 border-sky-200 hover:border-sky-500 text-left transition space-y-2 flex flex-col justify-between shadow-xs"
                    >
                      <div className="space-y-1.5 w-full">
                        <div className="flex items-center justify-between gap-2 text-xs font-bold text-sky-700">
                          <span>
                            บทที่ {les.chapterNumber} • {les.subject}
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                            <Clock className="w-3.5 h-3.5" /> {les.estimatedMinutes} นาที
                          </span>
                        </div>
                        <h3 className="font-bold text-slate-900 text-base">{les.title}</h3>
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {les.description}
                        </p>
                      </div>
                      <div className="pt-2 text-xs font-bold">
                        {prog ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-600">
                            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                            ทำเสร็จแล้ว • คะแนน {prog.bestScore}/{prog.maxScore}
                          </span>
                        ) : inProg ? (
                          <span className="inline-flex items-center gap-1.5 text-sky-700">
                            <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                            กำลังทำอยู่ • ทำต่อเลย
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-sky-700">
                            เริ่มเรียนเลย
                            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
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
          <div className="bg-white rounded-3xl p-5 border-2 border-sky-200 space-y-3">
            <h2 className="font-bold text-slate-900">อันดับห้อง {classroom?.roomName}</h2>
            <div className="p-3.5 rounded-2xl bg-sky-600 text-white text-sm font-bold flex justify-between">
              <span>อันดับของคุณ: #{myRank || '-'}</span>
              <span>{student.totalScore} แต้ม</span>
            </div>
            {classmates.slice(0, 5).map((mate, idx) => (
              <div
                key={mate.id}
                className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex justify-between items-center gap-2 text-sm"
              >
                <span className="font-semibold truncate">
                  #{idx + 1} {mate.nickname ?? mate.firstName} ({mate.studentCode})
                </span>
                <span className="font-bold text-sky-700 shrink-0">{mate.totalScore} แต้ม</span>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
