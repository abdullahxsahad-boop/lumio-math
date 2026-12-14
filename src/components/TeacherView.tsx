import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  PlusCircle,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { getTeacherAssignmentForYear } from '../services/gradeClassroomService';
import { ActionResult } from '../store/useAppStore';
import {
  AppDatabase,
  Exercise,
  ExplanationPolicy,
  Lesson,
  LessonStatus,
  QuestionType,
  TeacherRecord,
} from '../types';
import { AppShell } from './AppShell';

interface TeacherViewProps {
  db: AppDatabase;
  teacher: TeacherRecord;
  modeLabel: string;
  onAddLesson: (params: {
    gradeId: string;
    academicYearId: string;
    subject: string;
    chapterNumber: number;
    title: string;
    description: string;
    estimatedMinutes: number;
    contentText: string;
    publishToAllClassroomsInGrade: boolean;
    targetClassroomIds: string[];
    explanationPolicy?: ExplanationPolicy;
    showExplanations: boolean;
    status: LessonStatus;
  }) => ActionResult<Lesson>;
  onUpdateLessonStatus: (lessonId: string, status: LessonStatus) => ActionResult;
  onUpdateLessonExplanationPolicy: (lessonId: string, policy: ExplanationPolicy) => void;
  onToggleLessonExplanations: (lessonId: string) => void;
  onAddExercise: (
    lessonId: string,
    exercise: Omit<Exercise, 'id' | 'lessonId'>
  ) => ActionResult<Exercise>;
  onUpdateExercise: (
    lessonId: string,
    exerciseId: string,
    updates: Omit<Exercise, 'id' | 'lessonId'>
  ) => ActionResult<Exercise>;
  onDeleteExercise: (lessonId: string, exerciseId: string) => ActionResult;
  onLogout: () => void;
}

type TeacherTab = 'scores' | 'lessons' | 'create';

