import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  FileBarChart2,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  Plus,
  RotateCcw,
  School,
  Search,
  Database,
  Settings,
  ShieldCheck,
  Clock3,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  BackupArtifact,
  createExcelBackupBuffer,
  executeExcelRestore,
  previewExcelRestore,
  RestorePreviewResult,
} from '../services/excelBackupService';
import {
  filterGradesByCategory,
  getTeacherAssignmentForYear,
} from '../services/gradeClassroomService';
import { exportReportToExcel } from '../services/reportExportService';
import { ActionResult, ClassroomActionResult } from '../store/useAppStore';
import {
  AppDatabase,
  Classroom,
  ExplanationPolicy,
  GradeCategory,
  GradeLevel,
  LessonStatus,
  StudentStatus,
  UserProfile,
} from '../types';
import { AppShell } from './AppShell';

interface AdminViewProps {
  db: AppDatabase;
  admin: UserProfile;
  modeLabel: string;
  selectedAcademicYearId: string;
  onSelectAcademicYear: (yearId: string) => void;
  onUpdateSchoolName: (name: string) => void;
  onAddAcademicYear: (yearLabel: string) => ActionResult;
  onSetActiveAcademicYear: (yearId: string) => void;
  onToggleArchiveAcademicYear: (yearId: string) => ActionResult;
  getAcademicYearImpact: (yearId: string) => {
    grades: number;
    classrooms: number;
    enrollments: number;
    lessons: number;
    scores: number;
  };
  onDeleteAcademicYearSafely: (yearId: string) => ActionResult;
  onAddGrade: (
    name: string,
    category: GradeCategory,
    academicYearId: string
  ) => ActionResult<GradeLevel>;
  onToggleGradeActive: (gradeId: string) => void;
  onAddClassroom: (params: {
    academicYearId: string;
    gradeId: string;
    roomNumber: number;
    joinCode: string;
  }) => ClassroomActionResult;
  onUpdateClassroom: (params: {
    classroomId: string;
    academicYearId: string;
    gradeId: string;
    roomNumber: number;
    joinCode: string;
  }) => ClassroomActionResult;
  onToggleClassroomActive: (classroomId: string) => void;
  onAddTeacher: (
    fullName: string,
    assignedGradeIds: string[],
    assignedClassroomIds: string[]
  ) => void;
  onUpdateTeacherAssignments: (
    teacherId: string,
    academicYearId: string,
    assignedGradeIds: string[],
    assignedClassroomIds: string[]
  ) => void;
  onUpdateLessonStatus: (lessonId: string, status: LessonStatus) => ActionResult;
  onUpdateLessonExplanationPolicy: (lessonId: string, policy: ExplanationPolicy) => void;
  onTransferOrUpdateStudent: (
    studentId: string,
    updates: { classroomId?: string; status?: StudentStatus; academicYearId?: string }
  ) => void;
  onApplyRestoredDatabase: (restoredDb: AppDatabase) => ActionResult;
  onResetDemo: () => void;
  onLogout: () => void;
}

type AdminTab =
  | 'overview'
  | 'structure'
  | 'people'
  | 'learning'
  | 'assessment'
  | 'reports'
  | 'backup'
  | 'settings';

const ADMIN_TAB_LABELS: Record<AdminTab, string> = {
  overview: 'ภาพรวมระบบ',
  structure: 'โครงสร้างการศึกษา',
  people: 'บุคลากรและนักเรียน',
  learning: 'การจัดการเรียนรู้',
  assessment: 'การประเมินผล',
  reports: 'รายงาน',
  backup: 'สำรองและกู้คืนข้อมูล',
  settings: 'ตั้งค่าระบบ',
};

