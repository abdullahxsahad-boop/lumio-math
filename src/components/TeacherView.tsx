import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileQuestion,
  GraduationCap,
  ImagePlus,
  KeyRound,
  PlusCircle,
  Search,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { getTeacherAssignmentForYear } from '../services/gradeClassroomService';
import {
  evaluateLessonScheduleForStudent,
  formatDateTimeThai,
  formatDurationThai,
} from '../services/quizSchedule';
import { ActionResult, LessonScheduleInput } from '../store/useAppStore';
import {
  buildScheduleInputFromState,
  EMPTY_SCHEDULE_STATE,
  isoToLocalInputValue,
  ScheduleFormState,
  TeacherScheduleFields,
} from './TeacherScheduleFields';
import {
  AppDatabase,
  Exercise,
  ExplanationPolicy,
  Lesson,
  LessonStatus,
  PinResetRequestItem,
  QuestionType,
  TeacherRecord,
} from '../types';
import { AppShell } from './AppShell';
import { MathText } from './MathText';
import { ReportsPanel } from './ReportsPanel';
import { PinResetRequestsPanel } from './SecurityGates';
import { TeacherGradingQueue } from './TeacherGradingQueue';
import { uploadExerciseImage } from '../services/mediaStorageService';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Modal,
} from './ui';

interface TeacherViewProps {
  db: AppDatabase;
  teacher: TeacherRecord;
  modeLabel: string;
  isSupabaseMode: boolean;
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
    schedule?: LessonScheduleInput;
  }) => ActionResult<Lesson>;
  onUpdateLessonStatus: (lessonId: string, status: LessonStatus) => ActionResult;
  onUpdateLessonExplanationPolicy: (lessonId: string, policy: ExplanationPolicy) => void;
  onUpdateLessonRetakePolicy: (lessonId: string, allowRetake: boolean) => void;
  onUpdateLessonSchedule: (lessonId: string, schedule: LessonScheduleInput) => ActionResult;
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
  onListPinResetRequests: () => Promise<PinResetRequestItem[]>;
  onApprovePinResetRequest: (requestId: string) => Promise<{ temporaryPin: string; expiresAt: string; studentCode: string }>;
  onRejectPinResetRequest: (requestId: string, note?: string) => Promise<void>;
  onGradeWrittenAnswer: (attemptId: string, questionId: string, earnedPoints: number, feedback: string) => Promise<void> | void;
  onLogout: () => void;
}

type TeacherTab = 'scores' | 'lessons' | 'grading' | 'reports' | 'create' | 'pin_requests';

interface QuestionValidationErrors {
  lesson?: string;
  questionText?: string;
  options?: string;
  correctAnswer?: string;
  tolerance?: string;
  points?: string;
}