export const TeacherView: React.FC<TeacherViewProps> = ({
  db,
  teacher,
  modeLabel,
  onAddLesson,
  onUpdateLessonStatus,
  onUpdateLessonExplanationPolicy,
  onToggleLessonExplanations: _onToggleLessonExplanations,
  onAddExercise,
  onUpdateExercise,
  onDeleteExercise,
  onLogout,
}) => {
  const [tab, setTab] = useState<TeacherTab>('scores');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const teacherYears = db.academicYears.filter((y) => {
    const a = getTeacherAssignmentForYear(teacher, y.id);
    return a.assignedGradeIds.length > 0 || a.assignedClassroomIds.length > 0;
  });
  const defaultYear =
    teacherYears.find((y) => y.isActive) ??
    teacherYears[0] ??
    db.academicYears.find((y) => y.isActive) ??
    db.academicYears[0];
  const [selectedYearId, setSelectedYearId] = useState<string>(defaultYear?.id ?? '');
  const activeYear = db.academicYears.find((y) => y.id === selectedYearId) ?? defaultYear;
  const yearAssignment = activeYear
    ? getTeacherAssignmentForYear(teacher, activeYear.id)
    : { academicYearId: '', assignedGradeIds: [], assignedClassroomIds: [] };

  const assignedGrades = db.grades.filter(
    (g) =>
      g.isActive &&
      g.academicYearId === activeYear?.id &&
      yearAssignment.assignedGradeIds.includes(g.id)
  );
  const assignedClassrooms = db.classrooms.filter(
    (c) =>
      c.isActive &&
      c.academicYearId === activeYear?.id &&
      yearAssignment.assignedClassroomIds.includes(c.id)
  );

  const [selectedClassroomId, setSelectedClassroomId] = useState<string>(
    assignedClassrooms[0]?.id ?? ''
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Create Lesson state (Strictly scoped to assignedGrades & classrooms in that grade)
  const [lesGradeId, setLesGradeId] = useState<string>(assignedGrades[0]?.id ?? '');
  const [publishAllInGrade, setPublishAllInGrade] = useState(true);
  const [targetClassroomIds, setTargetClassroomIds] = useState<string[]>([]);
  const [lesSubject, setLesSubject] = useState('คณิตศาสตร์');
  const [lesChapter, setLesChapter] = useState('1');
  const [lesTitle, setLesTitle] = useState('');
  const [lesDesc, setLesDesc] = useState('');
  const [lesContent, setLesContent] = useState('');
  const [lesStatus, setLesStatus] = useState<LessonStatus>('published');
  const [lesExplanationPolicy, setLesExplanationPolicy] =
    useState<ExplanationPolicy>('answer_and_explanation');

  const classroomsInSelectedGrade = assignedClassrooms.filter((c) => c.gradeId === lesGradeId);

  // Add Exercise state (only lessons in teacher's assigned grades & selected academic year)
  const scopedLessons = db.lessons.filter(
    (l) =>
      l.academicYearId === activeYear?.id &&
      yearAssignment.assignedGradeIds.includes(l.gradeId)
  );
  const [targetLessonId, setTargetLessonId] = useState(scopedLessons[0]?.id ?? '');
  const [qType, setQType] = useState<QuestionType>('numeric');
  const [qText, setQText] = useState('');
  const [qOptions, setQOptions] = useState('ตัวเลือก 1, ตัวเลือก 2, ตัวเลือก 3, ตัวเลือก 4');
  const [qCorrect, setQCorrect] = useState('');
  const [qTolerance, setQTolerance] = useState('0');
  const [qPoints, setQPoints] = useState('10');
  const [qExplain, setQExplain] = useState('');
  const [editingExerciseId, setEditingExerciseId] = useState<string | null>(null);
  const [isSavingExercise, setIsSavingExercise] = useState(false);
  const [expandedLessonId, setExpandedLessonId] = useState<string | null>(
    scopedLessons[0]?.id ?? null
  );
  const [pendingDeleteExercise, setPendingDeleteExercise] = useState<{
    lessonId: string;
    exercise: Exercise;
  } | null>(null);

  const students = db.students
    .filter((s) => {
      const enr = db.studentEnrollments.find(
        (e) => e.studentId === s.id && e.academicYearId === activeYear?.id
      );
      if (!enr) return false;
      if (!yearAssignment.assignedClassroomIds.includes(enr.classroomId)) return false;
      if (selectedClassroomId && enr.classroomId !== selectedClassroomId) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        s.firstName.toLowerCase().includes(q) ||
        s.lastName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.totalScore - a.totalScore);

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1500);
  };

  const handleCreateLesson = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!lesGradeId) {
      setFeedback({ type: 'err', text: 'คุณยังไม่ได้รับมอบหมายระดับชั้นจากผู้ดูแลระบบ' });
      return;
    }
    if (!lesTitle.trim()) {
      setFeedback({ type: 'err', text: 'กรุณากรอกชื่อบทเรียน' });
      return;
    }

    const res = onAddLesson({
      gradeId: lesGradeId,
      academicYearId: activeYear?.id ?? 'ay-2569',
      subject: lesSubject,
      chapterNumber: Number(lesChapter) || 1,
      title: lesTitle,
      description: lesDesc,
      estimatedMinutes: 10,
      contentText: lesContent,
      publishToAllClassroomsInGrade: publishAllInGrade,
      targetClassroomIds,
      explanationPolicy: lesExplanationPolicy,
      showExplanations: lesExplanationPolicy !== 'hidden',
      status: lesStatus,
    });

    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'ไม่สามารถสร้างบทเรียนได้' });
      return;
    }

    if (res.data) setTargetLessonId(res.data.id);
    setLesTitle('');
    setLesDesc('');
    setLesContent('');
    setTargetClassroomIds([]);
    setFeedback({ type: 'ok', text: 'สร้างบทเรียนเรียบร้อยแล้ว!' });
    setTab('lessons');
  };

  const resetExerciseForm = () => {
    setEditingExerciseId(null);
    setQType('numeric');
    setQText('');
    setQOptions('ตัวเลือก 1, ตัวเลือก 2, ตัวเลือก 3, ตัวเลือก 4');
    setQCorrect('');
    setQTolerance('0');
    setQPoints('10');
    setQExplain('');
  };

  const startEditExercise = (lessonId: string, ex: Exercise) => {
    setFeedback(null);
    setTargetLessonId(lessonId);
    setEditingExerciseId(ex.id);
    setQType(ex.type);
    setQText(ex.questionText);
    setQOptions(
      ex.options && ex.options.length > 0
        ? ex.options.join(', ')
        : 'ตัวเลือก 1, ตัวเลือก 2, ตัวเลือก 3, ตัวเลือก 4'
    );
    setQCorrect(ex.correctAnswer);
    setQTolerance(String(ex.tolerance ?? 0));
    setQPoints(String(ex.points));
    setQExplain(ex.explanation);
  };

  const lessonHasSubmittedHistory = (lessonId: string) =>
    db.quizAttempts.some((a) => a.lessonId === lessonId && a.status === 'submitted') ||
    db.scores.some((s) => s.lessonId === lessonId);

  const handleSaveExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingExercise) return;
    setFeedback(null);
    if (!targetLessonId || !qText.trim() || !qCorrect.trim()) {
      setFeedback({ type: 'err', text: 'กรุณากรอกคำถามและเฉลยให้ครบถ้วน' });
      return;
    }

    setIsSavingExercise(true);
    const payload: Omit<Exercise, 'id' | 'lessonId'> = {
      type: qType,
      questionText: qText.trim(),
      options:
        qType === 'multiple_choice'
          ? qOptions
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
      correctAnswer: qCorrect.trim(),
      tolerance: qType === 'numeric' ? Number(qTolerance) || 0 : undefined,
      points: Number(qPoints) || 10,
      explanation: qExplain.trim() || 'ตรวจสอบวิธีทำตามสูตรในบทเรียน',
    };

    const res = editingExerciseId
      ? onUpdateExercise(targetLessonId, editingExerciseId, payload)
      : onAddExercise(targetLessonId, payload);
    setIsSavingExercise(false);

    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'ไม่สามารถบันทึกคำถามได้' });
      return;
    }

    const wasEdit = Boolean(editingExerciseId);
    setExpandedLessonId(targetLessonId);
    resetExerciseForm();
    setFeedback({
      type: 'ok',
      text: wasEdit ? 'บันทึกการแก้ไขคำถามเรียบร้อยแล้ว!' : 'เพิ่มคำถามเข้าบทเรียนแล้ว!',
    });
  };

  const assignedGradeNames = assignedGrades.map((g) => g.name).join(', ') || '-';

  return (
    <AppShell
      schoolName={db.school.name}
      userName={teacher.fullName}
      userSubtitle={`ระดับชั้นที่ดูแล: ${assignedGradeNames} • ปี ${activeYear?.yearLabel ?? '-'}`}
      modeLabel={modeLabel}
      accentColor="slate"
      activeNavId={tab}
      onSelectNav={(id) => {
        setTab(id as TeacherTab);
        setFeedback(null);
      }}
      onLogout={onLogout}
      navItems={[
        { id: 'scores', label: 'ติดตามคะแนนห้องเรียน', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'lessons', label: 'บทเรียนและข้อสอบ', icon: <BookOpen className="w-4 h-4" /> },
        { id: 'create', label: 'สร้างบทเรียนใหม่', icon: <PlusCircle className="w-4 h-4" /> },
      ]}
      headerRight={
        teacherYears.length > 0 ? (
          <select
            value={activeYear?.id ?? ''}
            onChange={(e) => {
              const nextYearId = e.target.value;
              setSelectedYearId(nextYearId);
              const nextAssign = getTeacherAssignmentForYear(teacher, nextYearId);
              setSelectedClassroomId(nextAssign.assignedClassroomIds[0] ?? '');
              setLesGradeId(nextAssign.assignedGradeIds[0] ?? '');
            }}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800"
          >
            {teacherYears.map((y) => (
              <option key={y.id} value={y.id}>
                ปีการศึกษา {y.yearLabel}
              </option>
            ))}
          </select>
        ) : undefined
      }
    >
      {feedback && (
        <div
          className={`mb-4 p-3.5 rounded-xl border text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
          <div className="text-xs text-slate-500">ระดับชั้นที่รับผิดชอบ</div>
          <div className="text-lg font-bold text-slate-900 mt-0.5">{assignedGradeNames}</div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
          <div className="text-xs text-slate-500">ห้องเรียนที่ดูแล</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">
            {assignedClassrooms.length} ห้อง
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
          <div className="text-xs text-slate-500">บทเรียนในสิทธิ์ของคุณ</div>
          <div className="text-lg font-bold text-blue-700 font-mono mt-0.5">
            {scopedLessons.length} บท
          </div>
        </div>
      </div>

      {tab === 'scores' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900">
                รายชื่อนักเรียนและผลคะแนน (เฉพาะห้องที่ได้รับมอบหมาย)
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาชื่อ หรือ รหัส..."
                  className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <select
                value={selectedClassroomId}
                onChange={(e) => setSelectedClassroomId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {assignedClassrooms.length === 0 ? (
                  <option value="">ยังไม่ได้รับมอบหมายห้องเรียน</option>
                ) : (
                  assignedClassrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.roomName} ({c.joinCode})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {assignedClassrooms.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {assignedClassrooms.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleCopyCode(c.joinCode)}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono"
                >
                  {c.roomName}: {c.joinCode}
                  {copiedCode === c.joinCode ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5">
            {students.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-slate-500 bg-slate-50 rounded-xl">
                ไม่พบข้อมูลนักเรียนในห้องที่เลือก
              </div>
            ) : (
              students.map((stu) => {
                const doneCount = db.scores.filter((sc) => sc.studentId === stu.id).length;
                return (
                  <div
                    key={stu.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs text-slate-500">{stu.studentCode}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            stu.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {stu.status}
                        </span>
                      </div>
                      <p className="font-semibold text-slate-900 truncate mt-0.5">
                        {stu.firstName} {stu.lastName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">ทำแล้ว {doneCount} บทเรียน</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] text-slate-500">คะแนนรวม</p>
                      <p className="text-lg font-extrabold text-blue-700 font-mono">
                        {stu.totalScore}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3 rounded-l-xl">รหัส</th>
                  <th className="px-4 py-3">ชื่อ-นามสกุล</th>
                  <th className="px-4 py-3">สถานะ</th>
                  <th className="px-4 py-3">บทเรียนที่ทำ</th>
                  <th className="px-4 py-3 rounded-r-xl text-right">คะแนนรวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      ไม่พบข้อมูลนักเรียนในห้องที่เลือก
                    </td>
                  </tr>
                ) : (
                  students.map((stu) => {
                    const doneCount = db.scores.filter((sc) => sc.studentId === stu.id).length;
                    return (
                      <tr key={stu.id}>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {stu.studentCode}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {stu.firstName} {stu.lastName}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={`px-2 py-0.5 rounded-full font-semibold ${
                              stu.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {stu.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{doneCount} บท</td>
                        <td className="px-4 py-3 text-right font-bold text-blue-700 font-mono">
                          {stu.totalScore}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'lessons' && (
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Scoped Lessons List */}
          <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              บทเรียนในระดับชั้นที่ดูแล ({scopedLessons.length} บท)
            </h3>
            {scopedLessons.length === 0 ? (
              <p className="text-xs text-slate-500">ยังไม่มีบทเรียน กดเมนู "สร้างบทเรียนใหม่" ได้เลย</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {scopedLessons.map((les) => {
                  const targetLabel = les.publishToAllClassroomsInGrade
                    ? `ทุกห้องใน ${les.gradeLabel}`
                    : les.targetClassroomIds
                        .map((cid) => db.classrooms.find((c) => c.id === cid)?.roomName)
                        .filter(Boolean)
                        .join(', ') || '-';
                  const isExpanded = expandedLessonId === les.id;
                  return (
                    <div key={les.id} className="py-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-blue-700">
                            {les.gradeLabel} • บทที่ {les.chapterNumber} • {les.subject}
                          </div>
                          <div className="text-sm font-bold text-slate-900">{les.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            ห้องเป้าหมาย: <span className="font-medium text-slate-700">{targetLabel}</span> •{' '}
                            {les.exercises.length} ข้อ
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={les.explanationPolicy}
                            onChange={(e) =>
                              onUpdateLessonExplanationPolicy(
                                les.id,
                                e.target.value as ExplanationPolicy
                              )
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                          >
                            <option value="answer_and_explanation">เฉลย + คำอธิบาย</option>
                            <option value="answer_only">เฉพาะเฉลย</option>
                            <option value="hidden">ซ่อนเฉลย</option>
                          </select>
                          <select
                            value={les.status}
                            onChange={(e) =>
                              onUpdateLessonStatus(les.id, e.target.value as LessonStatus)
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                          >
                            <option value="published">เผยแพร่</option>
                            <option value="draft">ฉบับร่าง</option>
                            <option value="archived">ปิดเผยแพร่</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedLessonId(isExpanded ? null : les.id)
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" /> ซ่อนรายการคำถาม
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" /> จัดการคำถาม ({les.exercises.length} ข้อ)
                            </>
                          )}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="space-y-2 pl-2 border-l-2 border-slate-200">
                          {les.exercises.length === 0 ? (
                            <p className="text-xs text-slate-400 py-1">
                              ยังไม่มีคำถามในบทเรียนนี้
                            </p>
                          ) : (
                            les.exercises.map((ex, idx) => (
                              <div
                                key={ex.id}
                                className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                                  editingExerciseId === ex.id
                                    ? 'border-blue-400 bg-blue-50/50'
                                    : 'border-slate-200 bg-slate-50/70'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="font-semibold text-slate-900">
                                    ข้อ {idx + 1}: {ex.questionText}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => startEditExercise(les.id, ex)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold"
                                    >
                                      <Edit3 className="w-3 h-3" /> แก้ไข
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPendingDeleteExercise({ lessonId: les.id, exercise: ex })
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold"
                                    >
                                      <Trash2 className="w-3 h-3" /> ลบ
                                    </button>
                                  </div>
                                </div>
                                <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                                  <span>
                                    รูปแบบ:{' '}
                                    <b>{ex.type === 'numeric' ? 'กรอกตัวเลข' : 'ปรนัย'}</b>
                                  </span>
                                  <span>
                                    เฉลย: <b className="text-emerald-700">{ex.correctAnswer}</b>
                                  </span>
                                  {ex.type === 'numeric' && (
                                    <span>คลาดเคลื่อน: ±{ex.tolerance ?? 0}</span>
                                  )}
                                  <span>คะแนน: {ex.points}</span>
                                </div>
                                {ex.type === 'multiple_choice' && ex.options && (
                                  <div className="text-[11px] text-slate-500">
                                    ตัวเลือก: {ex.options.join(' | ')}
                                  </div>
                                )}
                                <div className="text-[11px] text-slate-600 whitespace-pre-line leading-relaxed bg-white/70 p-2 rounded-lg border border-slate-200/70">
                                  <span className="font-semibold text-slate-700">คำอธิบาย:</span>{' '}
                                  {ex.explanation || '-'}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Create / Edit Exercise Form */}
          <form
            onSubmit={handleSaveExercise}
            className="lg:col-span-5 bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3 h-fit sticky top-20"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                {editingExerciseId ? (
                  <>
                    <Edit3 className="w-5 h-5 text-blue-700" /> แก้ไขคำถาม
                  </>
                ) : (
                  <>
                    <PlusCircle className="w-5 h-5 text-emerald-700" /> เพิ่มคำถามเข้าบทเรียน
                  </>
                )}
              </h2>
              {editingExerciseId && (
                <button
                  type="button"
                  onClick={resetExerciseForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                >
                  ยกเลิกการแก้ไข
                </button>
              )}
            </div>

            {editingExerciseId && lessonHasSubmittedHistory(targetLessonId) && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  บทเรียนนี้มีนักเรียนส่งคำตอบแล้ว การแก้ไขจะมีผลเฉพาะการทำแบบทดสอบใหม่ โดยระบบจะยังคงเก็บคะแนนและประวัติเดิมของนักเรียนไว้ครบถ้วน
                </span>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-600">
                เลือกบทเรียน (เฉพาะระดับชั้นของคุณ)
              </label>
              <select
                disabled={Boolean(editingExerciseId)}
                value={targetLessonId}
                onChange={(e) => setTargetLessonId(e.target.value)}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100"
              >
                {scopedLessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    [{l.gradeLabel}] {l.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">รูปแบบคำตอบ</label>
              <select
                value={qType}
                onChange={(e) => setQType(e.target.value as QuestionType)}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="numeric">กรอกตัวเลข (Numeric)</option>
                <option value="multiple_choice">ปรนัย (Multiple Choice)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">คำถาม</label>
              <input
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="เช่น 15 × 4 เท่ากับเท่าไร?"
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            {qType === 'multiple_choice' && (
              <div>
                <label className="text-xs font-semibold text-slate-600">ตัวเลือก (คั่นด้วยลูกน้ำ ,)</label>
                <input
                  value={qOptions}
                  onChange={(e) => setQOptions(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs font-semibold text-slate-600">เฉลย</label>
                <input
                  value={qCorrect}
                  onChange={(e) => setQCorrect(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              {qType === 'numeric' && (
                <div>
                  <label className="text-xs font-semibold text-slate-600">คลาดเคลื่อน (±)</label>
                  <input
                    value={qTolerance}
                    onChange={(e) => setQTolerance(e.target.value)}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="text-xs font-semibold text-slate-600">คะแนน</label>
                <input
                  type="number"
                  value={qPoints}
                  onChange={(e) => setQPoints(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600">คำอธิบายเฉลย</label>
                <span className="text-[11px] text-slate-400">กด Enter เพื่อขึ้นบรรทัดใหม่ได้</span>
              </div>
              <textarea
                rows={4}
                value={qExplain}
                onChange={(e) => setQExplain(e.target.value)}
                placeholder={'ตัวอย่าง:\nขั้นที่ 1: หา 15% ของ 1,200 = (15 / 100) × 1,200\nขั้นที่ 2: จะได้ 180 บาท'}
                className="w-full mt-1.5 px-3 py-2.5 rounded-xl border border-slate-300 text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="flex gap-2">
              {editingExerciseId && (
                <button
                  type="button"
                  onClick={resetExerciseForm}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold"
                >
                  ยกเลิก
                </button>
              )}
              <button
                type="submit"
                disabled={isSavingExercise}
                className={`flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50 ${
                  editingExerciseId
                    ? 'bg-blue-700 hover:bg-blue-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {isSavingExercise
                  ? 'กำลังบันทึก...'
                  : editingExerciseId
                    ? 'บันทึกการแก้ไขคำถาม'
                    : 'เพิ่มข้อสอบนี้'}
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === 'create' && (
        <form
          onSubmit={handleCreateLesson}
          className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4 max-w-2xl"
        >
          <h2 className="text-base font-bold text-slate-900">สร้างบทเรียนใหม่ (จำกัดตามระดับชั้นที่รับผิดชอบ)</h2>

          {assignedGrades.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              คุณยังไม่ได้รับมอบหมายระดับชั้นจาก Admin จึงยังไม่สามารถสร้างบทเรียนได้
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700">ระดับชั้น (ตามสิทธิ์)</label>
                  <select
                    value={lesGradeId}
                    onChange={(e) => {
                      setLesGradeId(e.target.value);
                      setTargetClassroomIds([]);
                    }}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {assignedGrades.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">วิชา</label>
                  <input
                    value={lesSubject}
                    onChange={(e) => setLesSubject(e.target.value)}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">บทที่</label>
                  <input
                    type="number"
                    min={1}
                    value={lesChapter}
                    onChange={(e) => setLesChapter(e.target.value)}
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">ชื่อบทเรียน</label>
                <input
                  value={lesTitle}
                  onChange={(e) => setLesTitle(e.target.value)}
                  placeholder="เช่น เศษส่วนเบื้องต้น"
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">คำอธิบายสั้นๆ</label>
                <input
                  value={lesDesc}
                  onChange={(e) => setLesDesc(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">เนื้อหาบทเรียน</label>
                <textarea
                  rows={4}
                  value={lesContent}
                  onChange={(e) => setLesContent(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {/* Target Classroom Selector */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-800">
                  กำหนดห้องเรียนเป้าหมาย (ปีการศึกษา {activeYear?.yearLabel})
                </div>
                <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={publishAllInGrade}
                    onChange={(e) => setPublishAllInGrade(e.target.checked)}
                  />
                  เผยแพร่ให้ทุกห้องในระดับชั้นนี้
                </label>

                {!publishAllInGrade && (
                  <div className="flex flex-wrap gap-2">
                    {classroomsInSelectedGrade.map((c) => {
                      const checked = targetClassroomIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setTargetClassroomIds((prev) =>
                              checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                            checked
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          {c.roomName}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="text-xs text-slate-500">
                  ตัวอย่างห้องที่จะเห็นบทเรียนนี้:{' '}
                  <span className="font-semibold text-slate-800">
                    {publishAllInGrade
                      ? classroomsInSelectedGrade.map((c) => c.roomName).join(', ') || 'ทุกห้องในชั้นนี้'
                      : targetClassroomIds
                          .map((id) => classroomsInSelectedGrade.find((c) => c.id === id)?.roomName)
                          .filter(Boolean)
                          .join(', ') || 'ยังไม่ได้เลือกห้อง'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                  value={lesExplanationPolicy}
                  onChange={(e) => setLesExplanationPolicy(e.target.value as ExplanationPolicy)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                >
                  <option value="answer_and_explanation">การเปิดเผย: แสดงเฉลย + คำอธิบาย</option>
                  <option value="answer_only">การเปิดเผย: แสดงเฉพาะเฉลย</option>
                  <option value="hidden">การเปิดเผย: ซ่อนเฉลย</option>
                </select>
                <select
                  value={lesStatus}
                  onChange={(e) => setLesStatus(e.target.value as LessonStatus)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                >
                  <option value="published">สถานะ: เผยแพร่ทันที</option>
                  <option value="draft">สถานะ: ฉบับร่าง</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                บันทึกบทเรียน
              </button>
            </>
          )}
        </form>
      )}
      {pendingDeleteExercise && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">ยืนยันการลบคำถาม?</h3>
            <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
              {pendingDeleteExercise.exercise.questionText}
            </p>
            {lessonHasSubmittedHistory(pendingDeleteExercise.lessonId) && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                บทเรียนนี้มีประวัติการทำข้อสอบของนักเรียนอยู่แล้ว การลบคำถามจะไม่ลบคะแนนหรือประวัติย้อนหลังเดิม
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteExercise(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = onDeleteExercise(
                    pendingDeleteExercise.lessonId,
                    pendingDeleteExercise.exercise.id
                  );
                  if (!res.ok) {
                    setFeedback({ type: 'err', text: res.error ?? 'ไม่สามารถลบคำถามได้' });
                  } else {
                    if (editingExerciseId === pendingDeleteExercise.exercise.id) {
                      resetExerciseForm();
                    }
                    setFeedback({ type: 'ok', text: 'ลบคำถามเรียบร้อยแล้ว' });
                  }
                  setPendingDeleteExercise(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                ยืนยันลบคำถาม
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