export const AdminView: React.FC<AdminViewProps> = ({
  db,
  admin,
  modeLabel,
  selectedAcademicYearId,
  onSelectAcademicYear,
  onUpdateSchoolName,
  onAddAcademicYear,
  onSetActiveAcademicYear,
  onToggleArchiveAcademicYear,
  getAcademicYearImpact,
  onDeleteAcademicYearSafely,
  onAddGrade,
  onToggleGradeActive,
  onAddClassroom,
  onUpdateClassroom,
  onToggleClassroomActive,
  onAddTeacher,
  onUpdateTeacherAssignments,
  onUpdateLessonStatus,
  onUpdateLessonExplanationPolicy,
  onTransferOrUpdateStudent,
  onApplyRestoredDatabase,
  onResetDemo,
  onLogout,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [peopleSubTab, setPeopleSubTab] = useState<'students' | 'teachers'>('students');
  const [reportSubTab, setReportSubTab] = useState<'students' | 'classrooms' | 'quizzes'>('students');
  const [contextEduLevel, setContextEduLevel] = useState<'all' | GradeCategory>('all');
  const [assessmentClassroomId, setAssessmentClassroomId] = useState<string>('all');
  const [schoolName, setSchoolName] = useState(db.school.name);
  const [newYear, setNewYear] = useState('');
  const [selectedGradeCategory, setSelectedGradeCategory] = useState<GradeCategory>('primary');
  const [newGradeName, setNewGradeName] = useState('');
  const [gradeFeedback, setGradeFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const selectedYear =
    db.academicYears.find((y) => y.id === selectedAcademicYearId) ??
    db.academicYears.find((y) => y.isActive) ??
    db.academicYears[0];
  const isSelectedYearArchived = selectedYear?.status === 'archived';
  const activeYear = selectedYear;

  const yearGrades = db.grades.filter((g) => g.academicYearId === selectedYear?.id);
  const activeGrades = yearGrades.filter((g) => g.isActive);
  const filteredGrades = filterGradesByCategory(
    db.grades,
    selectedGradeCategory,
    selectedYear?.id
  );
  const yearClassrooms = db.classrooms.filter((c) => c.academicYearId === selectedYear?.id);
  const yearLessons = db.lessons.filter((l) => l.academicYearId === selectedYear?.id);

  const [roomYearId, setRoomYearId] = useState(selectedYear?.id ?? '');
  const [roomGradeId, setRoomGradeId] = useState(activeGrades[0]?.id ?? '');
  const [deleteYearTargetId, setDeleteYearTargetId] = useState<string | null>(null);
  const [yearFeedback, setYearFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [roomNumber, setRoomNumber] = useState('1');
  const [joinCode, setJoinCode] = useState('');
  const [isSavingClassroom, setIsSavingClassroom] = useState(false);
  const [classroomError, setClassroomError] = useState('');
  const [classroomSuccess, setClassroomSuccess] = useState('');
  const [duplicateModalClassroom, setDuplicateModalClassroom] = useState<Classroom | null>(null);
  const [highlightedClassroomId, setHighlightedClassroomId] = useState<string | null>(null);

  // Edit Classroom Modal state
  const [editingClassroom, setEditingClassroom] = useState<Classroom | null>(null);
  const [editYearId, setEditYearId] = useState('');
  const [editGradeId, setEditGradeId] = useState('');
  const [editRoomNumber, setEditRoomNumber] = useState('1');
  const [editJoinCode, setEditJoinCode] = useState('');
  const [editConfirmStep, setEditConfirmStep] = useState(false);
  const [editError, setEditError] = useState('');

  const selectedRoomYear = db.academicYears.find((y) => y.id === roomYearId);
  const selectedRoomGrade = db.grades.find((g) => g.id === roomGradeId);
  const parsedRoomNum = Number(roomNumber);
  const previewRoomName =
    selectedRoomGrade && Number.isInteger(parsedRoomNum) && parsedRoomNum >= 1
      ? `${selectedRoomGrade.name}/${parsedRoomNum}`
      : '-';

  const openEditClassroomModal = (cls: Classroom) => {
    setEditingClassroom(cls);
    setEditYearId(cls.academicYearId);
    setEditGradeId(cls.gradeId);
    setEditRoomNumber(String(cls.roomNumber));
    setEditJoinCode(cls.joinCode);
    setEditConfirmStep(false);
    setEditError('');
  };

  const handleAddClassroomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingClassroom) return;
    setClassroomError('');
    setClassroomSuccess('');

    if (!roomYearId) {
      setClassroomError('กรุณาเลือกปีการศึกษา');
      return;
    }
    if (!roomGradeId) {
      setClassroomError('กรุณาเลือกระดับชั้น');
      return;
    }
    if (!Number.isInteger(parsedRoomNum) || parsedRoomNum < 1) {
      setClassroomError('กรุณากรอกเลขห้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป');
      return;
    }
    if (!joinCode.trim()) {
      setClassroomError('กรุณากรอกรหัสเข้าห้องเรียน');
      return;
    }

    setIsSavingClassroom(true);
    const res = onAddClassroom({
      academicYearId: roomYearId,
      gradeId: roomGradeId,
      roomNumber: parsedRoomNum,
      joinCode: joinCode.trim(),
    });
    setIsSavingClassroom(false);

    if (!res.ok) {
      if (res.duplicateClassroom) {
        setDuplicateModalClassroom(res.duplicateClassroom);
        return;
      }
      setClassroomError(res.error ?? 'ไม่สามารถเพิ่มห้องเรียนได้');
      return;
    }

    setClassroomSuccess(
      `เพิ่มห้องเรียน ${res.data?.roomName} (รหัส: ${res.data?.joinCode}) เรียบร้อยแล้ว`
    );
    setHighlightedClassroomId(res.data?.id ?? null);
    setJoinCode('');
  };

  const [teacherName, setTeacherName] = useState('');
  const [stuSearch, setStuSearch] = useState('');
  const [stuGradeFilter, setStuGradeFilter] = useState('all');
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Excel (.xlsx) Backup & Restore state
  const [backupYearId, setBackupYearId] = useState(activeYear?.id ?? '');
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [pendingBackupType, setPendingBackupType] = useState<'full' | 'academic_year' | null>(null);
  const [backupHistory, setBackupHistory] = useState<BackupArtifact[]>([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      action: string;
      actor: string;
      status: 'success' | 'failed';
      detail: string;
      timestamp: string;
    }>
  >([]);
  const [restorePreview, setRestorePreview] = useState<RestorePreviewResult | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);

  const downloadExcelArtifact = (artifact: BackupArtifact) => {
    const blob = new Blob([artifact.buffer.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = artifact.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunBackup = async (backupType: 'full' | 'academic_year') => {
    if (isCreatingBackup) return;
    setIsCreatingBackup(true);
    setBackupFeedback(null);
    try {
      const artifact = await createExcelBackupBuffer({
        db,
        backupType,
        academicYearId: backupType === 'academic_year' ? backupYearId : undefined,
      });
      setBackupHistory((prev) => [artifact, ...prev]);
      setAuditLogs((prev) => [
        {
          id: `aud-${Date.now()}`,
          action: backupType === 'full' ? 'สร้าง Full Backup (.xlsx)' : 'สร้าง Academic Year Backup (.xlsx)',
          actor: admin.id,
          status: 'success',
          detail: `${artifact.filename} (${artifact.totalRecords} รายการ)`,
          timestamp: artifact.createdAtIso,
        },
        ...prev,
      ]);
      setBackupFeedback({
        type: 'ok',
        text: `สร้างไฟล์ ${artifact.filename} สำเร็จ (${artifact.totalRecords} รายการ) พร้อมดาวน์โหลดแล้ว`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ Backup ได้';
      setBackupFeedback({ type: 'err', text: msg });
      setAuditLogs((prev) => [
        {
          id: `aud-${Date.now()}`,
          action: 'สร้าง Backup (.xlsx)',
          actor: admin.id,
          status: 'failed',
          detail: msg,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleSelectRestoreBytes = async (bytes: Uint8Array, fileName: string) => {
    setBackupFeedback(null);
    setRestoreFileName(fileName);
    const preview = await previewExcelRestore({
      fileBytes: bytes,
      fileName,
      currentDb: db,
    });
    setRestorePreview(preview);
    setAuditLogs((prev) => [
      {
        id: `aud-${Date.now()}`,
        action: 'ตรวจสอบและ Preview ไฟล์ Restore',
        actor: admin.id,
        status: preview.valid ? 'success' : 'failed',
        detail: preview.valid
          ? `${fileName} — เพิ่ม ${preview.counts.toInsert}, อัปเดต ${preview.counts.toUpdate}, ข้าม ${preview.counts.skipped}, ขัดแย้ง ${preview.counts.conflicts}`
          : `${fileName} — ${preview.error ?? 'ไฟล์ไม่ถูกต้อง'}`,
        timestamp: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview || !restorePreview.valid || isRestoring) return;
    setIsRestoring(true);
    setBackupFeedback(null);
    try {
      const res = await executeExcelRestore({
        currentDb: db,
        preview: restorePreview,
      });
      if (!res.ok || !res.restoredDb || !res.safetyBackup) {
        setBackupFeedback({ type: 'err', text: res.error ?? 'Restore ล้มเหลว' });
        return;
      }

      const applyRes = onApplyRestoredDatabase(res.restoredDb);
      if (!applyRes.ok) {
        setBackupFeedback({ type: 'err', text: applyRes.error ?? 'ไม่สามารถบันทึกข้อมูลที่ Restore ได้' });
        return;
      }

      setBackupHistory((prev) => [res.safetyBackup!, ...prev]);
      setAuditLogs((prev) => [
        {
          id: `aud-${Date.now()}`,
          action: 'กู้คืนข้อมูล (Merge/Upsert + Safety Backup)',
          actor: admin.id,
          status: 'success',
          detail: `Safety Backup: ${res.safetyBackup!.filename} | จากไฟล์: ${restoreFileName}`,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      setBackupFeedback({
        type: 'ok',
        text: `กู้คืนข้อมูลสำเร็จ และสร้าง Safety Backup (${res.safetyBackup.filename}) ไว้ให้แล้ว`,
      });
      setRestorePreview(null);
      setRestoreFileName('');
    } finally {
      setIsRestoring(false);
    }
  };

  const yearEnrollments = db.studentEnrollments.filter(
    (e) => e.academicYearId === selectedYear?.id
  );

  const filteredStudents = db.students
    .map((s) => {
      const enr = yearEnrollments.find((e) => e.studentId === s.id);
      return enr ? { student: s, enrollment: enr } : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .filter(({ student, enrollment }) => {
      if (stuGradeFilter !== 'all' && enrollment.gradeId !== stuGradeFilter) return false;
      if (!stuSearch.trim()) return true;
      const q = stuSearch.trim().toLowerCase();
      return (
        student.firstName.toLowerCase().includes(q) ||
        student.lastName.toLowerCase().includes(q) ||
        student.studentCode.toLowerCase().includes(q)
      );
    });

  const handleSelectYear = (yearId: string) => {
    onSelectAcademicYear(yearId);
    setRoomYearId(yearId);
    const nextActiveGrades = db.grades.filter(
      (g) => g.academicYearId === yearId && g.isActive
    );
    setRoomGradeId(nextActiveGrades[0]?.id ?? '');
    setStuGradeFilter('all');
    setClassroomError('');
    setClassroomSuccess('');
    setGradeFeedback(null);
  };

  return (
    <AppShell
      schoolName={db.school.name}
      userName={admin.fullName}
      userSubtitle={`ปีการศึกษา ${selectedYear?.yearLabel ?? '-'} • ผู้ดูแลระบบ`}
      modeLabel={modeLabel}
      accentColor="indigo"
      activeNavId={tab}
      onSelectNav={(id) => setTab(id as AdminTab)}
      onLogout={onLogout}
      headerRight={
        <div className="flex items-center gap-2">
          <select
            value={selectedYear?.id ?? ''}
            onChange={(e) => handleSelectYear(e.target.value)}
            aria-label="เลือกปีการศึกษา"
            className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
          >
            {db.academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                ปีการศึกษา {y.yearLabel}
                {y.isActive ? ' (ปีหลัก)' : ''}
                {y.status === 'archived' ? ' [Archived]' : ''}
              </option>
            ))}
          </select>
        </div>
      }
      navItems={[
        { id: 'overview', label: 'ภาพรวมระบบ', icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'structure', label: 'โครงสร้างการศึกษา', icon: <Building2 className="w-4 h-4" /> },
        { id: 'people', label: 'บุคลากรและนักเรียน', icon: <Users className="w-4 h-4" /> },
        { id: 'learning', label: 'การจัดการเรียนรู้', icon: <BookOpen className="w-4 h-4" /> },
        { id: 'assessment', label: 'การประเมินผล', icon: <ClipboardCheck className="w-4 h-4" /> },
        { id: 'reports', label: 'รายงาน', icon: <FileBarChart2 className="w-4 h-4" /> },
        { id: 'backup', label: 'สำรองและกู้คืน', icon: <Database className="w-4 h-4" /> },
        { id: 'settings', label: 'ตั้งค่าระบบ', icon: <Settings className="w-4 h-4" /> },
      ]}
    >
      {/* Breadcrumb & Global Context Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div>
          Admin / <span className="font-semibold text-slate-800">{ADMIN_TAB_LABELS[tab]}</span> •{' '}
          <span className="text-indigo-700 font-semibold">
            ปีการศึกษา {selectedYear?.yearLabel ?? '-'}
          </span>
        </div>
        {tab === 'assessment' && (
          <select
            value={contextEduLevel}
            onChange={(e) => {
              setContextEduLevel(e.target.value as 'all' | GradeCategory);
              setAssessmentClassroomId('all');
            }}
            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700"
          >
            <option value="all">ทุกระดับการศึกษา</option>
            <option value="kindergarten">อนุบาล (Kindergarten)</option>
            <option value="primary">ประถมศึกษา (Primary)</option>
            <option value="secondary">มัธยมศึกษา (Secondary)</option>
          </select>
        )}
      </div>

      {isSelectedYearArchived && (
        <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            ปีการศึกษา {selectedYear?.yearLabel} ถูก Archive แล้ว — สามารถดูข้อมูลย้อนหลังได้ แต่ไม่สามารถเพิ่มหรือแก้ไขข้อมูลในหน้านี้ได้
          </span>
        </div>
      )}

      {/* 1. OVERVIEW TAB */}
      {tab === 'overview' && (() => {
        const yearAttempts = db.quizAttempts.filter((a) => a.academicYearId === selectedYear?.id);
        const yearScores = db.scores.filter((s) => s.academicYearId === selectedYear?.id);
        const totalQuestions = yearLessons.reduce((s, l) => s + l.exercises.length, 0);
        const eduCounts = {
          kindergarten: yearEnrollments.filter(
            (e) => yearGrades.find((g) => g.id === e.gradeId)?.category === 'kindergarten'
          ).length,
          primary: yearEnrollments.filter(
            (e) => yearGrades.find((g) => g.id === e.gradeId)?.category === 'primary'
          ).length,
          secondary: yearEnrollments.filter(
            (e) => yearGrades.find((g) => g.id === e.gradeId)?.category === 'secondary'
          ).length,
        };
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { label: 'นักเรียนในปีนี้', value: yearEnrollments.length },
                { label: 'ครูทั้งหมด', value: db.teachers.length },
                { label: 'ห้องเรียน', value: yearClassrooms.length },
                { label: 'บทเรียน', value: yearLessons.length },
                { label: 'คลังข้อสอบ (ข้อ)', value: totalQuestions },
              ].map((kpi) => (
                <div key={kpi.label} className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
                  <div className="text-xs text-slate-500">{kpi.label}</div>
                  <div className="text-2xl font-bold text-slate-900 font-mono mt-1">{kpi.value}</div>
                </div>
              ))}
            </div>

            <div className="grid md:grid-cols-2 gap-5">
              <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-indigo-700" /> สัดส่วนนักเรียนตามระดับการศึกษา (ปี{' '}
                  {selectedYear?.yearLabel})
                </h2>
                <div className="space-y-2.5 text-sm">
                  <div className="flex justify-between p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                    <span className="font-semibold text-amber-900">อนุบาล (Kindergarten)</span>
                    <span className="font-bold font-mono">{eduCounts.kindergarten} คน</span>
                  </div>
                  <div className="flex justify-between p-3 rounded-xl bg-sky-50/70 border border-sky-200">
                    <span className="font-semibold text-sky-900">ประถมศึกษา (Primary)</span>
                    <span className="font-bold font-mono">{eduCounts.primary} คน</span>
                  </div>
                  <div className="flex justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="font-semibold text-slate-900">มัธยมศึกษา (Secondary)</span>
                    <span className="font-bold font-mono">{eduCounts.secondary} คน</span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3">
                <h2 className="text-base font-bold text-slate-900">สถิติการประเมินผลล่าสุด</h2>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500">ครั้งที่ทำแบบทดสอบ</div>
                    <div className="text-xl font-bold font-mono mt-0.5">{yearAttempts.length}</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500">บันทึกคะแนนรายบท</div>
                    <div className="text-xl font-bold font-mono mt-0.5">{yearScores.length}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {tab === 'structure' && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 gap-5">
            {/* School Name */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <School className="w-5 h-5 text-indigo-700" /> ข้อมูลโรงเรียน
              </h2>
              <input
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <button
                onClick={() => onUpdateSchoolName(schoolName)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                บันทึกชื่อโรงเรียน
              </button>
            </div>

            {/* Academic Years */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-700" /> ปีการศึกษา (ตั้งปีหลัก / Archive / ลบ)
              </h2>
              <div className="space-y-2">
                {db.academicYears.map((y) => (
                  <div
                    key={y.id}
                    className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                      y.id === selectedYear?.id
                        ? 'border-indigo-300 bg-indigo-50/50'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectYear(y.id)}
                      className="font-bold text-slate-900 text-left"
                    >
                      ปี {y.yearLabel}{' '}
                      {y.isActive && (
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                          ปีหลัก
                        </span>
                      )}
                      {y.status === 'archived' && (
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                          Archived
                        </span>
                      )}
                    </button>
                    <div className="flex gap-1.5">
                      {!y.isActive && y.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => onSetActiveAcademicYear(y.id)}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-semibold text-slate-700"
                        >
                          ตั้งเป็นปีหลัก
                        </button>
                      )}
                      {!y.isActive && (
                        <button
                          type="button"
                          onClick={() => {
                            const res = onToggleArchiveAcademicYear(y.id);
                            if (!res.ok) setYearFeedback({ type: 'err', text: res.error ?? 'ดำเนินการไม่สำเร็จ' });
                          }}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-semibold text-slate-700"
                        >
                          {y.status === 'archived' ? 'กู้คืน' : 'Archive'}
                        </button>
                      )}
                      {!y.isActive && (
                        <button
                          type="button"
                          onClick={() => setDeleteYearTargetId(y.id)}
                          className="px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 font-semibold text-rose-700"
                        >
                          ลบ
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {yearFeedback && (
                <p className="text-xs font-medium text-rose-600">{yearFeedback.text}</p>
              )}
              <div className="flex gap-2">
                <input
                  value={newYear}
                  onChange={(e) => {
                    setNewYear(e.target.value);
                    setYearFeedback(null);
                  }}
                  placeholder="เพิ่มปีการศึกษา เช่น 2570"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newYear.trim()) return;
                    const res = onAddAcademicYear(newYear);
                    if (!res.ok) {
                      setYearFeedback({ type: 'err', text: res.error ?? 'เพิ่มปีการศึกษาไม่สำเร็จ' });
                      return;
                    }
                    setNewYear('');
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-700 text-white text-xs font-semibold"
                >
                  เพิ่ม
                </button>
              </div>
            </div>

            {/* Dynamic Grades with Category Filter (อนุบาล / ประถม / มัธยม) */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-indigo-700" /> ระดับชั้น (เปิด/ปิด หรือเพิ่มได้)
                </h2>
              </div>

              {/* Category Filter Tabs */}
              <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                {[
                  { id: 'kindergarten' as const, label: 'อนุบาล' },
                  { id: 'primary' as const, label: 'ประถมศึกษา' },
                  { id: 'secondary' as const, label: 'มัธยมศึกษา' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedGradeCategory(cat.id);
                      setGradeFeedback(null);
                    }}
                    className={`flex-1 py-1.5 rounded-lg transition ${
                      selectedGradeCategory === cat.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Filtered Grades List */}
              {filteredGrades.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  ยังไม่มีระดับชั้นในประเภทนี้ สามารถเพิ่มได้ด้านล่าง
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {filteredGrades.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => onToggleGradeActive(g.id)}
                      title="คลิกเพื่อเปิด/ปิดการใช้งานระดับชั้นนี้"
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        g.isActive
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                      }`}
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Add Grade in Active Category */}
              <div className="flex gap-2">
                <input
                  value={newGradeName}
                  onChange={(e) => {
                    setNewGradeName(e.target.value);
                    setGradeFeedback(null);
                  }}
                  placeholder={
                    selectedGradeCategory === 'kindergarten'
                      ? 'เช่น อ.1, อ.2'
                      : selectedGradeCategory === 'primary'
                        ? 'เช่น ป.1, ป.2'
                        : 'เช่น ม.2, ม.3'
                  }
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    setGradeFeedback(null);
                    const res = onAddGrade(
                      newGradeName,
                      selectedGradeCategory,
                      selectedYear?.id ?? ''
                    );
                    if (!res.ok) {
                      setGradeFeedback({ type: 'err', text: res.error ?? 'เพิ่มระดับชั้นไม่สำเร็จ' });
                      return;
                    }
                    setGradeFeedback({
                      type: 'ok',
                      text: `เพิ่มระดับชั้น ${res.data?.name} ในปี ${selectedYear?.yearLabel} เรียบร้อยแล้ว`,
                    });
                    setNewGradeName('');
                  }}
                  disabled={isSelectedYearArchived}
                  className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-40 text-white text-xs font-semibold shrink-0"
                >
                  เพิ่มชั้น
                </button>
              </div>

              {gradeFeedback && (
                <p
                  className={`text-xs font-medium ${
                    gradeFeedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {gradeFeedback.text}
                </p>
              )}
            </div>

            {/* Classrooms Creation Card with Summary Preview */}
            <form
              onSubmit={handleAddClassroomSubmit}
              className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3"
            >
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-700" /> เพิ่มห้องเรียน
              </h2>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ปีการศึกษา
                  </label>
                  <select
                    value={roomYearId}
                    onChange={(e) => {
                      setRoomYearId(e.target.value);
                      setClassroomError('');
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {db.academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        ปี {y.yearLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ระดับชั้น
                  </label>
                  <select
                    value={roomGradeId}
                    onChange={(e) => {
                      setRoomGradeId(e.target.value);
                      setClassroomError('');
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {activeGrades.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">เลขห้อง</label>
                  <input
                    type="number"
                    min={1}
                    value={roomNumber}
                    onChange={(e) => {
                      setRoomNumber(e.target.value);
                      setClassroomError('');
                    }}
                    placeholder="เช่น 1, 2"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    รหัสเข้าห้องเรียน
                  </label>
                  <input
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value);
                      setClassroomError('');
                    }}
                    placeholder="เช่น MATH-P5C"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase font-mono"
                  />
                </div>
              </div>

              {/* Live Summary Preview */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-0.5">
                <div className="font-bold text-slate-900">
                  กำลังสร้างห้องเรียน {previewRoomName} ปีการศึกษา{' '}
                  {selectedRoomYear?.yearLabel ?? '-'}
                </div>
                <div className="text-slate-600 font-mono">
                  รหัสเข้าห้องเรียน: {joinCode.trim().toUpperCase() || '-'}
                </div>
              </div>

              {classroomError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {classroomError}
                </div>
              )}

              {classroomSuccess && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{classroomSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSavingClassroom}
                className="px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {isSavingClassroom ? 'กำลังตรวจสอบและบันทึก...' : 'เพิ่มห้องเรียน'}
              </button>
            </form>
          </div>

          {/* Grouped Classroom List Table (Scoped to Selected Academic Year) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-700" /> รายการห้องเรียนปีการศึกษา{' '}
                {selectedYear?.yearLabel ?? '-'} ({yearClassrooms.length} ห้อง)
              </h2>
            </div>

            {yearClassrooms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-7 text-center text-xs text-slate-500">
                ยังไม่มีห้องเรียนในปีการศึกษา {selectedYear?.yearLabel ?? '-'}
              </div>
            ) : (
            <>
            {/* Mobile Card List */}
            <div className="md:hidden space-y-2.5">
              {yearClassrooms
                .slice()
                .sort((a, b) => {
                  const ga = yearGrades.find((g) => g.id === a.gradeId)?.orderIndex ?? 99;
                  const gb = yearGrades.find((g) => g.id === b.gradeId)?.orderIndex ?? 99;
                  return ga - gb || a.roomNumber - b.roomNumber;
                })
                .map((c) => {
                  const yr = db.academicYears.find((y) => y.id === c.academicYearId);
                  const isHighlighted = highlightedClassroomId === c.id;
                  return (
                    <div
                      key={c.id}
                      className={`p-3.5 rounded-2xl border space-y-2.5 ${
                        isHighlighted
                          ? 'border-amber-300 bg-amber-50/70'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-base text-slate-900">{c.roomName}</span>
                            <span className="font-mono text-xs text-slate-500">ห้อง {c.roomNumber}</span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            ปีการศึกษา {yr?.yearLabel ?? '-'} • รหัส{' '}
                            <span className="font-mono font-semibold text-blue-700">{c.joinCode}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleClassroomActive(c.id)}
                          className={`text-xs px-2.5 py-1 rounded-full font-semibold shrink-0 ${
                            c.isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {c.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                        </button>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => openEditClassroomModal(c)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> แก้ไขห้องเรียน
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-3.5 py-2.5 rounded-l-xl">ห้องเรียน</th>
                    <th className="px-3.5 py-2.5">ปีการศึกษา</th>
                    <th className="px-3.5 py-2.5">เลขห้อง</th>
                    <th className="px-3.5 py-2.5">รหัสเข้าห้อง</th>
                    <th className="px-3.5 py-2.5">สถานะ</th>
                    <th className="px-3.5 py-2.5 rounded-r-xl text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {yearClassrooms
                    .slice()
                    .sort((a, b) => {
                      const ga = yearGrades.find((g) => g.id === a.gradeId)?.orderIndex ?? 99;
                      const gb = yearGrades.find((g) => g.id === b.gradeId)?.orderIndex ?? 99;
                      return ga - gb || a.roomNumber - b.roomNumber;
                    })
                    .map((c) => {
                      const yr = db.academicYears.find((y) => y.id === c.academicYearId);
                      const isHighlighted = highlightedClassroomId === c.id;
                      return (
                        <tr
                          key={c.id}
                          className={isHighlighted ? 'bg-amber-50/70 transition-colors' : ''}
                        >
                          <td className="px-3.5 py-2.5 font-bold text-slate-900">{c.roomName}</td>
                          <td className="px-3.5 py-2.5 text-slate-600">{yr?.yearLabel ?? '-'}</td>
                          <td className="px-3.5 py-2.5 font-mono text-xs text-slate-600">
                            {c.roomNumber}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-xs font-semibold text-blue-700">
                            {c.joinCode}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <button
                              type="button"
                              onClick={() => onToggleClassroomActive(c.id)}
                              className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                                c.isActive
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {c.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                            </button>
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => openEditClassroomModal(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> แก้ไข
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
            </>
            )}
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-rose-600" /> รีเซ็ตข้อมูลทดสอบ
              </h2>
              <p className="text-xs text-slate-600">
                ล้างข้อมูลที่แก้ไขในเครื่องนี้และกลับไปใช้ชุดข้อมูลตัวอย่างเริ่มต้น
              </p>
            </div>
            <button
              onClick={() => setShowResetConfirm(true)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0"
            >
              รีเซ็ตข้อมูล
            </button>
          </div>
        </div>
      )}

      {tab === 'people' && (
        <div className="space-y-4">
          <div className="flex gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 w-fit">
            <button
              type="button"
              onClick={() => setPeopleSubTab('students')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                peopleSubTab === 'students' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              นักเรียน & การลงทะเบียน ({filteredStudents.length})
            </button>
            <button
              type="button"
              onClick={() => setPeopleSubTab('teachers')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                peopleSubTab === 'teachers' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              ครู & การมอบหมาย ({db.teachers.length})
            </button>
          </div>
        </div>
      )}

      {tab === 'people' && peopleSubTab === 'teachers' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-5">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-indigo-700" /> กำหนดสิทธิ์ระดับชั้นและห้องเรียนให้ครู
          </h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!teacherName.trim()) return;
              onAddTeacher(teacherName, [], []);
              setTeacherName('');
            }}
            className="flex flex-wrap gap-2 items-center"
          >
            <input
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder="ชื่อคุณครูใหม่..."
              className="flex-1 min-w-48 px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-700 text-white text-xs font-semibold"
            >
              สร้างบัญชีครู
            </button>
          </form>

          <div className="divide-y divide-slate-100 space-y-4">
            {db.teachers.map((t) => {
              const yearAssign = getTeacherAssignmentForYear(t, selectedYear?.id ?? '');
              return (
              <div key={t.id} className="pt-4 first:pt-0 space-y-2.5">
                <div className="font-bold text-sm text-slate-900">
                  {t.fullName}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    (สิทธิ์ปีการศึกษา {selectedYear?.yearLabel})
                  </span>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">
                    1) ระดับชั้นที่สร้างบทเรียนได้ (ปี {selectedYear?.yearLabel}):
                  </div>
                  {activeGrades.length === 0 ? (
                    <p className="text-xs text-slate-400">ยังไม่มีระดับชั้นที่เปิดใช้งานในปีนี้</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {activeGrades.map((g) => {
                        const hasGrade = yearAssign.assignedGradeIds.includes(g.id);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            disabled={isSelectedYearArchived}
                            onClick={() => {
                              const nextGrades = hasGrade
                                ? yearAssign.assignedGradeIds.filter((id) => id !== g.id)
                                : [...yearAssign.assignedGradeIds, g.id];
                              onUpdateTeacherAssignments(
                                t.id,
                                selectedYear?.id ?? '',
                                nextGrades,
                                yearAssign.assignedClassroomIds
                              );
                            }}
                            className={`text-xs px-2.5 py-1 rounded-lg border ${
                              hasGrade
                                ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                                : 'bg-white text-slate-600 border-slate-200'
                            }`}
                          >
                            {g.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">
                    2) ห้องเรียนที่รับผิดชอบ (ปี {selectedYear?.yearLabel}):
                  </div>
                  {yearClassrooms.length === 0 ? (
                    <p className="text-xs text-slate-400">ยังไม่มีห้องเรียนในปีนี้</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {yearClassrooms.map((c) => {
                        const hasRoom = yearAssign.assignedClassroomIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={isSelectedYearArchived}
                            onClick={() => {
                              const nextRooms = hasRoom
                                ? yearAssign.assignedClassroomIds.filter((id) => id !== c.id)
                                : [...yearAssign.assignedClassroomIds, c.id];
                              onUpdateTeacherAssignments(
                                t.id,
                                selectedYear?.id ?? '',
                                yearAssign.assignedGradeIds,
                                nextRooms
                              );
                            }}
                            className={`text-xs px-2.5 py-1 rounded-lg border ${
                              hasRoom
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-300 font-semibold'
                                : 'bg-white text-slate-500 border-slate-200'
                            }`}
                          >
                            {c.roomName}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'people' && peopleSubTab === 'students' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-700" /> จัดการนักเรียน ย้ายห้อง และสถานะบัญชี
            </h2>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={stuSearch}
                  onChange={(e) => setStuSearch(e.target.value)}
                  placeholder="ค้นหารหัส/ชื่อ..."
                  className="pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <select
                value={stuGradeFilter}
                onChange={(e) => setStuGradeFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="all">ทุกระดับชั้น</option>
                {activeGrades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            {filteredStudents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-7 text-center text-xs text-slate-500">
                ยังไม่มีนักเรียนลงทะเบียนในปีการศึกษา {selectedYear?.yearLabel ?? '-'}
              </div>
            ) : (
            <>
            {/* Mobile Card List */}
            <div className="md:hidden space-y-2.5">
              {filteredStudents.map(({ student: stu, enrollment }) => (
                <div
                  key={stu.id}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {stu.firstName} {stu.lastName}
                    </span>
                    <span className="font-mono text-xs text-slate-500 bg-white px-2 py-0.5 rounded-lg border border-slate-200">
                      {stu.studentCode}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        ห้องเรียน (ปี {selectedYear?.yearLabel})
                      </label>
                      <select
                        disabled={isSelectedYearArchived}
                        value={enrollment.classroomId}
                        onChange={(e) =>
                          onTransferOrUpdateStudent(stu.id, {
                            classroomId: e.target.value,
                            academicYearId: selectedYear?.id,
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white disabled:opacity-50"
                      >
                        {yearClassrooms.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.roomName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">สถานะ</label>
                      <select
                        disabled={isSelectedYearArchived}
                        value={enrollment.status}
                        onChange={(e) =>
                          onTransferOrUpdateStudent(stu.id, {
                            status: e.target.value as StudentStatus,
                            academicYearId: selectedYear?.id,
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white disabled:opacity-50"
                      >
                        <option value="active">ใช้งานอยู่</option>
                        <option value="suspended">ระงับ</option>
                        <option value="transferred">ย้ายห้อง/ย้ายออก</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <table className="hidden md:table w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2.5">รหัส</th>
                  <th className="px-3 py-2.5">ชื่อ-นามสกุล</th>
                  <th className="px-3 py-2.5">ห้องเรียน (ปี {selectedYear?.yearLabel})</th>
                  <th className="px-3 py-2.5">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map(({ student: stu, enrollment }) => (
                  <tr key={stu.id}>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-500">
                      {stu.studentCode}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      {stu.firstName} {stu.lastName}
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        disabled={isSelectedYearArchived}
                        value={enrollment.classroomId}
                        onChange={(e) =>
                          onTransferOrUpdateStudent(stu.id, {
                            classroomId: e.target.value,
                            academicYearId: selectedYear?.id,
                          })
                        }
                        className="px-2 py-1 rounded-lg border border-slate-300 text-xs bg-white disabled:opacity-50"
                      >
                        {yearClassrooms.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.roomName}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        disabled={isSelectedYearArchived}
                        value={enrollment.status}
                        onChange={(e) =>
                          onTransferOrUpdateStudent(stu.id, {
                            status: e.target.value as StudentStatus,
                            academicYearId: selectedYear?.id,
                          })
                        }
                        className="px-2 py-1 rounded-lg border border-slate-300 text-xs bg-white disabled:opacity-50"
                      >
                        <option value="active">ใช้งานอยู่</option>
                        <option value="suspended">ระงับ</option>
                        <option value="transferred">ย้ายห้อง/ย้ายออก</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </>
            )}
          </div>
        </div>
      )}

      {tab === 'learning' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            การจัดการเรียนรู้: บทเรียนและนโยบายเฉลย ปีการศึกษา {selectedYear?.yearLabel ?? '-'} (
            {yearLessons.length} บท)
          </h2>
          {yearLessons.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-7 text-center text-xs text-slate-500">
              ยังไม่มีบทเรียนในปีการศึกษา {selectedYear?.yearLabel ?? '-'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {yearLessons.map((les) => {
                const targetLabel = les.publishToAllClassroomsInGrade
                  ? `ทุกห้องใน ${les.gradeLabel}`
                  : les.targetClassroomIds
                      .map((cid) => yearClassrooms.find((c) => c.id === cid)?.roomName)
                      .filter(Boolean)
                      .join(', ') || '-';
                return (
                  <div key={les.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-indigo-700">
                        {les.gradeLabel} • บทที่ {les.chapterNumber} • {les.subject}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{les.title}</div>
                      <div className="text-xs text-slate-500">
                        ห้องเป้าหมาย: {targetLabel} • {les.exercises.length} ข้อ
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <select
                        disabled={isSelectedYearArchived}
                        value={les.explanationPolicy}
                        onChange={(e) =>
                          onUpdateLessonExplanationPolicy(
                            les.id,
                            e.target.value as ExplanationPolicy
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold disabled:opacity-50"
                      >
                        <option value="answer_and_explanation">แสดงเฉลย + คำอธิบาย</option>
                        <option value="answer_only">แสดงเฉพาะเฉลย</option>
                        <option value="hidden">ซ่อนเฉลย</option>
                      </select>
                      <select
                        disabled={isSelectedYearArchived}
                        value={les.status}
                        onChange={(e) =>
                          onUpdateLessonStatus(les.id, e.target.value as LessonStatus)
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold disabled:opacity-50"
                      >
                        <option value="published">เผยแพร่</option>
                        <option value="draft">ฉบับร่าง</option>
                        <option value="archived">ปิดเผยแพร่</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'assessment' && (() => {
        const scopedRooms =
          contextEduLevel === 'all'
            ? yearClassrooms
            : yearClassrooms.filter(
                (c) => yearGrades.find((g) => g.id === c.gradeId)?.category === contextEduLevel
              );
        const scopedAttempts = db.quizAttempts.filter(
          (a) => a.academicYearId === selectedYear?.id
        );
        const leaderboardStudents = db.students
          .filter((s) => {
            const enr = yearEnrollments.find((e) => e.studentId === s.id);
            if (!enr || enr.status !== 'active') return false;
            if (assessmentClassroomId !== 'all' && enr.classroomId !== assessmentClassroomId)
              return false;
            return true;
          })
          .sort((a, b) => b.totalScore - a.totalScore);

        return (
          <div className="space-y-5">
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
                <div className="text-xs text-slate-500">คลังข้อสอบในระบบ (ปี {selectedYear?.yearLabel})</div>
                <div className="text-2xl font-bold font-mono mt-1">
                  {yearLessons.reduce((s, l) => s + l.exercises.length, 0)} ข้อ
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
                <div className="text-xs text-slate-500">ครั้งที่ทำแบบทดสอบ</div>
                <div className="text-2xl font-bold font-mono mt-1">{scopedAttempts.length} ครั้ง</div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
                <div className="text-xs text-slate-500">ห้องเรียนที่ตรวจวัด</div>
                <div className="text-2xl font-bold font-mono mt-1">{scopedRooms.length} ห้อง</div>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  อันดับและคะแนนนักเรียน (ปีการศึกษา {selectedYear?.yearLabel})
                </h2>
                <select
                  value={assessmentClassroomId}
                  onChange={(e) => setAssessmentClassroomId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                >
                  <option value="all">ทุกห้องเรียนในปีนี้</option>
                  {scopedRooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.roomName}
                    </option>
                  ))}
                </select>
              </div>
              {leaderboardStudents.length === 0 ? (
                <p className="text-xs text-slate-500">ยังไม่มีข้อมูลคะแนนในขอบเขตที่เลือก</p>
              ) : (
                <>
                  {/* Mobile Card List */}
                  <div className="md:hidden space-y-2">
                    {leaderboardStudents.map((stu, idx) => (
                      <div
                        key={stu.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-slate-500 shrink-0">
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 truncate">
                              {stu.firstName} {stu.lastName}
                            </p>
                            <p className="font-mono text-xs text-slate-500">{stu.studentCode}</p>
                          </div>
                        </div>
                        <span className="font-bold font-mono text-blue-700 text-sm shrink-0">
                          {stu.totalScore}
                        </span>
                      </div>
                    ))}
                  </div>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                      <tr>
                        <th className="px-3 py-2">อันดับ</th>
                        <th className="px-3 py-2">รหัส</th>
                        <th className="px-3 py-2">ชื่อ-นามสกุล</th>
                        <th className="px-3 py-2 text-right">คะแนนสะสม</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {leaderboardStudents.map((stu, idx) => (
                        <tr key={stu.id}>
                          <td className="px-3 py-2 font-mono text-xs">#{idx + 1}</td>
                          <td className="px-3 py-2 font-mono text-xs text-slate-500">{stu.studentCode}</td>
                          <td className="px-3 py-2 font-semibold">{stu.firstName} {stu.lastName}</td>
                          <td className="px-3 py-2 text-right font-bold font-mono text-blue-700">{stu.totalScore}</td>
                        </tr>
                      ))}
                    </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {tab === 'reports' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                รายงานผลการเรียนและโครงสร้าง (ปีการศึกษา {selectedYear?.yearLabel})
              </h2>
              <p className="text-xs text-slate-500">
                ส่งออกเป็นไฟล์ Excel (.xlsx) ตามปีการศึกษาที่เลือกโดยไม่ปะปนข้ามปี
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const yrLabel = selectedYear?.yearLabel ?? 'ALL';
                if (reportSubTab === 'students') {
                  await exportReportToExcel({
                    title: `Student_Report_${yrLabel}`,
                    filename: `LUMIO_Student_Report_${yrLabel}.xlsx`,
                    headers: ['student_code', 'first_name', 'last_name', 'classroom', 'status', 'total_score'],
                    rows: filteredStudents.map(({ student: s, enrollment: e }) => [
                      s.studentCode,
                      s.firstName,
                      s.lastName,
                      yearClassrooms.find((c) => c.id === e.classroomId)?.roomName ?? '-',
                      e.status,
                      s.totalScore,
                    ]),
                  });
                } else if (reportSubTab === 'classrooms') {
                  await exportReportToExcel({
                    title: `Classroom_Report_${yrLabel}`,
                    filename: `LUMIO_Classroom_Report_${yrLabel}.xlsx`,
                    headers: ['classroom', 'join_code', 'student_count', 'status'],
                    rows: yearClassrooms.map((c) => [
                      c.roomName,
                      c.joinCode,
                      yearEnrollments.filter((e) => e.classroomId === c.id).length,
                      c.isActive ? 'active' : 'inactive',
                    ]),
                  });
                } else {
                  await exportReportToExcel({
                    title: `Quiz_Report_${yrLabel}`,
                    filename: `LUMIO_Quiz_Report_${yrLabel}.xlsx`,
                    headers: ['lesson', 'grade', 'questions_count', 'attempts_count'],
                    rows: yearLessons.map((l) => [
                      l.title,
                      l.gradeLabel,
                      l.exercises.length,
                      db.quizAttempts.filter((a) => a.lessonId === l.id).length,
                    ]),
                  });
                }
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" /> Export Excel (.xlsx)
            </button>
          </div>

          <div className="flex gap-2 bg-slate-100 p-1 rounded-xl w-fit text-xs font-semibold">
            {[
              { id: 'students' as const, label: 'รายงานนักเรียน' },
              { id: 'classrooms' as const, label: 'รายงานห้องเรียน' },
              { id: 'quizzes' as const, label: 'รายงานบทเรียน/แบบทดสอบ' },
            ].map((rt) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => setReportSubTab(rt.id)}
                className={`px-3 py-1.5 rounded-lg ${
                  reportSubTab === rt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {rt.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-600">
            {reportSubTab === 'students' && `พร้อมส่งออกข้อมูลนักเรียนในปี ${selectedYear?.yearLabel} จำนวน ${filteredStudents.length} คน`}
            {reportSubTab === 'classrooms' && `พร้อมส่งออกข้อมูลห้องเรียนในปี ${selectedYear?.yearLabel} จำนวน ${yearClassrooms.length} ห้อง`}
            {reportSubTab === 'quizzes' && `พร้อมส่งออกข้อมูลบทเรียนและแบบทดสอบในปี ${selectedYear?.yearLabel} จำนวน ${yearLessons.length} บท`}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">ข้อมูลโรงเรียนและสิทธิ์ผู้ดูแลระบบ</h2>
            <div className="text-xs text-slate-600">
              ผู้ดูแลระบบปัจจุบัน: <span className="font-bold text-slate-900">{admin.fullName}</span> • โหมด:{' '}
              <span className="font-semibold">{modeLabel}</span>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-rose-600" /> รีเซ็ตข้อมูลทดสอบ
              </h2>
              <p className="text-xs text-slate-600">
                ล้างข้อมูลที่แก้ไขในเครื่องนี้และกลับไปใช้ชุดข้อมูลตัวอย่างเริ่มต้น
              </p>
            </div>
            <button
              onClick={() => setShowResetConfirm(true)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0"
            >
              รีเซ็ตข้อมูล
            </button>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="space-y-5">
          {/* Header & Status */}
          <section className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-950">
                    สำรองและกู้คืนข้อมูลด้วย Excel (.xlsx)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    ไฟล์ Excel ใช้เป็นไฟล์สำรองเท่านั้น • Supabase เป็นฐานข้อมูลหลัก • ไม่ส่งออก PIN/Password/Secret
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                <Clock3 className="w-3.5 h-3.5 text-indigo-700" />
                {modeLabel} • Scheduler 23:00 น. (Asia/Bangkok)
              </span>
            </div>

            {backupFeedback && (
              <div
                className={`p-3.5 rounded-xl border text-xs font-semibold ${
                  backupFeedback.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {backupFeedback.text}
              </div>
            )}

            {/* Create Backup Controls */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="text-sm font-bold text-slate-900">1. Full Backup (ทั้งโรงเรียน)</div>
                <p className="text-xs text-slate-600">
                  สำรองข้อมูลทุกปีการศึกษา ระดับชั้น ห้องเรียน ครู นักเรียน บทเรียน และคะแนนเป็นไฟล์ .xlsx
                </p>
                <button
                  type="button"
                  disabled={isCreatingBackup}
                  onClick={() => setPendingBackupType('full')}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Database className="w-4 h-4" />
                  {isCreatingBackup ? 'กำลังสร้างไฟล์ .xlsx...' : 'สร้าง Full Backup (.xlsx)'}
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="text-sm font-bold text-slate-900">
                  2. Academic Year Backup (เฉพาะปีการศึกษา)
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={backupYearId}
                    onChange={(e) => setBackupYearId(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {db.academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        ปีการศึกษา {y.yearLabel}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isCreatingBackup || !backupYearId}
                    onClick={() => setPendingBackupType('academic_year')}
                    className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    สำรองเฉพาะปีที่เลือก
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Restore Section (Upload / Select -> Preview -> Confirm + Safety Backup) */}
          <section className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-700" /> กู้คืนข้อมูลจากไฟล์ Excel (.xlsx)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ตรวจสอบโครงสร้าง, แสดง Preview/Conflict และสร้าง Safety Backup อัตโนมัติก่อนเขียนข้อมูล
                </p>
              </div>
              <label className="cursor-pointer px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-2">
                <Upload className="w-4 h-4" />
                อัปโหลดไฟล์ .xlsx เพื่อ Preview
                <input
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const arr = new Uint8Array(await file.arrayBuffer());
                    await handleSelectRestoreBytes(arr, file.name);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {restorePreview && (
              <div className="rounded-2xl border border-slate-200 p-4 space-y-4 bg-slate-50/70">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900">
                    ผลการตรวจสอบไฟล์: <span className="font-mono text-xs">{restoreFileName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    ปิด Preview
                  </button>
                </div>

                {!restorePreview.valid ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {restorePreview.error}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs text-center">
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                        เพิ่มใหม่: {restorePreview.counts.toInsert}
                      </div>
                      <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 font-bold">
                        อัปเดต: {restorePreview.counts.toUpdate}
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold">
                        ไม่เปลี่ยน: {restorePreview.counts.unchanged}
                      </div>
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                        ข้าม: {restorePreview.counts.skipped}
                      </div>
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">
                        ขัดแย้ง: {restorePreview.counts.conflicts}
                      </div>
                    </div>

                    {restorePreview.conflicts.length > 0 && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                        <div className="font-bold">รายการที่พบข้อขัดแย้ง (จะไม่เขียนทับ):</div>
                        {restorePreview.conflicts.map((c, i) => (
                          <div key={i}>
                            • [{c.table}] {c.reason}
                          </div>
                        ))}
                      </div>
                    )}

                    {restorePreview.skippedItems.length > 0 && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                        <div className="font-bold">
                          รายการที่ถูกข้าม (เนื่องจากไม่มี Credential/PIN ในไฟล์สำรอง):
                        </div>
                        {restorePreview.skippedItems.slice(0, 5).map((s, i) => (
                          <div key={i}>• {s.reason}</div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setRestorePreview(null)}
                        className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={handleConfirmRestore}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        {isRestoring
                          ? 'กำลังสร้าง Safety Backup และกู้คืน...'
                          : 'ยืนยัน Restore (สร้าง Safety Backup ก่อน)'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Backup History Table */}
          <section className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              ประวัติ Backup ({backupHistory.length} ไฟล์)
            </h3>

            {backupHistory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-7 text-center">
                <Database className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-700 mt-2">
                  ยังไม่มีไฟล์ Backup ในเซสชันนี้
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  กด "สร้าง Full Backup (.xlsx)" หรือ "สำรองเฉพาะปีที่เลือก" ด้านบนเพื่อทดลองสร้างและดาวน์โหลดไฟล์
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden space-y-2.5">
                  {backupHistory.map((b) => (
                    <div
                      key={b.backupId}
                      className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2.5 text-xs"
                    >
                      <div>
                        <p className="font-mono font-semibold text-slate-900 break-all">{b.filename}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-slate-600">
                          <span className="px-2 py-0.5 rounded-md bg-slate-200/70 text-slate-700 font-semibold">
                            {b.backupType}
                          </span>
                          <span>ปี {b.academicYearLabel ?? 'ทั้งหมด'}</span>
                          <span className="font-mono">{b.totalRecords} แถว</span>
                          <span className="font-mono">{(b.sizeBytes / 1024).toFixed(1)} KB</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => downloadExcelArtifact(b)}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700"
                        >
                          <Download className="w-3.5 h-3.5" /> ดาวน์โหลด
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectRestoreBytes(b.buffer, b.filename)}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold"
                        >
                          Preview Restore
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase">
                    <tr>
                      <th className="px-3 py-2.5">ชื่อไฟล์</th>
                      <th className="px-3 py-2.5">ประเภท</th>
                      <th className="px-3 py-2.5">ปีการศึกษา</th>
                      <th className="px-3 py-2.5">จำนวนข้อมูล</th>
                      <th className="px-3 py-2.5">ขนาด</th>
                      <th className="px-3 py-2.5 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {backupHistory.map((b) => (
                      <tr key={b.backupId}>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                          {b.filename}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                            {b.backupType}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">{b.academicYearLabel ?? 'ทั้งหมด'}</td>
                        <td className="px-3 py-2.5 font-mono">{b.totalRecords} แถว</td>
                        <td className="px-3 py-2.5 font-mono">
                          {(b.sizeBytes / 1024).toFixed(1)} KB
                        </td>
                        <td className="px-3 py-2.5 text-right space-x-1.5">
                          <button
                            type="button"
                            onClick={() => downloadExcelArtifact(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700"
                          >
                            <Download className="w-3.5 h-3.5" /> ดาวน์โหลด
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectRestoreBytes(b.buffer, b.filename)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold"
                          >
                            Preview Restore
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* Audit Log */}
          {auditLogs.length > 0 && (
            <section className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-3">
              <h3 className="text-base font-bold text-slate-900">Audit Log การ Backup / Restore</h3>
              <div className="divide-y divide-slate-100 text-xs">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span
                        className={`inline-block mr-2 px-2 py-0.5 rounded-full font-semibold ${
                          log.status === 'success'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {log.status}
                      </span>
                      <span className="font-bold text-slate-800">{log.action}</span>
                      <span className="text-slate-500 ml-2">{log.detail}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {log.timestamp.slice(0, 19).replace('T', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Confirm Backup Modal */}
      {pendingBackupType && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">ยืนยันการสร้างไฟล์ Backup (.xlsx)?</h3>
            <p className="text-sm text-slate-600">
              {pendingBackupType === 'full'
                ? 'ระบบจะรวบรวมข้อมูลทั้งโรงเรียนทุกปีการศึกษาเป็นไฟล์ Excel (.xlsx)'
                : `ระบบจะสำรองข้อมูลเฉพาะปีการศึกษา ${
                    db.academicYears.find((y) => y.id === backupYearId)?.yearLabel ?? '-'
                  } เป็นไฟล์ Excel (.xlsx)`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingBackupType(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  const type = pendingBackupType;
                  setPendingBackupType(null);
                  handleRunBackup(type);
                }}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                เริ่มสร้างไฟล์
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Classroom Modal */}
      {duplicateModalClassroom && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center gap-2.5 text-amber-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-lg font-bold text-slate-900">พบห้องเรียนนี้อยู่ในระบบแล้ว</h3>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <div>
                ปีการศึกษา:{' '}
                <span className="font-semibold text-slate-900">
                  {db.academicYears.find((y) => y.id === duplicateModalClassroom.academicYearId)
                    ?.yearLabel ?? '-'}
                </span>
              </div>
              <div>
                ระดับชั้น:{' '}
                <span className="font-semibold text-slate-900">
                  {db.grades.find((g) => g.id === duplicateModalClassroom.gradeId)?.name ?? '-'}
                </span>
              </div>
              <div>
                เลขห้อง:{' '}
                <span className="font-semibold text-slate-900">
                  {duplicateModalClassroom.roomNumber}
                </span>
              </div>
              <div>
                รหัสห้องที่มีอยู่:{' '}
                <span className="font-mono font-bold text-blue-700">
                  {duplicateModalClassroom.joinCode}
                </span>
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              ห้องเรียน <span className="font-bold">{duplicateModalClassroom.roomName}</span>{' '}
              มีอยู่ในระบบแล้ว ระบบจะไม่สร้างห้องซ้ำหรือเขียนทับข้อมูลเดิมโดยอัตโนมัติ
            </p>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDuplicateModalClassroom(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = duplicateModalClassroom;
                  setDuplicateModalClassroom(null);
                  setHighlightedClassroomId(target.id);
                  openEditClassroomModal(target);
                }}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                ดูข้อมูลห้องเรียนเดิม
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Classroom Modal with Diff Preview */}
      {editingClassroom && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">
              แก้ไขข้อมูลห้องเรียน {editingClassroom.roomName}
            </h3>

            {!editConfirmStep ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      ปีการศึกษา
                    </label>
                    <select
                      value={editYearId}
                      onChange={(e) => setEditYearId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      {db.academicYears.map((y) => (
                        <option key={y.id} value={y.id}>
                          ปี {y.yearLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      ระดับชั้น
                    </label>
                    <select
                      value={editGradeId}
                      onChange={(e) => setEditGradeId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      {activeGrades.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      เลขห้อง
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={editRoomNumber}
                      onChange={(e) => setEditRoomNumber(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      รหัสเข้าห้องเรียน
                    </label>
                    <input
                      value={editJoinCode}
                      onChange={(e) => setEditJoinCode(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase font-mono"
                    />
                  </div>
                </div>

                {editError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {editError}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingClassroom(null)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditError('');
                      const num = Number(editRoomNumber);
                      if (!Number.isInteger(num) || num < 1 || !editJoinCode.trim()) {
                        setEditError('กรุณากรอกเลขห้องและรหัสเข้าห้องให้ถูกต้อง');
                        return;
                      }
                      setEditConfirmStep(true);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-semibold"
                  >
                    ตรวจสอบการเปลี่ยนแปลง
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="font-bold text-slate-800">สรุปข้อมูลที่จะเปลี่ยนแปลง:</div>
                  <div>
                    <span className="text-slate-500">ข้อมูลเดิม:</span>{' '}
                    <span className="font-semibold">
                      {editingClassroom.roomName} • ปี{' '}
                      {db.academicYears.find((y) => y.id === editingClassroom.academicYearId)
                        ?.yearLabel ?? '-'}{' '}
                      • รหัส {editingClassroom.joinCode}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">ข้อมูลใหม่:</span>{' '}
                    <span className="font-semibold text-indigo-700">
                      {db.grades.find((g) => g.id === editGradeId)?.name ?? '-'}/{editRoomNumber} •
                      ปี{' '}
                      {db.academicYears.find((y) => y.id === editYearId)?.yearLabel ?? '-'} • รหัส{' '}
                      {editJoinCode.trim().toUpperCase()}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-700">
                    * ความสัมพันธ์กับนักเรียน ครู และบทเรียนเดิมจะยังคงอยู่ครบถ้วน
                  </div>
                </div>

                {editError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {editError}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditConfirmStep(false)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
                  >
                    ย้อนกลับ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const res = onUpdateClassroom({
                        classroomId: editingClassroom.id,
                        academicYearId: editYearId,
                        gradeId: editGradeId,
                        roomNumber: Number(editRoomNumber),
                        joinCode: editJoinCode.trim(),
                      });
                      if (!res.ok) {
                        setEditError(res.error ?? 'ไม่สามารถบันทึกการแก้ไขได้');
                        return;
                      }
                      setClassroomSuccess(`อัปเดตห้องเรียน ${res.data?.roomName} เรียบร้อยแล้ว`);
                      setHighlightedClassroomId(res.data?.id ?? null);
                      setEditingClassroom(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
                  >
                    ยืนยันการแก้ไข
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Safe Delete Academic Year Modal with Impact Summary */}
      {deleteYearTargetId && (() => {
        const targetYear = db.academicYears.find((y) => y.id === deleteYearTargetId);
        const impact = getAcademicYearImpact(deleteYearTargetId);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
              <div className="flex items-center gap-2 text-rose-600 font-bold">
                <AlertTriangle className="w-5 h-5" /> ยืนยันการลบปีการศึกษา {targetYear?.yearLabel}
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-bold text-slate-800">ข้อมูลที่จะถูกลบในเฉพาะปีนี้:</div>
                <div>• ระดับชั้น: {impact.grades} รายการ</div>
                <div>• ห้องเรียน: {impact.classrooms} ห้อง</div>
                <div>• การลงทะเบียนนักเรียน: {impact.enrollments} รายการ</div>
                <div>• บทเรียน: {impact.lessons} บท</div>
                <div>• คะแนน: {impact.scores} รายการ</div>
              </div>
              <p className="text-xs text-slate-600">
                แนะนำให้สร้าง Backup (.xlsx) หรือใช้โหมด Archive แทนการลบจริง การลบนี้จะไม่กระทบข้อมูลของปีการศึกษาอื่น
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteYearTargetId(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = onDeleteAcademicYearSafely(deleteYearTargetId);
                    if (!res.ok) setYearFeedback({ type: 'err', text: res.error ?? 'ลบไม่สำเร็จ' });
                    setDeleteYearTargetId(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold"
                >
                  ยืนยันลบเฉพาะปีนี้
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {showResetConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">ยืนยันการรีเซ็ตข้อมูล?</h3>
            <p className="text-sm text-slate-600">
              ข้อมูลบทเรียน คะแนน และการตั้งค่าที่แก้ไขไว้ในเบราว์เซอร์นี้จะถูกล้างทั้งหมด
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowResetConfirm(false);
                  onResetDemo();
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold"
              >
                ยืนยันรีเซ็ต
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