export const TeacherView: React.FC<TeacherViewProps> = ({
  db,
  teacher,
  modeLabel,
  isSupabaseMode,
  onAddLesson,
  onUpdateLessonStatus,
  onUpdateLessonExplanationPolicy,
  onUpdateLessonRetakePolicy,
  onUpdateLessonSchedule,
  onAddExercise,
  onUpdateExercise,
  onDeleteExercise,
  onListPinResetRequests,
  onApprovePinResetRequest,
  onRejectPinResetRequest,
  onGradeWrittenAnswer,
  onLogout,
}) => {
  const [tab, setTab] = useState<TeacherTab>('scores');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [exerciseFeedback, setExerciseFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const questionEditorRef = useRef<HTMLFormElement | null>(null);
  const questionTextInputRef = useRef<HTMLTextAreaElement | null>(null);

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
  const [selectedScoreLessonId, setSelectedScoreLessonId] = useState('');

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
  const [lesSchedule, setLesSchedule] = useState<ScheduleFormState>(EMPTY_SCHEDULE_STATE);
  const [editingScheduleLessonId, setEditingScheduleLessonId] = useState<string | null>(null);
  const [editingScheduleState, setEditingScheduleState] =
    useState<ScheduleFormState>(EMPTY_SCHEDULE_STATE);

  const classroomsInSelectedGrade = assignedClassrooms.filter((c) => c.gradeId === lesGradeId);

  // Scoped lessons (only lessons in teacher's assigned grades & selected academic year)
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
  const [qMatchingText, setQMatchingText] = useState('2+3 = 5\n9-4 = 5');
  const [qRubricHint, setQRubricHint] = useState('');
  const [qImageUrl, setQImageUrl] = useState<string | undefined>(undefined);
  const [qImagePath, setQImagePath] = useState<string | undefined>(undefined);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [editingExerciseId, setEditingExerciseId] = useState<string | null>(null);
  const [isSavingExercise, setIsSavingExercise] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [hasSubmittedQuestion, setHasSubmittedQuestion] = useState(false);
  const [expandedLessonId, setExpandedLessonId] = useState<string | null>(
    scopedLessons[0]?.id ?? null
  );
  const [pendingDeleteExercise, setPendingDeleteExercise] = useState<{
    lessonId: string;
    exercise: Exercise;
  } | null>(null);

  const effectiveTargetLessonId = scopedLessons.some((l) => l.id === targetLessonId)
    ? targetLessonId
    : scopedLessons[0]?.id ?? '';

  const parsedOptions = useMemo(
    () =>
      qOptions
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [qOptions]
  );

  const parsedMatchingPairs = useMemo(
    () =>
      qMatchingText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [left, ...rest] = line.split('=');
          return { left: (left ?? '').trim(), right: rest.join('=').trim() };
        })
        .filter((p) => p.left && p.right),
    [qMatchingText]
  );

  const questionErrors = useMemo<QuestionValidationErrors>(() => {
    const errs: QuestionValidationErrors = {};
    if (!effectiveTargetLessonId) {
      errs.lesson = 'กรุณาเลือกบทเรียนเป้าหมาย (หรือสร้างบทเรียนก่อน)';
    }
    if (!qText.trim()) {
      errs.questionText = 'กรุณากรอกข้อความคำถาม';
    }
    if (qType === 'multiple_choice') {
      if (parsedOptions.length < 2) {
        errs.options = 'กรุณาระบุตัวเลือกอย่างน้อย 2 ตัวเลือก (คั่นด้วยลูกน้ำ ,)';
      }
      if (!qCorrect.trim()) {
        errs.correctAnswer = 'กรุณาระบุหรือคลิกเลือกคำตอบที่ถูกต้อง';
      } else if (parsedOptions.length >= 2 && !parsedOptions.includes(qCorrect.trim())) {
        errs.correctAnswer = 'เฉลยต้องตรงกับหนึ่งในตัวเลือกที่ระบุไว้';
      }
    } else if (qType === 'matching') {
      if (parsedMatchingPairs.length < 2) {
        errs.options = 'กรุณาระบุคู่อย่างน้อย 2 คู่ (บรรทัดละ 1 คู่ คั่นด้วยเครื่องหมาย =)';
      }
    } else if (qType === 'numeric') {
      if (!qCorrect.trim()) {
        errs.correctAnswer = 'กรุณากรอกคำตอบที่ถูกต้อง (ตัวเลข)';
      } else if (Number.isNaN(Number(qCorrect.trim()))) {
        errs.correctAnswer = 'คำตอบแบบกรอกตัวเลขต้องเป็นค่าตัวเลขที่ถูกต้อง';
      }
      const tolNum = Number(qTolerance);
      if (qTolerance.trim() !== '' && (Number.isNaN(tolNum) || tolNum < 0)) {
        errs.tolerance = 'ค่าคลาดเคลื่อนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป';
      }
    }
    const ptsNum = Number(qPoints);
    if (!qPoints.trim() || Number.isNaN(ptsNum) || ptsNum < 1) {
      errs.points = 'คะแนนต้องเป็นตัวเลขอย่างน้อย 1 คะแนน';
    }
    return errs;
  }, [effectiveTargetLessonId, qText, qType, parsedOptions, parsedMatchingPairs, qCorrect, qTolerance, qPoints]);

  const isQuestionValid = Object.keys(questionErrors).length === 0;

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

  const focusQuestionEditor = (lessonId?: string) => {
    setTab('lessons');
    if (lessonId) {
      setTargetLessonId(lessonId);
      setExpandedLessonId(lessonId);
    }
    setTimeout(() => {
      questionEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      questionTextInputRef.current?.focus({ preventScroll: true });
    }, 60);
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
    if (!publishAllInGrade && targetClassroomIds.length === 0) {
      setFeedback({ type: 'err', text: 'กรุณาเลือกห้องเรียนเป้าหมายอย่างน้อย 1 ห้อง' });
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
      schedule: buildScheduleInputFromState(lesSchedule),
    });

    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'ไม่สามารถสร้างบทเรียนได้' });
      return;
    }

    if (res.data) {
      setTargetLessonId(res.data.id);
      setExpandedLessonId(res.data.id);
    }
    setLesTitle('');
    setLesDesc('');
    setLesContent('');
    setTargetClassroomIds([]);
    setLesSchedule(EMPTY_SCHEDULE_STATE);
    setFeedback({ type: 'ok', text: 'สร้างบทเรียนเรียบร้อยแล้ว! สามารถเพิ่มคำถามต่อได้ทันที' });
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
    setQMatchingText('2+3 = 5\n9-4 = 5');
    setQRubricHint('');
    setQImageUrl(undefined);
    setQImagePath(undefined);
    setHasSubmittedQuestion(false);
  };

  const startEditExercise = (lessonId: string, ex: Exercise) => {
    setFeedback(null);
    setExerciseFeedback(null);
    setHasSubmittedQuestion(false);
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
    setQMatchingText(
      ex.matchingPairs?.length
        ? ex.matchingPairs.map((p) => `${p.left} = ${p.right}`).join('\n')
        : '2+3 = 5\n9-4 = 5'
    );
    setQRubricHint(ex.rubricHint ?? '');
    setQImageUrl(ex.imageUrl);
    setQImagePath(ex.imagePath);
    setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 50);
  };

  const lessonHasSubmittedHistory = (lessonId: string) =>
    db.quizAttempts.some((a) => a.lessonId === lessonId && a.status === 'submitted') ||
    db.scores.some((s) => s.lessonId === lessonId);

  const handleSaveExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingExercise) return;
    setFeedback(null);
    setExerciseFeedback(null);
    setHasSubmittedQuestion(true);

    if (!isQuestionValid || !effectiveTargetLessonId) {
      setExerciseFeedback({
        type: 'err',
        text: 'ข้อมูลคำถามยังไม่ครบถ้วนหรือมีข้อผิดพลาด กรุณาตรวจสอบช่องที่มีข้อความสีแดง',
      });
      return;
    }

    setIsSavingExercise(true);
    const payload: Omit<Exercise, 'id' | 'lessonId'> = {
      type: qType,
      questionText: qText.trim(),
      options:
        qType === 'multiple_choice'
          ? parsedOptions
          : qType === 'matching'
            ? parsedMatchingPairs.map((p) => p.right)
            : undefined,
      matchingPairs: qType === 'matching' ? parsedMatchingPairs : undefined,
      correctAnswer:
        qType === 'matching'
          ? JSON.stringify(parsedMatchingPairs)
          : qType === 'written'
            ? qCorrect.trim()
            : qCorrect.trim(),
      rubricHint: qType === 'written' ? qRubricHint.trim() || undefined : undefined,
      imageUrl: qImageUrl,
      imagePath: qImagePath,
      tolerance: qType === 'numeric' ? Number(qTolerance) || 0 : undefined,
      points: Number(qPoints) || 10,
      explanation: qExplain.trim() || 'ตรวจสอบวิธีทำตามสูตรในบทเรียน',
    };

    const res = editingExerciseId
      ? onUpdateExercise(effectiveTargetLessonId, editingExerciseId, payload)
      : onAddExercise(effectiveTargetLessonId, payload);
    setIsSavingExercise(false);

    if (!res.ok) {
      setExerciseFeedback({ type: 'err', text: res.error ?? 'ไม่สามารถบันทึกคำถามได้' });
      return;
    }

    const wasEdit = Boolean(editingExerciseId);
    setExpandedLessonId(effectiveTargetLessonId);
    resetExerciseForm();
    const successText = wasEdit
      ? 'บันทึกการแก้ไขคำถามเรียบร้อยแล้ว!'
      : 'เพิ่มคำถามเข้าบทเรียนเรียบร้อยแล้ว!';
    setExerciseFeedback({ type: 'ok', text: successText });
    setFeedback({ type: 'ok', text: successText });
  };

  const assignedGradeNames = assignedGrades.map((g) => g.name).join(', ') || '-';
  const totalExercisesCount = scopedLessons.reduce((sum, l) => sum + l.exercises.length, 0);
  const selectedLessonForEditor = scopedLessons.find((l) => l.id === effectiveTargetLessonId);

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
        { id: 'grading', label: 'ตรวจวิธีทำ', icon: <ClipboardCheck className="w-4 h-4" /> },
        { id: 'reports', label: 'รายงาน & CSV', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'create', label: 'สร้างบทเรียนใหม่', icon: <PlusCircle className="w-4 h-4" /> },
        { id: 'pin_requests', label: 'คำขอรีเซ็ต PIN', icon: <KeyRound className="w-4 h-4" /> },
      ]}
      headerRight={
        teacherYears.length > 0 ? (
          <select
            aria-label="เลือกปีการศึกษา"
            value={activeYear?.id ?? ''}
            onChange={(e) => {
              const nextYearId = e.target.value;
              setSelectedYearId(nextYearId);
              const nextAssign = getTeacherAssignmentForYear(teacher, nextYearId);
              setSelectedClassroomId(nextAssign.assignedClassroomIds[0] ?? '');
              setLesGradeId(nextAssign.assignedGradeIds[0] ?? '');
              const nextLessons = db.lessons.filter(
                (l) =>
                  l.academicYearId === nextYearId &&
                  nextAssign.assignedGradeIds.includes(l.gradeId)
              );
              setTargetLessonId(nextLessons[0]?.id ?? '');
              setExpandedLessonId(nextLessons[0]?.id ?? null);
              resetExerciseForm();
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800"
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
      {/* Teacher Dashboard Header */}
      <Card className="mb-5" padding="md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary" size="md" dot>
                ปีการศึกษา {activeYear?.yearLabel ?? '-'}
              </Badge>
              <Badge variant="neutral" size="md">
                <GraduationCap className="w-3.5 h-3.5" />
                ระดับชั้น: {assignedGradeNames}
              </Badge>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              แดชบอร์ดครูผู้สอน — {teacher.fullName}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <span className="font-medium text-slate-500">ห้องเรียนที่รับผิดชอบ:</span>
              {assignedClassrooms.length === 0 ? (
                <span className="text-amber-700 font-medium">ยังไม่ได้รับมอบหมายห้องเรียน</span>
              ) : (
                assignedClassrooms.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleCopyCode(c.joinCode)}
                    title="คลิกเพื่อคัดลอกรหัสเข้าห้อง"
                    className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-xs transition-colors"
                  >
                    <span>
                      {c.roomName} ({c.joinCode})
                    </span>
                    {copiedCode === c.joinCode ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Fast Navigation Bar */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant={tab === 'scores' ? 'primary' : 'outline'}
              size="sm"
              leftIcon={<Users className="w-4 h-4" />}
              onClick={() => {
                setTab('scores');
                setFeedback(null);
              }}
            >
              คะแนน & นักเรียน
            </Button>
            <Button
              variant={tab === 'lessons' ? 'primary' : 'outline'}
              size="sm"
              leftIcon={<BookOpen className="w-4 h-4" />}
              onClick={() => {
                setTab('lessons');
                setFeedback(null);
              }}
            >
              บทเรียน ({scopedLessons.length})
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FileQuestion className="w-4 h-4" />}
              onClick={() => {
                setFeedback(null);
                focusQuestionEditor();
              }}
            >
              สร้าง/แก้ไขคำถาม
            </Button>
            <Button
              variant={tab === 'create' ? 'primary' : 'outline'}
              size="sm"
              leftIcon={<PlusCircle className="w-4 h-4" />}
              onClick={() => {
                setTab('create');
                setFeedback(null);
              }}
            >
              สร้างบทเรียนใหม่
            </Button>
          </div>
        </div>
      </Card>

      {feedback && (
        <div className="mb-4">
          <AlertBanner
            variant={feedback.type === 'ok' ? 'success' : 'error'}
            title={feedback.text}
            onClose={() => setFeedback(null)}
          />
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <Card padding="sm" className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0" aria-hidden="true">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">ระดับชั้นที่รับผิดชอบ</div>
            <div className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 truncate">
              {assignedGradeNames}
            </div>
          </div>
        </Card>
        <Card padding="sm" className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0" aria-hidden="true">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">ห้องเรียนที่ดูแล</div>
            <div className="text-base sm:text-lg font-bold text-slate-900 font-mono mt-0.5">
              {assignedClassrooms.length} ห้อง
            </div>
          </div>
        </Card>
        <Card padding="sm" className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0" aria-hidden="true">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">บทเรียน / คำถามในสิทธิ์</div>
            <div className="text-base sm:text-lg font-bold text-blue-700 font-mono mt-0.5">
              {scopedLessons.length} บท • {totalExercisesCount} ข้อ
            </div>
          </div>
        </Card>
      </div>

      {tab === 'scores' && (
        <Card padding="md" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-700 shrink-0" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  รายชื่อนักเรียนและผลคะแนน
                </h2>
                <p className="text-xs text-slate-500">
                  แสดงเฉพาะห้องเรียนที่ได้รับมอบหมายในปีการศึกษา {activeYear?.yearLabel ?? '-'}
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาชื่อ หรือ รหัส..."
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <select
                aria-label="กรองตามห้องเรียน"
                value={selectedClassroomId}
                onChange={(e) => setSelectedClassroomId(e.target.value)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              {scopedLessons.length > 0 && (
                <select
                  aria-label="ดูสถานะส่งงานรายบท"
                  value={selectedScoreLessonId}
                  onChange={(e) => setSelectedScoreLessonId(e.target.value)}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">ภาพรวมคะแนนทุกบท</option>
                  {scopedLessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.kind === 'quiz' ? '[แบบทดสอบ] ' : ''}
                      {l.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {selectedScoreLessonId && (() => {
            const inspected = scopedLessons.find((l) => l.id === selectedScoreLessonId);
            if (!inspected) return null;
            const nowMs = Date.now();
            let onTime = 0, submittedLate = 0, overdue = 0, pending = 0;
            for (const stu of students) {
              const ev = evaluateLessonScheduleForStudent({
                lesson: inspected,
                attempts: db.quizAttempts,
                studentId: stu.id,
                nowMs,
              });
              if (ev.bucket === 'done') {
                if (ev.isSubmittedLate) submittedLate += 1;
                else onTime += 1;
              } else if (ev.bucket === 'late') overdue += 1;
              else pending += 1;
            }
            return (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                  <span className="text-emerald-800 font-semibold">ส่งตรงเวลา</span>
                  <span className="font-mono font-extrabold text-emerald-900">{onTime}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                  <span className="text-amber-800 font-semibold">ส่งช้า</span>
                  <span className="font-mono font-extrabold text-amber-900">{submittedLate}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between">
                  <span className="text-rose-800 font-semibold">เลท (ยังไม่ส่ง)</span>
                  <span className="font-mono font-extrabold text-rose-900">{overdue}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between">
                  <span className="text-slate-700 font-semibold">ยังไม่ทำ</span>
                  <span className="font-mono font-extrabold text-slate-900">{pending}</span>
                </div>
              </div>
            );
          })()}

          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5">
            {students.length === 0 ? (
              <EmptyState
                icon={<Users className="w-6 h-6" />}
                title="ไม่พบข้อมูลนักเรียนในห้องที่เลือก"
                description="ลองเปลี่ยนห้องเรียนหรือล้างคำค้นหา"
              />
            ) : (
              students.map((stu) => {
                const doneCount = db.scores.filter((sc) => sc.studentId === stu.id).length;
                const inspectedLesson = selectedScoreLessonId
                  ? scopedLessons.find((l) => l.id === selectedScoreLessonId)
                  : undefined;
                const inspectedEval = inspectedLesson
                  ? evaluateLessonScheduleForStudent({
                      lesson: inspectedLesson,
                      attempts: db.quizAttempts,
                      studentId: stu.id,
                      nowMs: Date.now(),
                    })
                  : null;
                return (
                  <div
                    key={stu.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs text-slate-500">{stu.studentCode}</span>
                        <Badge
                          variant={
                            inspectedEval
                              ? inspectedEval.bucket === 'done'
                                ? inspectedEval.isSubmittedLate
                                  ? 'warning'
                                  : 'success'
                                : inspectedEval.bucket === 'late'
                                  ? 'danger'
                                  : 'neutral'
                              : stu.status === 'active'
                                ? 'success'
                                : 'warning'
                          }
                          size="sm"
                        >
                          {inspectedEval
                            ? inspectedEval.bucket === 'done'
                              ? inspectedEval.isSubmittedLate
                                ? 'ส่งช้า'
                                : 'ส่งตรงเวลา'
                              : inspectedEval.bucket === 'late'
                                ? 'เลท'
                                : inspectedEval.isInProgress
                                  ? 'กำลังทำ'
                                  : 'ยังไม่ทำ'
                            : stu.status === 'active'
                              ? 'ใช้งาน'
                              : 'ระงับชั่วคราว'}
                        </Badge>
                      </div>
                      <p className="font-semibold text-slate-900 truncate mt-1">
                        {stu.firstName} {stu.lastName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">ทำแล้ว {doneCount} บทเรียน</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] text-slate-500">
                        {inspectedEval ? 'คะแนนบทนี้' : 'คะแนนรวม'}
                      </p>
                      <p className="text-lg font-extrabold text-blue-700 font-mono">
                        {inspectedEval
                          ? inspectedEval.latestSubmitted
                            ? `${inspectedEval.latestSubmitted.score}/${inspectedEval.latestSubmitted.maxScore}`
                            : '-'
                          : stu.totalScore}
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
                  <th className="px-4 py-3">{selectedScoreLessonId ? 'สถานะส่งงาน' : 'สถานะ'}</th>
                  <th className="px-4 py-3">บทเรียนที่ทำ</th>
                  <th className="px-4 py-3 rounded-r-xl text-right">
                    {selectedScoreLessonId ? 'คะแนนบทนี้' : 'คะแนนรวม'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6">
                      <EmptyState
                        icon={<Users className="w-6 h-6" />}
                        title="ไม่พบข้อมูลนักเรียนในห้องที่เลือก"
                        description="ลองเปลี่ยนห้องเรียนหรือล้างคำค้นหา"
                      />
                    </td>
                  </tr>
                ) : (
                  students.map((stu) => {
                    const doneCount = db.scores.filter((sc) => sc.studentId === stu.id).length;
                    const inspectedLesson = selectedScoreLessonId
                      ? scopedLessons.find((l) => l.id === selectedScoreLessonId)
                      : undefined;
                    const inspectedEval = inspectedLesson
                      ? evaluateLessonScheduleForStudent({
                          lesson: inspectedLesson,
                          attempts: db.quizAttempts,
                          studentId: stu.id,
                          nowMs: Date.now(),
                        })
                      : null;
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {stu.studentCode}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {stu.firstName} {stu.lastName}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <Badge
                            variant={
                              inspectedEval
                                ? inspectedEval.bucket === 'done'
                                  ? inspectedEval.isSubmittedLate
                                    ? 'warning'
                                    : 'success'
                                  : inspectedEval.bucket === 'late'
                                    ? 'danger'
                                    : 'neutral'
                                : stu.status === 'active'
                                  ? 'success'
                                  : 'warning'
                            }
                            size="sm"
                          >
                            {inspectedEval
                              ? inspectedEval.bucket === 'done'
                                ? inspectedEval.isSubmittedLate
                                  ? 'ส่งช้า'
                                  : 'ส่งตรงเวลา'
                                : inspectedEval.bucket === 'late'
                                  ? 'เลท'
                                  : inspectedEval.isInProgress
                                    ? 'กำลังทำ'
                                    : 'ยังไม่ทำ'
                              : stu.status === 'active'
                                ? 'ใช้งาน'
                                : 'ระงับชั่วคราว'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{doneCount} บท</td>
                        <td className="px-4 py-3 text-right font-bold text-blue-700 font-mono">
                          {inspectedEval
                            ? inspectedEval.latestSubmitted
                              ? `${inspectedEval.latestSubmitted.score}/${inspectedEval.latestSubmitted.maxScore}`
                              : '-'
                            : stu.totalScore}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'lessons' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Scoped Lessons List */}
          <Card padding="md" className={editingExerciseId ? 'hidden' : 'lg:col-span-7 space-y-3'}>
            <CardHeader className="mb-1">
              <CardTitle>บทเรียนในระดับชั้นที่ดูแล ({scopedLessons.length} บท)</CardTitle>
              <CardDescription>
                จัดการสถานะบทเรียน นโยบายการแสดงเฉลย และคำถามในแต่ละบท
              </CardDescription>
            </CardHeader>

            {scopedLessons.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="w-6 h-6" />}
                title="ยังไม่มีบทเรียนในปีการศึกษานี้"
                description="เริ่มต้นสร้างบทเรียนแรกสำหรับระดับชั้นที่คุณรับผิดชอบ"
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<PlusCircle className="w-4 h-4" />}
                    onClick={() => setTab('create')}
                  >
                    สร้างบทเรียนใหม่
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {[...scopedLessons]
                  .sort((a, b) => a.gradeLabel.localeCompare(b.gradeLabel, 'th') || a.subject.localeCompare(b.subject, 'th') || a.chapterNumber - b.chapterNumber || a.title.localeCompare(b.title, 'th'))
                  .map((les) => {
                  const targetLabel = les.publishToAllClassroomsInGrade
                    ? `ทุกห้องใน ${les.gradeLabel}`
                    : les.targetClassroomIds
                        .map((cid) => db.classrooms.find((c) => c.id === cid)?.roomName)
                        .filter(Boolean)
                        .join(', ') || '-';
                  const isExpanded = expandedLessonId === les.id;
                  return (
                    <div key={les.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-blue-700">
                            {les.kind === 'quiz' && (
                              <Badge variant="primary" size="sm">แบบทดสอบ</Badge>
                            )}
                            <span>{les.gradeLabel}</span>
                            <span>•</span>
                            <span>บทที่ {les.chapterNumber}</span>
                            <span>•</span>
                            <span>{les.subject}</span>
                          </div>
                          <div className="text-sm font-bold text-slate-900 mt-0.5 break-words">
                            {les.title}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            ห้องเป้าหมาย:{' '}
                            <span className="font-medium text-slate-700">{targetLabel}</span> •{' '}
                            {les.exercises.length} ข้อ
                          </div>
                          {(les.dueAt || les.timeLimitMinutes) && (
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-600">
                              {les.dueAt && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 font-semibold">
                                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  กำหนดส่ง: {formatDateTimeThai(les.dueAt)}
                                  {les.durationDays || les.durationHours || les.durationMinutes
                                    ? ` (${formatDurationThai({
                                        days: les.durationDays,
                                        hours: les.durationHours,
                                        minutes: les.durationMinutes,
                                      })})`
                                    : ''}
                                </span>
                              )}
                              {les.timeLimitMinutes && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 font-semibold font-mono">
                                  จับเวลา {les.timeLimitMinutes} นาที
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            aria-label={`นโยบายเฉลย ${les.title}`}
                            value={les.explanationPolicy}
                            onChange={(e) =>
                              onUpdateLessonExplanationPolicy(
                                les.id,
                                e.target.value as ExplanationPolicy
                              )
                            }
                            className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white font-semibold text-slate-700"
                          >
                            <option value="answer_and_explanation">เฉลย + คำอธิบาย</option>
                            <option value="answer_only">เฉพาะเฉลย</option>
                            <option value="hidden">ซ่อนเฉลย</option>
                          </select>
                          <select
                            aria-label={`สถานะบทเรียน ${les.title}`}
                            value={les.status}
                            onChange={(e) =>
                              onUpdateLessonStatus(les.id, e.target.value as LessonStatus)
                            }
                            className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white font-semibold text-slate-700"
                          >
                            <option value="published">เผยแพร่</option>
                            <option value="draft">ฉบับร่าง</option>
                            <option value="archived">ปิดเผยแพร่</option>
                          </select>
                          <select
                            aria-label={`นโยบายทำซ้ำ ${les.title}`}
                            value={les.allowRetake ? 'allow' : 'single'}
                            onChange={(e) =>
                              onUpdateLessonRetakePolicy(les.id, e.target.value === 'allow')
                            }
                            className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white font-semibold text-slate-700"
                          >
                            <option value="single">ทำได้ครั้งเดียว</option>
                            <option value="allow">ทำซ้ำได้</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setExpandedLessonId(isExpanded ? null : les.id)}
                          leftIcon={
                            isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )
                          }
                        >
                          {isExpanded
                            ? 'ซ่อนรายการคำถาม'
                            : `จัดการคำถาม (${les.exercises.length} ข้อ)`}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<PlusCircle className="w-3.5 h-3.5" />}
                          onClick={() => {
                            resetExerciseForm();
                            focusQuestionEditor(les.id);
                          }}
                        >
                          เพิ่มคำถามในบทนี้
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<Clock className="w-3.5 h-3.5" />}
                          onClick={() => {
                            setEditingScheduleLessonId(les.id);
                            setEditingScheduleState({
                              kind: les.kind ?? 'lesson',
                              opensAtLocal: isoToLocalInputValue(les.opensAt),
                              days: String(les.durationDays ?? 0),
                              hours: String(les.durationHours ?? 0),
                              minutes: String(les.durationMinutes ?? 0),
                              latePolicy: les.latePolicy ?? 'allow_late',
                              timeLimitMinutes: les.timeLimitMinutes ? String(les.timeLimitMinutes) : '',
                            });
                          }}
                        >
                          ตั้งเวลา
                        </Button>
                      </div>

                      {isExpanded && (
                        <div className="space-y-2.5 pl-3 border-l-2 border-slate-200">
                          {les.exercises.length === 0 ? (
                            <p className="text-xs text-slate-500 py-2">
                              ยังไม่มีคำถามในบทเรียนนี้ กดปุ่ม &quot;เพิ่มคำถามในบทนี้&quot; เพื่อสร้างข้อสอบ
                            </p>
                          ) : (
                            les.exercises.map((ex, idx) => (
                              <div
                                key={ex.id}
                                className={`p-3 rounded-xl border text-xs space-y-2 ${
                                  editingExerciseId === ex.id
                                    ? 'border-blue-400 bg-blue-50/50'
                                    : 'border-slate-200 bg-slate-50/70'
                                }`}
                              >
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                  <div className="font-semibold text-slate-900 break-words">
                                    ข้อ {idx + 1}: {ex.questionText}
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                                      onClick={() => startEditExercise(les.id, ex)}
                                    >
                                      แก้ไข
                                    </Button>
                                    <Button
                                      variant="danger"
                                      size="sm"
                                      leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                                      onClick={() =>
                                        setPendingDeleteExercise({ lessonId: les.id, exercise: ex })
                                      }
                                    >
                                      ลบ
                                    </Button>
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
                                <div className="text-[11px] text-slate-600 whitespace-pre-line leading-relaxed bg-white/80 p-2.5 rounded-lg border border-slate-200/70">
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
          </Card>

          {/* Upgraded Create / Edit Exercise Form */}
          <form
            ref={questionEditorRef}
            onSubmit={handleSaveExercise}
            noValidate
            className={editingExerciseId
              ? 'lg:col-span-12 w-full max-w-3xl mx-auto bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4'
              : 'lg:col-span-5 bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4 lg:sticky lg:top-20'}
          >
            {editingExerciseId && (
              <button
                type="button"
                onClick={resetExerciseForm}
                className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-bold text-slate-600 hover:text-slate-900 transition"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                กลับไปรายการบทเรียน
              </button>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                {editingExerciseId ? (
                  <Edit3 className="w-5 h-5 text-blue-700 shrink-0" />
                ) : (
                  <PlusCircle className="w-5 h-5 text-emerald-700 shrink-0" />
                )}
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingExerciseId ? 'แก้ไขคำถาม' : 'สร้าง / เพิ่มคำถาม'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    กรอกข้อมูลให้ครบทั้ง 4 ส่วน พร้อมดูตัวอย่างก่อนบันทึก
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  leftIcon={
                    showLivePreview ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )
                  }
                  onClick={() => setShowLivePreview((prev) => !prev)}
                >
                  {showLivePreview ? 'ซ่อนตัวอย่าง' : 'ดูตัวอย่าง'}
                </Button>
                {editingExerciseId && (
                  <Button type="button" variant="outline" size="sm" onClick={resetExerciseForm}>
                    ยกเลิกแก้ไข
                  </Button>
                )}
              </div>
            </div>

            {editingExerciseId && effectiveTargetLessonId && (() => {
              const les = db.lessons.find((l) => l.id === effectiveTargetLessonId);
              if (!les) return null;
              return (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">
                    การตั้งค่าบทเรียน: <span className="text-slate-900">{les.title}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-500">
                      การแสดงเฉลย
                      <select
                        aria-label="นโยบายเฉลยของบทเรียน"
                        value={les.explanationPolicy}
                        onChange={(e) => onUpdateLessonExplanationPolicy(les.id, e.target.value as ExplanationPolicy)}
                        className="min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold text-slate-700"
                      >
                        <option value="answer_and_explanation">เฉลย + คำอธิบาย</option>
                        <option value="answer_only">เฉพาะเฉลย</option>
                        <option value="hidden">ซ่อนเฉลยทั้งหมด</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-500">
                      การทำซ้ำ
                      <select
                        aria-label="นโยบายทำซ้ำของบทเรียน"
                        value={les.allowRetake ? 'allow' : 'single'}
                        onChange={(e) => onUpdateLessonRetakePolicy(les.id, e.target.value === 'allow')}
                        className="min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold text-slate-700"
                      >
                        <option value="single">ทำได้ครั้งเดียว</option>
                        <option value="allow">ทำซ้ำได้</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-500">
                      สถานะบทเรียน
                      <select
                        aria-label="สถานะของบทเรียน"
                        value={les.status}
                        onChange={(e) => onUpdateLessonStatus(les.id, e.target.value as LessonStatus)}
                        className="min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold text-slate-700"
                      >
                        <option value="published">เผยแพร่</option>
                        <option value="draft">ฉบับร่าง</option>
                        <option value="archived">ปิดเผยแพร่</option>
                      </select>
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    เฉลย: นักเรียนเห็นคำตอบหลังส่งตามนโยบายนี้เท่านั้น • ทำซ้ำ: เปิดเฉพาะแบบฝึกหัดซ้อมที่ต้องการให้นักเรียนฝึกหลายครั้ง
                  </p>
                </div>
              );
            })()}

            {exerciseFeedback && (
              <AlertBanner
                variant={exerciseFeedback.type === 'ok' ? 'success' : 'error'}
                title={exerciseFeedback.text}
                onClose={() => setExerciseFeedback(null)}
              />
            )}

            {editingExerciseId &&
              effectiveTargetLessonId &&
              lessonHasSubmittedHistory(effectiveTargetLessonId) && (
                <AlertBanner
                  variant="warning"
                  icon={<AlertTriangle className="w-4 h-4" />}
                  title="บทเรียนนี้มีนักเรียนส่งคำตอบแล้ว"
                  description="การแก้ไขจะมีผลเฉพาะการทำแบบทดสอบใหม่ โดยระบบจะยังคงเก็บคะแนนและประวัติเดิมของนักเรียนไว้ครบถ้วน"
                />
              )}

            {/* Section 1: Target Lesson & Question Text */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  1. บทเรียนเป้าหมาย &amp; เนื้อหาคำถาม
                </span>
                <Badge variant="neutral" size="sm">
                  จำเป็น
                </Badge>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">
                  เลือกบทเรียน (เฉพาะระดับชั้นของคุณ)
                </label>
                <select
                  disabled={Boolean(editingExerciseId) || scopedLessons.length === 0}
                  value={effectiveTargetLessonId}
                  onChange={(e) => setTargetLessonId(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100"
                >
                  {scopedLessons.length === 0 ? (
                    <option value="">ยังไม่มีบทเรียนในระดับชั้นของคุณ</option>
                  ) : (
                    scopedLessons.map((l) => (
                      <option key={l.id} value={l.id}>
                        [{l.gradeLabel}] {l.title}
                      </option>
                    ))
                  )}
                </select>
                {hasSubmittedQuestion && questionErrors.lesson && (
                  <p className="text-xs text-rose-600 mt-1">{questionErrors.lesson}</p>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">ข้อความคำถาม</label>
                <textarea
                  ref={questionTextInputRef}
                  rows={2}
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  placeholder="เช่น 15 × 4 เท่ากับเท่าไร?"
                  className={`w-full mt-1 px-3 py-2.5 rounded-xl border text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                    hasSubmittedQuestion && questionErrors.questionText
                      ? 'border-rose-400 bg-rose-50/40'
                      : 'border-slate-300 bg-white'
                  }`}
                />
                {hasSubmittedQuestion && questionErrors.questionText && (
                  <p className="text-xs text-rose-600 mt-1">{questionErrors.questionText}</p>
                )}
              </div>
            </div>

            {/* Section 2: Answer Type & Options */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-3">
              <div className="text-xs font-bold text-slate-800">2. รูปแบบคำตอบ &amp; ตัวเลือก</div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setQType('numeric')}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    qType === 'numeric'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  กรอกตัวเลข
                </button>
                <button
                  type="button"
                  onClick={() => setQType('multiple_choice')}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    qType === 'multiple_choice'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  ปรนัย
                </button>
                <button
                  type="button"
                  onClick={() => setQType('matching')}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    qType === 'matching'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  จับคู่
                </button>
                <button
                  type="button"
                  onClick={() => setQType('written')}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    qType === 'written'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  แสดงวิธีทำ
                </button>
              </div>

              {/* Optional Image Attachment & KaTeX Hint */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-slate-500">
                  พิมพ์สมการด้วย LaTeX ได้ เช่น <code className="bg-white px-1 rounded border">$x^2 + 1 = 5$</code> หรือ <code className="bg-white px-1 rounded border">$$\frac&#123;1&#125;&#123;2&#125;$$</code>
                </p>
                <label className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  {isUploadingImage ? 'กำลังอัปโหลด...' : qImageUrl ? 'เปลี่ยนรูปประกอบ' : 'แนบรูปโจทย์'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    disabled={isUploadingImage || !effectiveTargetLessonId}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !effectiveTargetLessonId) return;
                      setIsUploadingImage(true);
                      setExerciseFeedback(null);
                      try {
                        const uploaded = await uploadExerciseImage({
                          file,
                          schoolId: db.school.id,
                          lessonId: effectiveTargetLessonId,
                          isSupabaseMode,
                        });
                        setQImageUrl(uploaded.imageUrl);
                        setQImagePath(uploaded.imagePath);
                      } catch (err) {
                        setExerciseFeedback({ type: 'err', text: err instanceof Error ? err.message : 'อัปโหลดรูปไม่สำเร็จ' });
                      } finally {
                        setIsUploadingImage(false);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
              </div>
              {qImageUrl && (
                <div className="flex items-center gap-3 p-2 rounded-xl bg-white border border-slate-200">
                  <img src={qImageUrl} alt="ตัวอย่างรูปประกอบ" className="h-16 w-16 object-cover rounded-lg border" />
                  <button
                    type="button"
                    onClick={() => {
                      setQImageUrl(undefined);
                      setQImagePath(undefined);
                    }}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    ลบรูปประกอบ
                  </button>
                </div>
              )}

              {qType === 'matching' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    รายการจับคู่ (บรรทัดละ 1 คู่ คั่นฝั่งซ้ายและขวาด้วยเครื่องหมาย =)
                  </label>
                  <textarea
                    rows={3}
                    value={qMatchingText}
                    onChange={(e) => setQMatchingText(e.target.value)}
                    placeholder={'2 + 3 = 5\n9 - 4 = 5'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
                  />
                  {hasSubmittedQuestion && questionErrors.options && (
                    <p className="text-xs text-rose-600">{questionErrors.options}</p>
                  )}
                </div>
              )}

              {qType === 'written' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    แนวทางการให้คะแนน (Rubric — แสดงให้นักเรียนเห็นเพื่อเขียนวิธีทำครบ)
                  </label>
                  <input
                    value={qRubricHint}
                    onChange={(e) => setQRubricHint(e.target.value)}
                    placeholder="เช่น แสดงวิธีแยกตัวประกอบ 5 คะแนน และคำตอบสุดท้าย 5 คะแนน"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
              )}

              {qType === 'multiple_choice' && (
                <div className="space-y-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-700">
                      ตัวเลือก (คั่นด้วยลูกน้ำ ,)
                    </label>
                    <input
                      value={qOptions}
                      onChange={(e) => setQOptions(e.target.value)}
                      placeholder="เช่น 10, 20, 30, 40"
                      className={`w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border text-sm bg-white ${
                        hasSubmittedQuestion && questionErrors.options
                          ? 'border-rose-400 bg-rose-50/40'
                          : 'border-slate-300'
                      }`}
                    />
                    {hasSubmittedQuestion && questionErrors.options && (
                      <p className="text-xs text-rose-600 mt-1">{questionErrors.options}</p>
                    )}
                  </div>

                  {parsedOptions.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-500">
                        คลิกเลือกตัวเลือกเพื่อตั้งเป็นเฉลย:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {parsedOptions.map((opt, idx) => {
                          const isSelected = qCorrect.trim() === opt;
                          return (
                            <button
                              key={`${opt}-${idx}`}
                              type="button"
                              onClick={() => setQCorrect(opt)}
                              className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                                isSelected
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                              }`}
                            >
                              {isSelected ? '✓ ' : ''}
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Section 3: Correct Answer, Tolerance & Points */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-3">
              <div className="text-xs font-bold text-slate-800">
                3. เฉลย {qType === 'numeric' ? 'ค่าคลาดเคลื่อน ' : ''}และคะแนน
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className={qType === 'numeric' ? '' : 'sm:col-span-2'}>
                  <label className="text-xs font-semibold text-slate-700">เฉลยที่ถูกต้อง</label>
                  <input
                    value={qCorrect}
                    onChange={(e) => setQCorrect(e.target.value)}
                    placeholder={qType === 'numeric' ? 'เช่น 60' : 'ระบุคำตอบที่ตรงกับตัวเลือก'}
                    className={`w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border text-sm bg-white ${
                      hasSubmittedQuestion && questionErrors.correctAnswer
                        ? 'border-rose-400 bg-rose-50/40'
                        : 'border-slate-300'
                    }`}
                  />
                  {hasSubmittedQuestion && questionErrors.correctAnswer && (
                    <p className="text-xs text-rose-600 mt-1">{questionErrors.correctAnswer}</p>
                  )}
                </div>

                {qType === 'numeric' && (
                  <div>
                    <label className="text-xs font-semibold text-slate-700">คลาดเคลื่อน (±)</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={qTolerance}
                      onChange={(e) => setQTolerance(e.target.value)}
                      className={`w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border text-sm bg-white ${
                        hasSubmittedQuestion && questionErrors.tolerance
                          ? 'border-rose-400 bg-rose-50/40'
                          : 'border-slate-300'
                      }`}
                    />
                    {hasSubmittedQuestion && questionErrors.tolerance && (
                      <p className="text-xs text-rose-600 mt-1">{questionErrors.tolerance}</p>
                    )}
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-slate-700">คะแนน</label>
                  <input
                    type="number"
                    min={1}
                    value={qPoints}
                    onChange={(e) => setQPoints(e.target.value)}
                    className={`w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border text-sm bg-white ${
                      hasSubmittedQuestion && questionErrors.points
                        ? 'border-rose-400 bg-rose-50/40'
                        : 'border-slate-300'
                    }`}
                  />
                  {hasSubmittedQuestion && questionErrors.points && (
                    <p className="text-xs text-rose-600 mt-1">{questionErrors.points}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Section 4: Explanation */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">4. คำอธิบายเฉลย</label>
                <span className="text-[11px] text-slate-400">กด Enter เพื่อขึ้นบรรทัดใหม่ได้</span>
              </div>
              <textarea
                rows={3}
                value={qExplain}
                onChange={(e) => setQExplain(e.target.value)}
                placeholder={
                  'ตัวอย่าง:\nขั้นที่ 1: หา 15% ของ 1,200 = (15 / 100) × 1,200\nขั้นที่ 2: จะได้ 180 บาท'
                }
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {/* Live Preview Panel */}
            {showLivePreview && (
              <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                    ตัวอย่างการแสดงผลฝั่งนักเรียน (Live Preview)
                  </span>
                  <Badge variant="primary" size="sm">
                    {Number(qPoints) > 0 ? Number(qPoints) : 10} คะแนน
                  </Badge>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                  <div className="text-[11px] text-slate-500 font-medium">
                    {selectedLessonForEditor
                      ? `${selectedLessonForEditor.gradeLabel} • ${selectedLessonForEditor.title}`
                      : 'ยังไม่ได้เลือกบทเรียน'}
                  </div>
                  <div className="text-sm font-bold text-slate-900 break-words">
                    {qText.trim() || 'ข้อความคำถามจะปรากฏที่นี่...'}
                  </div>

                  {qType === 'multiple_choice' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {parsedOptions.length === 0 ? (
                        <div className="text-xs text-slate-400 italic">ยังไม่มีตัวเลือก</div>
                      ) : (
                        parsedOptions.map((opt, i) => {
                          const isAnswer = qCorrect.trim() === opt && opt !== '';
                          return (
                            <div
                              key={`${opt}-preview-${i}`}
                              className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-between ${
                                isAnswer
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="truncate">{opt}</span>
                              {isAnswer && (
                                <Badge variant="success" size="sm">
                                  เฉลย
                                </Badge>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400">
                        ช่องให้นักเรียนพิมพ์คำตอบตัวเลข...
                      </div>
                      <div className="text-[11px] text-slate-600">
                        เฉลย:{' '}
                        <span className="font-bold text-emerald-700">
                          {qCorrect.trim() || '-'}
                        </span>
                        {Number(qTolerance) > 0 ? ` (ยอมรับคลาดเคลื่อน ±${qTolerance})` : ''}
                      </div>
                    </div>
                  )}

                  <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 whitespace-pre-line">
                    <span className="font-semibold text-slate-700">คำอธิบายเฉลย: </span>
                    <MathText text={qExplain.trim() || 'ตรวจสอบวิธีทำตามสูตรในบทเรียน'} />
                  </div>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              {editingExerciseId && (
                <Button type="button" variant="outline" onClick={resetExerciseForm}>
                  ยกเลิก
                </Button>
              )}
              <Button
                type="submit"
                variant={editingExerciseId ? 'primary' : 'secondary'}
                fullWidth
                loading={isSavingExercise}
                disabled={isSavingExercise}
              >
                {isSavingExercise
                  ? 'กำลังบันทึก...'
                  : editingExerciseId
                    ? 'บันทึกการแก้ไขคำถาม'
                    : 'เพิ่มข้อสอบนี้'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {tab === 'grading' && (
        <TeacherGradingQueue
          db={db}
          scopedLessons={scopedLessons}
          allowedClassroomIds={yearAssignment.assignedClassroomIds}
          onGradeWrittenAnswer={onGradeWrittenAnswer}
        />
      )}

      {tab === 'reports' && (
        <ReportsPanel
          db={db}
          lessons={scopedLessons}
          students={db.students.filter((s) =>
            yearAssignment.assignedClassroomIds.includes(s.classroomId)
          )}
          scopeLabel={`ปี ${activeYear?.yearLabel ?? '-'}`}
        />
      )}

      {tab === 'pin_requests' && (
        <PinResetRequestsPanel
          isSupabaseMode={isSupabaseMode}
          onListRequests={onListPinResetRequests}
          onApprove={onApprovePinResetRequest}
          onReject={onRejectPinResetRequest}
        />
      )}

      {tab === 'create' && (
        <Card padding="lg" className="max-w-2xl">
          <form onSubmit={handleCreateLesson} className="space-y-4">
            <CardHeader>
              <CardTitle>สร้างบทเรียนใหม่ (จำกัดตามระดับชั้นที่รับผิดชอบ)</CardTitle>
              <CardDescription>
                บทเรียนที่สร้างจะแสดงให้นักเรียนในห้องเรียนเป้าหมายของปีการศึกษา{' '}
                {activeYear?.yearLabel ?? '-'}
              </CardDescription>
            </CardHeader>

            {assignedGrades.length === 0 ? (
              <AlertBanner
                variant="warning"
                title="คุณยังไม่ได้รับมอบหมายระดับชั้นจาก Admin"
                description="กรุณาติดต่อผู้ดูแลระบบเพื่อกำหนดระดับชั้นและห้องเรียนที่รับผิดชอบก่อนสร้างบทเรียน"
              />
            ) : (
              <CardContent className="space-y-4">
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700">
                      ระดับชั้น (ตามสิทธิ์)
                    </label>
                    <select
                      value={lesGradeId}
                      onChange={(e) => {
                        setLesGradeId(e.target.value);
                        setTargetClassroomIds([]);
                      }}
                      className="w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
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
                      className="w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700">บทที่</label>
                    <input
                      type="number"
                      min={1}
                      value={lesChapter}
                      onChange={(e) => setLesChapter(e.target.value)}
                      className="w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">ชื่อบทเรียน</label>
                  <input
                    value={lesTitle}
                    onChange={(e) => setLesTitle(e.target.value)}
                    placeholder="เช่น เศษส่วนเบื้องต้น"
                    className="w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">คำอธิบายสั้นๆ</label>
                  <input
                    value={lesDesc}
                    onChange={(e) => setLesDesc(e.target.value)}
                    className="w-full min-h-[44px] mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">เนื้อหาบทเรียน</label>
                  <textarea
                    rows={4}
                    value={lesContent}
                    onChange={(e) => setLesContent(e.target.value)}
                    className="w-full mt-1 px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                {/* Target Classroom Selector */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="text-xs font-bold text-slate-800">
                    กำหนดห้องเรียนเป้าหมาย (ปีการศึกษา {activeYear?.yearLabel})
                  </div>
                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 min-h-[36px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={publishAllInGrade}
                      onChange={(e) => setPublishAllInGrade(e.target.checked)}
                      className="w-4 h-4 rounded"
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
                            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                              checked
                                ? 'bg-blue-700 text-white border-blue-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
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
                        ? classroomsInSelectedGrade.map((c) => c.roomName).join(', ') ||
                          'ทุกห้องในชั้นนี้'
                        : targetClassroomIds
                            .map((id) => classroomsInSelectedGrade.find((c) => c.id === id)?.roomName)
                            .filter(Boolean)
                            .join(', ') || 'ยังไม่ได้เลือกห้อง'}
                    </span>
                  </div>
                </div>

                <TeacherScheduleFields value={lesSchedule} onChange={setLesSchedule} />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <select
                    aria-label="นโยบายการเปิดเผยเฉลย"
                    value={lesExplanationPolicy}
                    onChange={(e) => setLesExplanationPolicy(e.target.value as ExplanationPolicy)}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                  >
                    <option value="answer_and_explanation">การเปิดเผย: แสดงเฉลย + คำอธิบาย</option>
                    <option value="answer_only">การเปิดเผย: แสดงเฉพาะเฉลย</option>
                    <option value="hidden">การเปิดเผย: ซ่อนเฉลย</option>
                  </select>
                  <select
                    aria-label="สถานะบทเรียน"
                    value={lesStatus}
                    onChange={(e) => setLesStatus(e.target.value as LessonStatus)}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                  >
                    <option value="published">สถานะ: เผยแพร่ทันที</option>
                    <option value="draft">สถานะ: ฉบับร่าง</option>
                  </select>
                </div>

                <Button type="submit" variant="primary" size="lg" fullWidth>
                  บันทึกบทเรียน
                </Button>
              </CardContent>
            )}
          </form>
        </Card>
      )}

      <Modal
        open={Boolean(editingScheduleLessonId)}
        onClose={() => setEditingScheduleLessonId(null)}
        title="ตั้งค่าประเภท & ระยะเวลาส่งงาน"
        description={
          editingScheduleLessonId
            ? db.lessons.find((l) => l.id === editingScheduleLessonId)?.title
            : undefined
        }
        size="lg"
        footer={
          <div className="flex gap-2 w-full">
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() => setEditingScheduleLessonId(null)}
            >
              ยกเลิก
            </Button>
            <Button
              type="button"
              variant="primary"
              fullWidth
              onClick={() => {
                if (!editingScheduleLessonId) return;
                const res = onUpdateLessonSchedule(
                  editingScheduleLessonId,
                  buildScheduleInputFromState(editingScheduleState)
                );
                if (!res.ok) {
                  setFeedback({ type: 'err', text: res.error ?? 'บันทึกกำหนดเวลาไม่สำเร็จ' });
                } else {
                  setFeedback({ type: 'ok', text: 'อัปเดตกำหนดเวลาเรียบร้อยแล้ว!' });
                }
                setEditingScheduleLessonId(null);
              }}
            >
              บันทึกกำหนดเวลา
            </Button>
          </div>
        }
      >
        <TeacherScheduleFields value={editingScheduleState} onChange={setEditingScheduleState} />
      </Modal>

      <Modal
        open={Boolean(pendingDeleteExercise)}
        onClose={() => setPendingDeleteExercise(null)}
        title="ยืนยันการลบคำถาม?"
        description="การลบคำถามจะมีผลทันทีสำหรับแบบทดสอบใหม่"
        size="md"
        footer={
          <div className="flex gap-2 w-full">
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() => setPendingDeleteExercise(null)}
            >
              ยกเลิก
            </Button>
            <Button
              type="button"
              variant="danger"
              fullWidth
              onClick={() => {
                if (!pendingDeleteExercise) return;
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
            >
              ยืนยันลบคำถาม
            </Button>
          </div>
        }
      >
        {pendingDeleteExercise && (
          <div className="space-y-3">
            <p className="text-sm text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200 break-words">
              {pendingDeleteExercise.exercise.questionText}
            </p>
            {lessonHasSubmittedHistory(pendingDeleteExercise.lessonId) && (
              <AlertBanner
                variant="warning"
                title="บทเรียนนี้มีประวัติการทำข้อสอบของนักเรียนอยู่แล้ว"
                description="การลบคำถามจะไม่ลบคะแนนหรือประวัติย้อนหลังเดิมของนักเรียน"
              />
            )}
          </div>
        )}
      </Modal>
    </AppShell>
  );
};
