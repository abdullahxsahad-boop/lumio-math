import React, { useMemo, useState } from 'react';
import {
  generateStrongTemporaryPin,
  getPinPolicyErrorMessage,
  validateStrongPin,
} from '../../supabase/functions/_shared/pinPolicy';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Database,
  Download,
  Edit3,
  FileBarChart2,
  FileSpreadsheet,
  KeyRound,
  Layers,
  LayoutDashboard,
  Plus,
  RotateCcw,
  School,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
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
  PinResetRequestItem,
  StudentStatus,
  UserProfile,
} from '../types';
import { AppShell } from './AppShell';
import { AdminCsvImportPanel } from './AdminCsvImportPanel';
import { ReportsPanel } from './ReportsPanel';
import { PinResetRequestsPanel } from './SecurityGates';
import { getMissingStandardGrades } from '../services/csvImportService';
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

interface AdminViewProps {
  db: AppDatabase;
  admin: UserProfile;
  modeLabel: string;
  isSupabaseMode: boolean;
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
    assignedClassroomIds: string[],
    credentials?: { email: string; password: string }
  ) => void | Promise<void>;
  onUpdateTeacherAssignments: (
    teacherId: string,
    academicYearId: string,
    assignedGradeIds: string[],
    assignedClassroomIds: string[]
  ) => void;
  onDeleteTeacher: (teacherId: string) => Promise<void>;
  onDeleteStudent: (studentId: string) => Promise<void>;
  onResetTeacherPassword: (teacherId: string, newPassword: string) => Promise<void>;
  onResetStudentPin: (studentId: string, newPin?: string) => Promise<{ temporaryPin?: string; expiresAt?: string }>;
  onListPinResetRequests: () => Promise<PinResetRequestItem[]>;
  onApprovePinResetRequest: (requestId: string) => Promise<{ temporaryPin: string; expiresAt: string; studentCode: string }>;
  onRejectPinResetRequest: (requestId: string, note?: string) => Promise<void>;
  onAddMissingStandardGrades: (academicYearId: string) => { added: number };
  onImportStudentsBatchLocal: (
    rows: Array<{
      classroomId: string;
      studentCode: string;
      firstName: string;
      lastName: string;
      nickname?: string;
      pin: string;
    }>
  ) => { imported: number; skipped: number };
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

type StructureSubTab = 'classrooms' | 'grades' | 'years';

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

const PAGE_SIZE = 10;

interface PageHeaderProps {
  title: string;
  description: string;
  action?: React.ReactNode;
}

const PageHeader: React.FC<PageHeaderProps> = ({ title, description, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-1">
    <div className="min-w-0">
      <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">{title}</h1>
      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{description}</p>
    </div>
    {action && <div className="shrink-0 flex flex-wrap gap-2">{action}</div>}
  </div>
);

interface PaginationBarProps {
  page: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
}

const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  totalItems,
  pageSize = PAGE_SIZE,
  onPageChange,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
      <div>
        แสดง <span className="font-semibold text-slate-900">{start}-{end}</span> จาก{' '}
        <span className="font-semibold text-slate-900">{totalItems}</span> รายการ
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          leftIcon={<ChevronLeft className="w-4 h-4" />}
        >
          ก่อนหน้า
        </Button>
        <span className="font-mono font-semibold text-slate-700 px-1.5">
          {safePage} / {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          rightIcon={<ChevronRight className="w-4 h-4" />}
        >
          ถัดไป
        </Button>
      </div>
    </div>
  );
};

export const AdminView: React.FC<AdminViewProps> = ({
  db,
  admin,
  modeLabel,
  isSupabaseMode,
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
  onDeleteTeacher,
  onDeleteStudent,
  onResetTeacherPassword,
  onResetStudentPin,
  onListPinResetRequests,
  onApprovePinResetRequest,
  onRejectPinResetRequest,
  onAddMissingStandardGrades,
  onImportStudentsBatchLocal,
  onUpdateLessonStatus,
  onUpdateLessonExplanationPolicy,
  onTransferOrUpdateStudent,
  onApplyRestoredDatabase,
  onResetDemo,
  onLogout,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [structureSubTab, setStructureSubTab] = useState<StructureSubTab>('classrooms');
  const [peopleSubTab, setPeopleSubTab] = useState<'students' | 'teachers' | 'csv_import' | 'pin_requests'>('students');
  const [reportSubTab, setReportSubTab] = useState<'students' | 'classrooms' | 'quizzes'>('students');
  const [contextEduLevel, setContextEduLevel] = useState<'all' | GradeCategory>('all');
  const [assessmentClassroomId, setAssessmentClassroomId] = useState<string>('all');
  const [assessmentSearch, setAssessmentSearch] = useState('');
  const [assessmentPage, setAssessmentPage] = useState(1);

  const [schoolName, setSchoolName] = useState(db.school.name);
  const [settingsFeedback, setSettingsFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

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
  const yearEnrollments = db.studentEnrollments.filter(
    (e) => e.academicYearId === selectedYear?.id
  );

  // Classroom form & filters
  const [showAddClassroomModal, setShowAddClassroomModal] = useState(false);
  const [roomYearId, setRoomYearId] = useState(selectedYear?.id ?? '');
  const [roomGradeId, setRoomGradeId] = useState(activeGrades[0]?.id ?? '');
  const [roomNumber, setRoomNumber] = useState('1');
  const [joinCode, setJoinCode] = useState('');
  const [isSavingClassroom, setIsSavingClassroom] = useState(false);
  const [classroomError, setClassroomError] = useState('');
  const [classroomSuccess, setClassroomSuccess] = useState('');
  const [classroomSearch, setClassroomSearch] = useState('');
  const [classroomGradeFilter, setClassroomGradeFilter] = useState('all');
  const [classroomPage, setClassroomPage] = useState(1);
  const [duplicateModalClassroom, setDuplicateModalClassroom] = useState<Classroom | null>(null);
  const [highlightedClassroomId, setHighlightedClassroomId] = useState<string | null>(null);

  // Academic Year archive/delete confirmation
  const [deleteYearTargetId, setDeleteYearTargetId] = useState<string | null>(null);
  const [deleteTeacherTarget, setDeleteTeacherTarget] = useState<{ id: string; fullName: string } | null>(null);
  const [deleteStudentTarget, setDeleteStudentTarget] = useState<{ studentId: string; name: string; code: string; roomName: string } | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [resetTeacherTarget, setResetTeacherTarget] = useState<{ id: string; fullName: string } | null>(null);
  const [resetStudentTarget, setResetStudentTarget] = useState<{ studentId: string; name: string; code: string } | null>(null);
  const [newTeacherPassword, setNewTeacherPassword] = useState('');
  const [newStudentPin, setNewStudentPin] = useState('');
  const [isResettingCredential, setIsResettingCredential] = useState(false);
  const [archiveYearTargetId, setArchiveYearTargetId] = useState<string | null>(null);
  const [yearFeedback, setYearFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Edit Classroom Modal state
  const [editingClassroom, setEditingClassroom] = useState<Classroom | null>(null);
  const [editYearId, setEditYearId] = useState('');
  const [editGradeId, setEditGradeId] = useState('');
  const [editRoomNumber, setEditRoomNumber] = useState('1');
  const [editJoinCode, setEditJoinCode] = useState('');
  const [editConfirmStep, setEditConfirmStep] = useState(false);
  const [editError, setEditError] = useState('');

  // People state
  const [teacherName, setTeacherName] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherPage, setTeacherPage] = useState(1);
  const [teacherFeedback, setTeacherFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [stuSearch, setStuSearch] = useState('');
  const [stuGradeFilter, setStuGradeFilter] = useState('all');
  const [stuStatusFilter, setStuStatusFilter] = useState<'all' | StudentStatus>('all');
  const [stuPage, setStuPage] = useState(1);
  const [studentFeedback, setStudentFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [pendingSuspendStudent, setPendingSuspendStudent] = useState<{
    studentId: string;
    name: string;
  } | null>(null);

  // Learning state
  const [lessonSearch, setLessonSearch] = useState('');
  const [lessonGradeFilter, setLessonGradeFilter] = useState('all');
  const [lessonStatusFilter, setLessonStatusFilter] = useState<'all' | LessonStatus>('all');
  const [lessonPage, setLessonPage] = useState(1);
  const [lessonFeedback, setLessonFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Reports state
  const [isExportingReport, setIsExportingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Reset confirm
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
        setShowAddClassroomModal(false);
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
    setShowAddClassroomModal(false);
  };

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

  const filteredClassrooms = useMemo(() => {
    const q = classroomSearch.trim().toLowerCase();
    return yearClassrooms
      .filter((c) => {
        if (classroomGradeFilter !== 'all' && c.gradeId !== classroomGradeFilter) return false;
        if (!q) return true;
        return (
          c.roomName.toLowerCase().includes(q) ||
          c.joinCode.toLowerCase().includes(q) ||
          String(c.roomNumber).includes(q)
        );
      })
      .sort((a, b) => {
        const ga = yearGrades.find((g) => g.id === a.gradeId)?.orderIndex ?? 99;
        const gb = yearGrades.find((g) => g.id === b.gradeId)?.orderIndex ?? 99;
        return ga - gb || a.roomNumber - b.roomNumber;
      });
  }, [yearClassrooms, yearGrades, classroomSearch, classroomGradeFilter]);

  const filteredStudents = useMemo(() => {
    const q = stuSearch.trim().toLowerCase();
    return db.students
      .map((s) => {
        const enr = yearEnrollments.find((e) => e.studentId === s.id);
        return enr ? { student: s, enrollment: enr } : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .filter(({ student, enrollment }) => {
        if (stuGradeFilter !== 'all' && enrollment.gradeId !== stuGradeFilter) return false;
        if (stuStatusFilter !== 'all' && enrollment.status !== stuStatusFilter) return false;
        if (!q) return true;
        return (
          student.firstName.toLowerCase().includes(q) ||
          student.lastName.toLowerCase().includes(q) ||
          student.studentCode.toLowerCase().includes(q)
        );
      });
  }, [db.students, yearEnrollments, stuGradeFilter, stuStatusFilter, stuSearch]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return db.teachers;
    return db.teachers.filter((t) => t.fullName.toLowerCase().includes(q));
  }, [db.teachers, teacherSearch]);

  const filteredLessons = useMemo(() => {
    const q = lessonSearch.trim().toLowerCase();
    return yearLessons.filter((l) => {
      if (lessonGradeFilter !== 'all' && l.gradeId !== lessonGradeFilter) return false;
      if (lessonStatusFilter !== 'all' && l.status !== lessonStatusFilter) return false;
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.gradeLabel.toLowerCase().includes(q)
      );
    });
  }, [yearLessons, lessonGradeFilter, lessonStatusFilter, lessonSearch]);

  const handleSelectYear = (yearId: string) => {
    onSelectAcademicYear(yearId);
    setRoomYearId(yearId);
    const nextActiveGrades = db.grades.filter(
      (g) => g.academicYearId === yearId && g.isActive
    );
    setRoomGradeId(nextActiveGrades[0]?.id ?? '');
    setStuGradeFilter('all');
    setClassroomGradeFilter('all');
    setLessonGradeFilter('all');
    setAssessmentClassroomId('all');
    setClassroomPage(1);
    setStuPage(1);
    setLessonPage(1);
    setAssessmentPage(1);
    setClassroomError('');
    setClassroomSuccess('');
    setGradeFeedback(null);
    setYearFeedback(null);
  };

  const pagedClassrooms = filteredClassrooms.slice(
    (classroomPage - 1) * PAGE_SIZE,
    classroomPage * PAGE_SIZE
  );
  const pagedStudents = filteredStudents.slice((stuPage - 1) * PAGE_SIZE, stuPage * PAGE_SIZE);
  const pagedTeachers = filteredTeachers.slice((teacherPage - 1) * 6, teacherPage * 6);
  const pagedLessons = filteredLessons.slice(
    (lessonPage - 1) * PAGE_SIZE,
    lessonPage * PAGE_SIZE
  );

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
            className="max-w-[165px] sm:max-w-none truncate px-2.5 sm:px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
          >
            {db.academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                ปี {y.yearLabel}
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
        <div className="flex flex-wrap items-center gap-1.5">
          <span>Admin</span>
          <span>/</span>
          <span className="font-semibold text-slate-800">{ADMIN_TAB_LABELS[tab]}</span>
          <span>•</span>
          <Badge variant={isSelectedYearArchived ? 'warning' : 'primary'} size="sm" dot>
            ปีการศึกษา {selectedYear?.yearLabel ?? '-'}
            {isSelectedYearArchived ? ' (Archived)' : ''}
          </Badge>
        </div>
        {tab === 'assessment' && (
          <select
            value={contextEduLevel}
            onChange={(e) => {
              setContextEduLevel(e.target.value as 'all' | GradeCategory);
              setAssessmentClassroomId('all');
              setAssessmentPage(1);
            }}
            aria-label="กรองตามระดับการศึกษา"
            className="px-3 py-1.5 min-h-[38px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700"
          >
            <option value="all">ทุกระดับการศึกษา</option>
            <option value="kindergarten">อนุบาล (Kindergarten)</option>
            <option value="primary">ประถมศึกษา (Primary)</option>
            <option value="secondary">มัธยมศึกษา (Secondary)</option>
          </select>
        )}
      </div>

      {isSelectedYearArchived && (
        <AlertBanner
          variant="warning"
          className="mb-4"
          title={`ปีการศึกษา ${selectedYear?.yearLabel} ถูก Archive แล้ว`}
          description="สามารถดูข้อมูลย้อนหลังและส่งออกรายงานได้ แต่ไม่สามารถเพิ่มหรือแก้ไขข้อมูลในปีนี้ได้"
        />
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
        const latestBackup = backupHistory[0];

        return (
          <div className="space-y-5">
            <PageHeader
              title={`ภาพรวมระบบ — ปีการศึกษา ${selectedYear?.yearLabel ?? '-'}`}
              description="สรุปข้อมูลสำคัญของโรงเรียนและทางลัดจัดการงานประจำวัน"
              action={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setTab('structure');
                    setStructureSubTab('classrooms');
                    setShowAddClassroomModal(true);
                  }}
                  disabled={isSelectedYearArchived}
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  เพิ่มห้องเรียน
                </Button>
              }
            />

            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { label: 'นักเรียนในปีนี้', value: yearEnrollments.length, sub: 'ลงทะเบียนแล้ว' },
                { label: 'ครูผู้สอน', value: db.teachers.length, sub: 'ทั้งหมดในระบบ' },
                { label: 'ห้องเรียน', value: yearClassrooms.length, sub: `ปี ${selectedYear?.yearLabel}` },
                { label: 'บทเรียน', value: yearLessons.length, sub: `ปี ${selectedYear?.yearLabel}` },
                { label: 'คลังข้อสอบ (ข้อ)', value: totalQuestions, sub: 'ทุกบทเรียนในปีนี้' },
              ].map((kpi) => (
                <Card key={kpi.label} padding="sm">
                  <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
                  <div className="text-2xl font-bold text-slate-900 font-mono mt-1">{kpi.value}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{kpi.sub}</div>
                </Card>
              ))}
            </div>

            {/* Quick Actions */}
            <Card padding="md">
              <CardHeader>
                <CardTitle>ทางลัดการจัดการ (Quick Actions)</CardTitle>
                <CardDescription>เข้าถึงงานที่ใช้บ่อยได้ทันที</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  {
                    label: 'จัดการห้องเรียน',
                    desc: `${yearClassrooms.length} ห้องในปีนี้`,
                    icon: <Building2 className="w-4 h-4 text-indigo-700" />,
                    onClick: () => {
                      setTab('structure');
                      setStructureSubTab('classrooms');
                    },
                  },
                  {
                    label: 'นักเรียนและครู',
                    desc: `${yearEnrollments.length} คน / ${db.teachers.length} ครู`,
                    icon: <Users className="w-4 h-4 text-sky-700" />,
                    onClick: () => setTab('people'),
                  },
                  {
                    label: 'ส่งออกรายงาน Excel',
                    desc: 'แยกตามปีการศึกษา',
                    icon: <FileBarChart2 className="w-4 h-4 text-emerald-700" />,
                    onClick: () => setTab('reports'),
                  },
                  {
                    label: 'สำรองข้อมูล (.xlsx)',
                    desc: 'Full / เฉพาะปีการศึกษา',
                    icon: <Database className="w-4 h-4 text-slate-700" />,
                    onClick: () => setTab('backup'),
                  },
                ].map((qa) => (
                  <button
                    key={qa.label}
                    type="button"
                    onClick={qa.onClick}
                    className="min-h-[64px] p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-indigo-300 hover:shadow-xs text-left transition flex items-start justify-between gap-2 group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        {qa.icon}
                        <span className="truncate">{qa.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 truncate">{qa.desc}</div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 shrink-0 mt-0.5" />
                  </button>
                ))}
              </CardContent>
            </Card>

            <div className="grid md:grid-cols-2 gap-5">
              <Card padding="md">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-indigo-700" />
                    สัดส่วนนักเรียนตามระดับการศึกษา
                  </CardTitle>
                  <CardDescription>ข้อมูลเฉพาะปีการศึกษา {selectedYear?.yearLabel}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  <div className="flex justify-between items-center p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                    <span className="font-semibold text-amber-900">อนุบาล (Kindergarten)</span>
                    <span className="font-bold font-mono text-amber-950">{eduCounts.kindergarten} คน</span>
                  </div>
                  <div className="flex justify-between items-center p-3 rounded-xl bg-sky-50/70 border border-sky-200">
                    <span className="font-semibold text-sky-900">ประถมศึกษา (Primary)</span>
                    <span className="font-bold font-mono text-sky-950">{eduCounts.primary} คน</span>
                  </div>
                  <div className="flex justify-between items-center p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="font-semibold text-slate-900">มัธยมศึกษา (Secondary)</span>
                    <span className="font-bold font-mono text-slate-950">{eduCounts.secondary} คน</span>
                  </div>
                </CardContent>
              </Card>

              <Card padding="md">
                <CardHeader>
                  <CardTitle>กิจกรรมล่าสุดและสถานะระบบ</CardTitle>
                  <CardDescription>ภาพรวมการประเมินผลและการสำรองข้อมูล</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500">ครั้งที่ทำแบบทดสอบ</div>
                      <div className="text-xl font-bold font-mono mt-0.5 text-slate-900">
                        {yearAttempts.length}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500">บันทึกคะแนนรายบท</div>
                      <div className="text-xl font-bold font-mono mt-0.5 text-slate-900">
                        {yearScores.length}
                      </div>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-800">สถานะการสำรองข้อมูล (เซสชันนี้)</div>
                      <div className="text-slate-500 mt-0.5">
                        {latestBackup
                          ? `ล่าสุด: ${latestBackup.filename}`
                          : 'ยังไม่มีการสร้างไฟล์ Backup ในเซสชันนี้'}
                      </div>
                    </div>
                    <Badge variant={latestBackup ? 'success' : 'neutral'} size="sm">
                      {latestBackup ? 'พร้อมใช้งาน' : 'รอดำเนินการ'}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        );
      })()}

      {/* 2. STRUCTURE TAB (Academic Years, Grades, Classrooms) */}
      {tab === 'structure' && (
        <div className="space-y-5">
          <PageHeader
            title="โครงสร้างการศึกษา"
            description="จัดการปีการศึกษา ระดับชั้น และห้องเรียน (แยกข้อมูลอิสระตามปีการศึกษา)"
            action={
              structureSubTab === 'classrooms' ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isSelectedYearArchived}
                  onClick={() => {
                    setClassroomError('');
                    setShowAddClassroomModal(true);
                  }}
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  เพิ่มห้องเรียน
                </Button>
              ) : undefined
            }
          />

          {/* Sub-tabs for Structure */}
          <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 w-full sm:w-fit">
            {[
              { id: 'classrooms' as const, label: `ห้องเรียน (${yearClassrooms.length})` },
              { id: 'grades' as const, label: `ระดับชั้น (${yearGrades.length})` },
              { id: 'years' as const, label: `ปีการศึกษา (${db.academicYears.length})` },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStructureSubTab(st.id)}
                className={`flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition ${
                  structureSubTab === st.id
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {/* 2A. CLASSROOMS SUB-TAB */}
          {structureSubTab === 'classrooms' && (
            <Card padding="md" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-700" />
                  รายการห้องเรียนปีการศึกษา {selectedYear?.yearLabel ?? '-'} ({filteredClassrooms.length} ห้อง)
                </CardTitle>
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 sm:flex-none">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      value={classroomSearch}
                      onChange={(e) => {
                        setClassroomSearch(e.target.value);
                        setClassroomPage(1);
                      }}
                      placeholder="ค้นหาห้อง หรือรหัส..."
                      className="w-full sm:w-48 pl-9 pr-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="กรองห้องเรียนตามระดับชั้น"
              >
                <button
                  type="button"
                  aria-pressed={classroomGradeFilter === 'all'}
                  onClick={() => {
                    setClassroomGradeFilter('all');
                    setClassroomPage(1);
                  }}
                  className={`min-h-[44px] px-3.5 rounded-full border text-xs font-bold transition ${
                    classroomGradeFilter === 'all'
                      ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                      : 'bg-white border-slate-300 text-slate-600 hover:border-indigo-400 hover:text-indigo-700'
                  }`}
                >
                  ทุกระดับชั้น
                </button>
                {yearGrades.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={classroomGradeFilter === g.id}
                    onClick={() => {
                      setClassroomGradeFilter(g.id);
                      setClassroomPage(1);
                    }}
                    className={`min-h-[44px] px-3.5 rounded-full border text-xs font-bold transition ${
                      classroomGradeFilter === g.id
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                        : 'bg-white border-slate-300 text-slate-600 hover:border-indigo-400 hover:text-indigo-700'
                    }`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>

              {classroomSuccess && (
                <AlertBanner
                  variant="success"
                  description={classroomSuccess}
                  onClose={() => setClassroomSuccess('')}
                />
              )}

              {filteredClassrooms.length === 0 ? (
                <EmptyState
                  icon={<Building2 className="w-7 h-7" />}
                  title={`ไม่พบห้องเรียนในปีการศึกษา ${selectedYear?.yearLabel ?? '-'}`}
                  description="ลองเปลี่ยนคำค้นหา หรือกดปุ่มเพิ่มห้องเรียนเพื่อสร้างห้องใหม่"
                  action={
                    !isSelectedYearArchived ? (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setShowAddClassroomModal(true)}
                        leftIcon={<Plus className="w-4 h-4" />}
                      >
                        เพิ่มห้องเรียน
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  {/* Mobile Card List */}
                  <div className="md:hidden space-y-2.5">
                    {pagedClassrooms.map((c) => {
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
                              disabled={isSelectedYearArchived}
                              onClick={() => onToggleClassroomActive(c.id)}
                              className={`min-h-[36px] text-xs px-3 py-1 rounded-full font-semibold shrink-0 disabled:opacity-50 ${
                                c.isActive
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              {c.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                            </button>
                          </div>
                          <div className="flex justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isSelectedYearArchived}
                              onClick={() => openEditClassroomModal(c)}
                              leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                            >
                              แก้ไขห้องเรียน
                            </Button>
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
                        {pagedClassrooms.map((c) => {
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
                                  disabled={isSelectedYearArchived}
                                  onClick={() => onToggleClassroomActive(c.id)}
                                  className={`text-xs px-2.5 py-1 rounded-full font-semibold disabled:opacity-50 ${
                                    c.isActive
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {c.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                                </button>
                              </td>
                              <td className="px-3.5 py-2.5 text-right">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={isSelectedYearArchived}
                                  onClick={() => openEditClassroomModal(c)}
                                  leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                                >
                                  แก้ไข
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <PaginationBar
                    page={classroomPage}
                    totalItems={filteredClassrooms.length}
                    onPageChange={setClassroomPage}
                  />
                </>
              )}
            </Card>
          )}

          {/* 2B. GRADES SUB-TAB */}
          {structureSubTab === 'grades' && (
            <Card padding="md" className="space-y-4">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Layers className="w-5 h-5 text-indigo-700" />
                      ระดับชั้น (ปีการศึกษา {selectedYear?.yearLabel})
                    </CardTitle>
                    <CardDescription>
                      คลิกที่ป้ายระดับชั้นเพื่อเปิด/ปิดการใช้งาน หรือเพิ่มระดับชั้นใหม่ในหมวดที่ต้องการ
                    </CardDescription>
                  </div>
                  {selectedYear && !isSelectedYearArchived && (
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Plus className="w-3.5 h-3.5" />}
                      onClick={() => {
                        const missing = getMissingStandardGrades(db.grades, selectedYear.id);
                        if (missing.length === 0) {
                          setGradeFeedback({ type: 'ok', text: 'มีระดับชั้นครบ อ.1–ม.6 แล้ว' });
                          return;
                        }
                        const res = onAddMissingStandardGrades(selectedYear.id);
                        setGradeFeedback({
                          type: 'ok',
                          text: `เพิ่มระดับชั้นมาตรฐานที่ยังขาดแล้ว ${res.added} ชั้น (อ.1–ม.6)`,
                        });
                      }}
                    >
                      เพิ่ม อ.1–ม.6 ที่ยังขาด
                    </Button>
                  )}
                </div>
              </CardHeader>

              <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold max-w-md">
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
                    className={`flex-1 min-h-[38px] py-1.5 rounded-lg transition ${
                      selectedGradeCategory === cat.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {filteredGrades.length === 0 ? (
                <EmptyState
                  title="ยังไม่มีระดับชั้นในประเภทนี้"
                  description="สามารถเพิ่มระดับชั้นใหม่ได้จากแบบฟอร์มด้านล่าง"
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {filteredGrades.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      disabled={isSelectedYearArchived}
                      onClick={() => {
                        onToggleGradeActive(g.id);
                        setGradeFeedback({
                          type: 'ok',
                          text: `${g.isActive ? 'ปิดการใช้งาน' : 'เปิดการใช้งาน'}ระดับชั้น ${g.name} แล้ว`,
                        });
                      }}
                      title="คลิกเพื่อเปิด/ปิดการใช้งานระดับชั้นนี้"
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition disabled:opacity-50 ${
                        g.isActive
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-400 border-slate-200 line-through hover:bg-slate-200'
                      }`}
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 max-w-md pt-2 border-t border-slate-100">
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
                  className="flex-1 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                />
                <Button
                  variant="primary"
                  size="md"
                  disabled={isSelectedYearArchived}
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
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  เพิ่มชั้น
                </Button>
              </div>

              {gradeFeedback && (
                <AlertBanner
                  variant={gradeFeedback.type === 'ok' ? 'success' : 'error'}
                  description={gradeFeedback.text}
                  onClose={() => setGradeFeedback(null)}
                />
              )}
            </Card>
          )}

          {/* 2C. ACADEMIC YEARS SUB-TAB */}
          {structureSubTab === 'years' && (
            <Card padding="md" className="space-y-4">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-indigo-700" />
                  ปีการศึกษา (ตั้งปีหลัก / Archive / ลบ)
                </CardTitle>
                <CardDescription>
                  คลิกที่ปีการศึกษาเพื่อสลับดูข้อมูล หรือตั้งค่าปีหลักและ Archive
                </CardDescription>
              </CardHeader>

              {yearFeedback && (
                <AlertBanner
                  variant={yearFeedback.type === 'ok' ? 'success' : 'error'}
                  description={yearFeedback.text}
                  onClose={() => setYearFeedback(null)}
                />
              )}

              <div className="space-y-2.5">
                {db.academicYears.map((y) => (
                  <div
                    key={y.id}
                    className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border text-xs ${
                      y.id === selectedYear?.id
                        ? 'border-indigo-300 bg-indigo-50/50'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectYear(y.id)}
                      className="font-bold text-sm text-slate-900 text-left flex flex-wrap items-center gap-2 min-h-[36px]"
                    >
                      <span>ปีการศึกษา {y.yearLabel}</span>
                      {y.isActive && <Badge variant="success" size="sm">ปีหลัก</Badge>}
                      {y.status === 'archived' && <Badge variant="warning" size="sm">Archived</Badge>}
                      {y.id === selectedYear?.id && <Badge variant="primary" size="sm">กำลังดู</Badge>}
                    </button>
                    <div className="flex flex-wrap gap-2">
                      {!y.isActive && y.status !== 'archived' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            onSetActiveAcademicYear(y.id);
                            setYearFeedback({
                              type: 'ok',
                              text: `ตั้งปีการศึกษา ${y.yearLabel} เป็นปีหลักแล้ว`,
                            });
                          }}
                        >
                          ตั้งเป็นปีหลัก
                        </Button>
                      )}
                      {!y.isActive && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (y.status === 'archived') {
                              const res = onToggleArchiveAcademicYear(y.id);
                              if (!res.ok) {
                                setYearFeedback({ type: 'err', text: res.error ?? 'ดำเนินการไม่สำเร็จ' });
                              } else {
                                setYearFeedback({
                                  type: 'ok',
                                  text: `กู้คืนปีการศึกษา ${y.yearLabel} แล้ว`,
                                });
                              }
                            } else {
                              setArchiveYearTargetId(y.id);
                            }
                          }}
                        >
                          {y.status === 'archived' ? 'กู้คืน' : 'Archive'}
                        </Button>
                      )}
                      {!y.isActive && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => setDeleteYearTargetId(y.id)}
                        >
                          ลบ
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-2 max-w-md pt-2 border-t border-slate-100">
                <input
                  value={newYear}
                  onChange={(e) => {
                    setNewYear(e.target.value);
                    setYearFeedback(null);
                  }}
                  placeholder="เพิ่มปีการศึกษา เช่น 2570"
                  className="flex-1 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                />
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => {
                    if (!newYear.trim()) {
                      setYearFeedback({ type: 'err', text: 'กรุณากรอกปีการศึกษา' });
                      return;
                    }
                    const res = onAddAcademicYear(newYear);
                    if (!res.ok) {
                      setYearFeedback({ type: 'err', text: res.error ?? 'เพิ่มปีการศึกษาไม่สำเร็จ' });
                      return;
                    }
                    setYearFeedback({
                      type: 'ok',
                      text: `เพิ่มปีการศึกษา ${newYear.trim()} เรียบร้อยแล้ว`,
                    });
                    setNewYear('');
                  }}
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  เพิ่มปีการศึกษา
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* 3. PEOPLE TAB */}
      {tab === 'people' && (
        <div className="space-y-4">
          <PageHeader
            title="บุคลากรและนักเรียน"
            description={`จัดการรายชื่อ การย้ายห้อง และสิทธิ์การสอนในปีการศึกษา ${selectedYear?.yearLabel ?? '-'}`}
          />

          <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setPeopleSubTab('students')}
              className={`flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition ${
                peopleSubTab === 'students'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              นักเรียน & การลงทะเบียน ({filteredStudents.length})
            </button>
            <button
              type="button"
              onClick={() => setPeopleSubTab('teachers')}
              className={`flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition ${
                peopleSubTab === 'teachers'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              ครู & การมอบหมาย ({db.teachers.length})
            </button>
            <button
              type="button"
              onClick={() => setPeopleSubTab('csv_import')}
              className={`flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition ${
                peopleSubTab === 'csv_import'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              นำเข้า CSV
            </button>
            <button
              type="button"
              onClick={() => setPeopleSubTab('pin_requests')}
              className={`flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition ${
                peopleSubTab === 'pin_requests'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              คำขอรีเซ็ต PIN
            </button>
          </div>

          {peopleSubTab === 'csv_import' && selectedYear && (
            <AdminCsvImportPanel
              isSupabaseMode={isSupabaseMode}
              academicYearId={selectedYear.id}
              academicYearLabel={selectedYear.yearLabel}
              classrooms={db.classrooms}
              existingStudents={db.students}
              onImportStudentsLocal={onImportStudentsBatchLocal}
            />
          )}

          {peopleSubTab === 'pin_requests' && (
            <PinResetRequestsPanel
              isSupabaseMode={isSupabaseMode}
              onListRequests={onListPinResetRequests}
              onApprove={onApprovePinResetRequest}
              onReject={onRejectPinResetRequest}
            />
          )}

          {peopleSubTab === 'teachers' && (
            <Card padding="md" className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-indigo-700" />
                  กำหนดสิทธิ์ระดับชั้นและห้องเรียนให้ครู
                </CardTitle>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    value={teacherSearch}
                    onChange={(e) => {
                      setTeacherSearch(e.target.value);
                      setTeacherPage(1);
                    }}
                    placeholder="ค้นหาชื่อครู..."
                    className="w-full sm:w-56 pl-9 pr-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {teacherFeedback && (
                <AlertBanner
                  variant={teacherFeedback.type === 'ok' ? 'success' : 'error'}
                  description={teacherFeedback.text}
                  onClose={() => setTeacherFeedback(null)}
                />
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!teacherName.trim()) {
                    setTeacherFeedback({ type: 'err', text: 'กรุณากรอกชื่อคุณครู' });
                    return;
                  }
                  if (modeLabel === 'Supabase' && (!teacherEmail.trim() || teacherPassword.length < 12)) {
                    setTeacherFeedback({ type: 'err', text: 'กรอกอีเมลและรหัสผ่านอย่างน้อย 12 ตัวอักษร' });
                    return;
                  }
                  try {
                    await onAddTeacher(teacherName.trim(), [], [], modeLabel === 'Supabase' ? { email: teacherEmail, password: teacherPassword } : undefined);
                    setTeacherFeedback({ type: 'ok', text: `สร้างบัญชีครู "${teacherName.trim()}" เรียบร้อยแล้ว` });
                    setTeacherName(''); setTeacherEmail(''); setTeacherPassword('');
                  } catch (error) {
                    setTeacherFeedback({ type: 'err', text: error instanceof Error ? error.message : 'สร้างบัญชีครูไม่สำเร็จ' });
                  }
                }}
                className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center"
              >
                <input
                  value={teacherName}
                  onChange={(e) => {
                    setTeacherName(e.target.value);
                    setTeacherFeedback(null);
                  }}
                  placeholder="ชื่อคุณครูใหม่..."
                  className="flex-1 min-w-48 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                />
                {modeLabel === 'Supabase' && <>
                  <input type="email" required autoComplete="off" value={teacherEmail} onChange={(e) => setTeacherEmail(e.target.value)} placeholder="อีเมลบัญชีครู" className="flex-1 min-w-48 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm" />
                  <input type="password" required minLength={12} autoComplete="new-password" value={teacherPassword} onChange={(e) => setTeacherPassword(e.target.value)} placeholder="รหัสผ่านชั่วคราว (12+ ตัว)" className="flex-1 min-w-48 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm" />
                </>}
                <Button type="submit" variant="primary" size="md" leftIcon={<UserPlus className="w-4 h-4" />}>
                  สร้างบัญชีครู
                </Button>
              </form>

              {filteredTeachers.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-7 h-7" />}
                  title="ไม่พบรายชื่อครู"
                  description="ลองค้นหาด้วยคำอื่น หรือสร้างบัญชีครูใหม่ด้านบน"
                />
              ) : (
                <>
                  <div className="divide-y divide-slate-100 space-y-4">
                    {pagedTeachers.map((t) => {
                      const yearAssign = getTeacherAssignmentForYear(t, selectedYear?.id ?? '');
                      const gradeGroups = (['kindergarten', 'primary', 'secondary'] as const)
                        .map((cat) => ({
                          cat,
                          label: cat === 'kindergarten' ? 'อนุบาล' : cat === 'primary' ? 'ประถมศึกษา' : 'มัธยมศึกษา',
                          grades: activeGrades.filter((g) => g.category === cat),
                        }))
                        .filter((gr) => gr.grades.length > 0);
                      const gradeByIdForRooms = new Map(yearGrades.map((g) => [g.id, g]));
                      const roomGroups = (['kindergarten', 'primary', 'secondary'] as const)
                        .map((cat) => ({
                          cat,
                          label: cat === 'kindergarten' ? 'อนุบาล' : cat === 'primary' ? 'ประถมศึกษา' : 'มัธยมศึกษา',
                          rooms: yearClassrooms.filter((c) => gradeByIdForRooms.get(c.gradeId)?.category === cat),
                        }))
                        .filter((gr) => gr.rooms.length > 0);
                      return (
                        <div key={t.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-bold text-sm text-slate-900">
                              {t.fullName}{' '}
                              <span className="text-xs font-normal text-slate-500">
                                (สิทธิ์ปีการศึกษา {selectedYear?.yearLabel})
                              </span>
                            </div>
                            <span className="flex items-center gap-2">
                              <Badge variant="neutral" size="sm">
                                {yearAssign.assignedGradeIds.length} ระดับชั้น •{' '}
                                {yearAssign.assignedClassroomIds.length} ห้อง
                              </Badge>
                              <button
                                type="button"
                                disabled={isSelectedYearArchived}
                                onClick={() => { setResetTeacherTarget({ id: t.id, fullName: t.fullName }); setNewTeacherPassword(''); }}
                                aria-label={`ตั้งรหัสผ่านใหม่ให้ครู ${t.fullName}`}
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 px-3 rounded-xl border border-amber-200 bg-white text-amber-700 text-xs font-bold hover:bg-amber-50 disabled:opacity-50 transition"
                              >
                                <KeyRound className="w-4 h-4" aria-hidden="true" />
                                รีเซ็ตรหัสผ่าน
                              </button>
                              <button
                                type="button"
                                disabled={isSelectedYearArchived}
                                onClick={() => setDeleteTeacherTarget({ id: t.id, fullName: t.fullName })}
                                aria-label={`ลบบัญชีครู ${t.fullName}`}
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 px-3 rounded-xl border border-rose-200 bg-white text-rose-600 text-xs font-bold hover:bg-rose-50 disabled:opacity-50 transition"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                                ลบครู
                              </button>
                            </span>
                          </div>

                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <div className="text-[11px] font-semibold text-slate-500">
                                1) ระดับชั้นที่สร้างบทเรียนได้ (ปี {selectedYear?.yearLabel}):
                              </div>
                              <span className="text-[11px] font-bold text-slate-400 shrink-0">
                                เลือกแล้ว {yearAssign.assignedGradeIds.length}/{activeGrades.length}
                              </span>
                            </div>
                            {activeGrades.length === 0 ? (
                              <p className="text-xs text-slate-500">ยังไม่มีระดับชั้นที่เปิดใช้งานในปีนี้</p>
                            ) : (
                              <div className="space-y-2">
                                {gradeGroups.map((gr) => (
                                  <div key={gr.cat} className="flex flex-wrap items-center gap-1.5">
                                    <span className="w-[86px] shrink-0 text-[11px] font-bold text-slate-500">{gr.label}</span>
                                    {gr.grades.map((g) => {
                                      const hasGrade = yearAssign.assignedGradeIds.includes(g.id);
                                      return (
                                        <button
                                          key={g.id}
                                          type="button"
                                          disabled={isSelectedYearArchived}
                                          aria-pressed={hasGrade}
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
                                          className={`min-h-[40px] min-w-[44px] text-xs px-3 py-1.5 rounded-lg border transition disabled:opacity-50 ${
                                            hasGrade
                                              ? 'bg-indigo-600 text-white border-indigo-600 font-semibold shadow-xs'
                                              : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
                                          }`}
                                        >
                                          {g.name}
                                        </button>
                                      );
                                    })}
                                    <button
                                      type="button"
                                      disabled={isSelectedYearArchived}
                                      onClick={() => {
                                        const nextGrades = Array.from(new Set([...yearAssign.assignedGradeIds, ...gr.grades.map((g) => g.id)]));
                                        onUpdateTeacherAssignments(
                                          t.id,
                                          selectedYear?.id ?? '',
                                          nextGrades,
                                          yearAssign.assignedClassroomIds
                                        );
                                      }}
                                      className="min-h-[40px] px-2 text-[11px] font-bold text-indigo-600 hover:underline disabled:opacity-50"
                                    >
                                      เลือกทั้งกลุ่ม
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <div className="text-[11px] font-semibold text-slate-500">
                                2) ห้องเรียนที่รับผิดชอบ (ปี {selectedYear?.yearLabel}):
                              </div>
                              <span className="text-[11px] font-bold text-slate-400 shrink-0">
                                เลือกแล้ว {yearAssign.assignedClassroomIds.length}/{yearClassrooms.length}
                              </span>
                            </div>
                            {yearClassrooms.length === 0 ? (
                              <p className="text-xs text-slate-500">ยังไม่มีห้องเรียนในปีนี้</p>
                            ) : (
                              <div className="space-y-2">
                                {roomGroups.map((gr) => (
                                  <div key={gr.cat} className="flex flex-wrap items-center gap-1.5">
                                    <span className="w-[86px] shrink-0 text-[11px] font-bold text-slate-500">{gr.label}</span>
                                    {gr.rooms.map((c) => {
                                      const hasRoom = yearAssign.assignedClassroomIds.includes(c.id);
                                      return (
                                        <button
                                          key={c.id}
                                          type="button"
                                          disabled={isSelectedYearArchived}
                                          aria-pressed={hasRoom}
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
                                          className={`min-h-[40px] min-w-[44px] text-xs px-3 py-1.5 rounded-lg border transition disabled:opacity-50 ${
                                            hasRoom
                                              ? 'bg-indigo-600 text-white border-indigo-600 font-semibold shadow-xs'
                                              : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
                                          }`}
                                        >
                                          {c.roomName}
                                        </button>
                                      );
                                    })}
                                    <button
                                      type="button"
                                      disabled={isSelectedYearArchived}
                                      onClick={() => {
                                        const nextRooms = Array.from(new Set([...yearAssign.assignedClassroomIds, ...gr.rooms.map((c) => c.id)]));
                                        onUpdateTeacherAssignments(
                                          t.id,
                                          selectedYear?.id ?? '',
                                          yearAssign.assignedGradeIds,
                                          nextRooms
                                        );
                                      }}
                                      className="min-h-[40px] px-2 text-[11px] font-bold text-indigo-600 hover:underline disabled:opacity-50"
                                    >
                                      เลือกทั้งกลุ่ม
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <PaginationBar
                    page={teacherPage}
                    totalItems={filteredTeachers.length}
                    pageSize={6}
                    onPageChange={setTeacherPage}
                  />
                </>
              )}
            </Card>
          )}

          {peopleSubTab === 'students' && (
            <Card padding="md" className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-indigo-700" />
                  จัดการนักเรียน ย้ายห้อง และสถานะบัญชี
                </CardTitle>
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 sm:flex-none">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      value={stuSearch}
                      onChange={(e) => {
                        setStuSearch(e.target.value);
                        setStuPage(1);
                      }}
                      placeholder="ค้นหารหัส/ชื่อ..."
                      className="w-full sm:w-48 pl-9 pr-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <select
                    value={stuGradeFilter}
                    onChange={(e) => {
                      setStuGradeFilter(e.target.value);
                      setStuPage(1);
                    }}
                    aria-label="กรองตามระดับชั้น"
                    className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="all">ทุกระดับชั้น</option>
                    {activeGrades.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={stuStatusFilter}
                    onChange={(e) => {
                      setStuStatusFilter(e.target.value as 'all' | StudentStatus);
                      setStuPage(1);
                    }}
                    aria-label="กรองตามสถานะ"
                    className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="all">ทุกสถานะ</option>
                    <option value="active">ใช้งานอยู่</option>
                    <option value="suspended">ระงับ</option>
                    <option value="transferred">ย้ายห้อง/ย้ายออก</option>
                  </select>
                </div>
              </div>

              {studentFeedback && (
                <AlertBanner
                  variant={studentFeedback.type === 'ok' ? 'success' : 'error'}
                  description={studentFeedback.text}
                  onClose={() => setStudentFeedback(null)}
                />
              )}

              {filteredStudents.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-7 h-7" />}
                  title={`ไม่พบนักเรียนในปีการศึกษา ${selectedYear?.yearLabel ?? '-'}`}
                  description="ลองปรับคำค้นหา หรือตัวกรองระดับชั้นและสถานะ"
                />
              ) : (
                <>
                  {/* Mobile Card List */}
                  <div className="md:hidden space-y-2.5">
                    {pagedStudents.map(({ student: stu, enrollment }) => (
                      <div
                        key={stu.id}
                        className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {stu.firstName} {stu.lastName}
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <Badge variant="neutral" size="sm" className="font-mono">
                              {stu.studentCode}
                            </Badge>
                            <button
                              type="button"
                              disabled={isSelectedYearArchived}
                              onClick={() => { setResetStudentTarget({ studentId: stu.id, name: `${stu.firstName} ${stu.lastName}`, code: stu.studentCode }); setNewStudentPin(''); }}
                              aria-label={`ตั้ง PIN ใหม่ให้นักเรียน ${stu.firstName} ${stu.lastName}`}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-amber-200 bg-white text-amber-700 hover:bg-amber-50 disabled:opacity-50 transition"
                            >
                              <KeyRound className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isSelectedYearArchived}
                              onClick={() => setDeleteStudentTarget({
                                studentId: stu.id,
                                name: `${stu.firstName} ${stu.lastName}`,
                                code: stu.studentCode,
                                roomName: yearClassrooms.find((c) => c.id === enrollment.classroomId)?.roomName ?? '',
                              })}
                              aria-label={`ลบบัญชีนักเรียน ${stu.firstName} ${stu.lastName}`}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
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
                              onChange={(e) => {
                                onTransferOrUpdateStudent(stu.id, {
                                  classroomId: e.target.value,
                                  academicYearId: selectedYear?.id,
                                });
                                setStudentFeedback({
                                  type: 'ok',
                                  text: `อัปเดตห้องเรียนของ ${stu.firstName} ${stu.lastName} เรียบร้อยแล้ว`,
                                });
                              }}
                              className="w-full px-2.5 py-2 min-h-[40px] rounded-xl border border-slate-300 text-xs bg-white disabled:opacity-50"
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
                              onChange={(e) => {
                                const nextStatus = e.target.value as StudentStatus;
                                if (nextStatus === 'suspended') {
                                  setPendingSuspendStudent({
                                    studentId: stu.id,
                                    name: `${stu.firstName} ${stu.lastName}`,
                                  });
                                  return;
                                }
                                onTransferOrUpdateStudent(stu.id, {
                                  status: nextStatus,
                                  academicYearId: selectedYear?.id,
                                });
                                setStudentFeedback({
                                  type: 'ok',
                                  text: `อัปเดตสถานะของ ${stu.firstName} ${stu.lastName} เรียบร้อยแล้ว`,
                                });
                              }}
                              className="w-full px-2.5 py-2 min-h-[40px] rounded-xl border border-slate-300 text-xs bg-white disabled:opacity-50"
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
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                        <tr>
                          <th className="px-3 py-2.5 rounded-l-xl">รหัส</th>
                          <th className="px-3 py-2.5">ชื่อ-นามสกุล</th>
                          <th className="px-3 py-2.5">ห้องเรียน (ปี {selectedYear?.yearLabel})</th>
                          <th className="px-3 py-2.5">สถานะ</th>
                          <th className="px-3 py-2.5 rounded-r-xl">จัดการ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedStudents.map(({ student: stu, enrollment }) => (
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
                                onChange={(e) => {
                                  onTransferOrUpdateStudent(stu.id, {
                                    classroomId: e.target.value,
                                    academicYearId: selectedYear?.id,
                                  });
                                  setStudentFeedback({
                                    type: 'ok',
                                    text: `อัปเดตห้องเรียนของ ${stu.firstName} ${stu.lastName} เรียบร้อยแล้ว`,
                                  });
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white disabled:opacity-50"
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
                                onChange={(e) => {
                                  const nextStatus = e.target.value as StudentStatus;
                                  if (nextStatus === 'suspended') {
                                    setPendingSuspendStudent({
                                      studentId: stu.id,
                                      name: `${stu.firstName} ${stu.lastName}`,
                                    });
                                    return;
                                  }
                                  onTransferOrUpdateStudent(stu.id, {
                                    status: nextStatus,
                                    academicYearId: selectedYear?.id,
                                  });
                                  setStudentFeedback({
                                    type: 'ok',
                                    text: `อัปเดตสถานะของ ${stu.firstName} ${stu.lastName} เรียบร้อยแล้ว`,
                                  });
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white disabled:opacity-50"
                              >
                                <option value="active">ใช้งานอยู่</option>
                                <option value="suspended">ระงับ</option>
                                <option value="transferred">ย้ายห้อง/ย้ายออก</option>
                              </select>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isSelectedYearArchived}
                                onClick={() => { setResetStudentTarget({ studentId: stu.id, name: `${stu.firstName} ${stu.lastName}`, code: stu.studentCode }); setNewStudentPin(''); }}
                                aria-label={`ตั้ง PIN ใหม่ให้นักเรียน ${stu.firstName} ${stu.lastName}`}
                                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-amber-200 bg-white text-amber-700 text-xs font-bold hover:bg-amber-50 disabled:opacity-50 transition"
                              >
                                <KeyRound className="w-4 h-4" aria-hidden="true" />
                                รีเซ็ต PIN
                              </button>
                              <button
                                type="button"
                                disabled={isSelectedYearArchived}
                                onClick={() => setDeleteStudentTarget({
                                  studentId: stu.id,
                                  name: `${stu.firstName} ${stu.lastName}`,
                                  code: stu.studentCode,
                                  roomName: db.classrooms.find((c) => c.id === enrollment.classroomId)?.roomName ?? '',
                                })}
                                aria-label={`ลบบัญชีนักเรียน ${stu.firstName} ${stu.lastName}`}
                                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-rose-200 bg-white text-rose-600 text-xs font-bold hover:bg-rose-50 disabled:opacity-50 transition"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                                ลบ
                              </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <PaginationBar
                    page={stuPage}
                    totalItems={filteredStudents.length}
                    onPageChange={setStuPage}
                  />
                </>
              )}
            </Card>
          )}
        </div>
      )}

      {/* 4. LEARNING TAB */}
      {tab === 'learning' && (
        <div className="space-y-4">
          <PageHeader
            title="การจัดการเรียนรู้"
            description={`ควบคุมบทเรียน สถานะการเผยแพร่ และนโยบายเฉลย ปีการศึกษา ${selectedYear?.yearLabel ?? '-'}`}
          />

          <Card padding="md" className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <CardTitle>บทเรียนทั้งหมด ({filteredLessons.length} บท)</CardTitle>
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 sm:flex-none">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    value={lessonSearch}
                    onChange={(e) => {
                      setLessonSearch(e.target.value);
                      setLessonPage(1);
                    }}
                    placeholder="ค้นหาบทเรียน/วิชา..."
                    className="w-full sm:w-48 pl-9 pr-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <select
                  value={lessonGradeFilter}
                  onChange={(e) => {
                    setLessonGradeFilter(e.target.value);
                    setLessonPage(1);
                  }}
                  aria-label="กรองตามระดับชั้น"
                  className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="all">ทุกระดับชั้น</option>
                  {yearGrades.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <select
                  value={lessonStatusFilter}
                  onChange={(e) => {
                    setLessonStatusFilter(e.target.value as 'all' | LessonStatus);
                    setLessonPage(1);
                  }}
                  aria-label="กรองตามสถานะบทเรียน"
                  className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="all">ทุกสถานะ</option>
                  <option value="published">เผยแพร่</option>
                  <option value="draft">ฉบับร่าง</option>
                  <option value="archived">ปิดเผยแพร่</option>
                </select>
              </div>
            </div>

            {lessonFeedback && (
              <AlertBanner
                variant={lessonFeedback.type === 'ok' ? 'success' : 'error'}
                description={lessonFeedback.text}
                onClose={() => setLessonFeedback(null)}
              />
            )}

            {filteredLessons.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="w-7 h-7" />}
                title={`ไม่พบบทเรียนในปีการศึกษา ${selectedYear?.yearLabel ?? '-'}`}
                description="ลองปรับคำค้นหาหรือตัวกรอง"
              />
            ) : (
              <>
                <div className="divide-y divide-slate-100">
                  {pagedLessons.map((les) => {
                    const targetLabel = les.publishToAllClassroomsInGrade
                      ? `ทุกห้องใน ${les.gradeLabel}`
                      : les.targetClassroomIds
                          .map((cid) => yearClassrooms.find((c) => c.id === cid)?.roomName)
                          .filter(Boolean)
                          .join(', ') || '-';
                    return (
                      <div
                        key={les.id}
                        className="py-3.5 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-indigo-700">
                            <span>{les.gradeLabel}</span>
                            <span>•</span>
                            <span>บทที่ {les.chapterNumber}</span>
                            <span>•</span>
                            <span>{les.subject}</span>
                          </div>
                          <div className="text-sm font-bold text-slate-900 mt-0.5">{les.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            ห้องเป้าหมาย: {targetLabel} • {les.exercises.length} ข้อ
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 shrink-0">
                          <select
                            disabled={isSelectedYearArchived}
                            value={les.explanationPolicy}
                            onChange={(e) => {
                              onUpdateLessonExplanationPolicy(
                                les.id,
                                e.target.value as ExplanationPolicy
                              );
                              setLessonFeedback({
                                type: 'ok',
                                text: `อัปเดตนโยบายเฉลยของ "${les.title}" แล้ว`,
                              });
                            }}
                            aria-label={`นโยบายเฉลย ${les.title}`}
                            className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 text-xs bg-white font-semibold disabled:opacity-50"
                          >
                            <option value="answer_and_explanation">แสดงเฉลย + คำอธิบาย</option>
                            <option value="answer_only">แสดงเฉพาะเฉลย</option>
                            <option value="hidden">ซ่อนเฉลย</option>
                          </select>
                          <select
                            disabled={isSelectedYearArchived}
                            value={les.status}
                            onChange={(e) => {
                              const res = onUpdateLessonStatus(les.id, e.target.value as LessonStatus);
                              if (!res.ok) {
                                setLessonFeedback({
                                  type: 'err',
                                  text: res.error ?? 'ไม่สามารถเปลี่ยนสถานะบทเรียนได้',
                                });
                              } else {
                                setLessonFeedback({
                                  type: 'ok',
                                  text: `อัปเดตสถานะบทเรียน "${les.title}" แล้ว`,
                                });
                              }
                            }}
                            aria-label={`สถานะบทเรียน ${les.title}`}
                            className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 text-xs bg-white font-semibold disabled:opacity-50"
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
                <PaginationBar
                  page={lessonPage}
                  totalItems={filteredLessons.length}
                  onPageChange={setLessonPage}
                />
              </>
            )}
          </Card>
        </div>
      )}

      {/* 5. ASSESSMENT TAB */}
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
        const q = assessmentSearch.trim().toLowerCase();
        const leaderboardStudents = db.students
          .filter((s) => {
            const enr = yearEnrollments.find((e) => e.studentId === s.id);
            if (!enr || enr.status !== 'active') return false;
            if (
              contextEduLevel !== 'all' &&
              yearGrades.find((g) => g.id === enr.gradeId)?.category !== contextEduLevel
            ) {
              return false;
            }
            if (assessmentClassroomId !== 'all' && enr.classroomId !== assessmentClassroomId)
              return false;
            if (q) {
              return (
                s.firstName.toLowerCase().includes(q) ||
                s.lastName.toLowerCase().includes(q) ||
                s.studentCode.toLowerCase().includes(q)
              );
            }
            return true;
          })
          .sort((a, b) => b.totalScore - a.totalScore);

        const pagedLeaderboard = leaderboardStudents.slice(
          (assessmentPage - 1) * PAGE_SIZE,
          assessmentPage * PAGE_SIZE
        );

        return (
          <div className="space-y-5">
            <PageHeader
              title="การประเมินผล"
              description={`สรุปผลการทำแบบทดสอบและอันดับคะแนนนักเรียน ปีการศึกษา ${selectedYear?.yearLabel ?? '-'}`}
            />

            <div className="grid sm:grid-cols-3 gap-3">
              <Card padding="sm">
                <div className="text-xs text-slate-500">
                  คลังข้อสอบในระบบ (ปี {selectedYear?.yearLabel})
                </div>
                <div className="text-2xl font-bold font-mono mt-1 text-slate-900">
                  {yearLessons.reduce((s, l) => s + l.exercises.length, 0)} ข้อ
                </div>
              </Card>
              <Card padding="sm">
                <div className="text-xs text-slate-500">ครั้งที่ทำแบบทดสอบ</div>
                <div className="text-2xl font-bold font-mono mt-1 text-slate-900">
                  {scopedAttempts.length} ครั้ง
                </div>
              </Card>
              <Card padding="sm">
                <div className="text-xs text-slate-500">ห้องเรียนที่ตรวจวัด</div>
                <div className="text-2xl font-bold font-mono mt-1 text-slate-900">
                  {scopedRooms.length} ห้อง
                </div>
              </Card>
            </div>

            <Card padding="md" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <CardTitle>อันดับและคะแนนนักเรียน (ปีการศึกษา {selectedYear?.yearLabel})</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 sm:flex-none">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      value={assessmentSearch}
                      onChange={(e) => {
                        setAssessmentSearch(e.target.value);
                        setAssessmentPage(1);
                      }}
                      placeholder="ค้นหานักเรียน..."
                      className="w-full sm:w-44 pl-9 pr-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <select
                    value={assessmentClassroomId}
                    onChange={(e) => {
                      setAssessmentClassroomId(e.target.value);
                      setAssessmentPage(1);
                    }}
                    aria-label="กรองตามห้องเรียน"
                    className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                  >
                    <option value="all">ทุกห้องเรียนในปีนี้</option>
                    {scopedRooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.roomName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {leaderboardStudents.length === 0 ? (
                <EmptyState
                  icon={<ClipboardCheck className="w-7 h-7" />}
                  title="ยังไม่มีข้อมูลคะแนนในขอบเขตที่เลือก"
                  description="ลองเปลี่ยนห้องเรียนหรือคำค้นหา"
                />
              ) : (
                <>
                  {/* Mobile Card List */}
                  <div className="md:hidden space-y-2">
                    {pagedLeaderboard.map((stu, idx) => {
                      const rank = (assessmentPage - 1) * PAGE_SIZE + idx + 1;
                      return (
                        <div
                          key={stu.id}
                          className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-xs font-bold text-slate-500 shrink-0">
                              #{rank}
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
                      );
                    })}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                        <tr>
                          <th className="px-3 py-2.5 rounded-l-xl">อันดับ</th>
                          <th className="px-3 py-2.5">รหัส</th>
                          <th className="px-3 py-2.5">ชื่อ-นามสกุล</th>
                          <th className="px-3 py-2.5 rounded-r-xl text-right">คะแนนสะสม</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedLeaderboard.map((stu, idx) => {
                          const rank = (assessmentPage - 1) * PAGE_SIZE + idx + 1;
                          return (
                            <tr key={stu.id}>
                              <td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-600">
                                #{rank}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-xs text-slate-500">
                                {stu.studentCode}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-slate-900">
                                {stu.firstName} {stu.lastName}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold font-mono text-blue-700">
                                {stu.totalScore}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <PaginationBar
                    page={assessmentPage}
                    totalItems={leaderboardStudents.length}
                    onPageChange={setAssessmentPage}
                  />
                </>
              )}
            </Card>
          </div>
        );
      })()}

      {/* 6. REPORTS TAB */}
      {tab === 'reports' && (
        <div className="space-y-4">
          <ReportsPanel
            db={db}
            lessons={db.lessons.filter((l) => !selectedYear || l.academicYearId === selectedYear.id)}
            students={filteredStudents.map((item) => item.student)}
            scopeLabel={`โรงเรียน ${db.school.name} • ปี ${selectedYear?.yearLabel ?? '-'}`}
          />
          <PageHeader
            title={`รายงานผลการเรียนและโครงสร้าง (ปีการศึกษา ${selectedYear?.yearLabel ?? '-'})`}
            description="ส่งออกเป็นไฟล์ Excel (.xlsx) ตามปีการศึกษาที่เลือกโดยไม่ปะปนข้ามปี"
            action={
              <Button
                variant="primary"
                size="sm"
                loading={isExportingReport}
                leftIcon={<Download className="w-4 h-4" />}
                onClick={async () => {
                  setReportFeedback(null);
                  setIsExportingReport(true);
                  try {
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
                    setReportFeedback({
                      type: 'ok',
                      text: `ส่งออกรายงานปีการศึกษา ${yrLabel} เป็นไฟล์ .xlsx เรียบร้อยแล้ว`,
                    });
                  } catch (err) {
                    setReportFeedback({
                      type: 'err',
                      text: err instanceof Error ? err.message : 'ไม่สามารถส่งออกรายงานได้',
                    });
                  } finally {
                    setIsExportingReport(false);
                  }
                }}
              >
                Export Excel (.xlsx)
              </Button>
            }
          />

          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl w-full sm:w-fit text-xs font-semibold">
              {[
                { id: 'students' as const, label: 'รายงานนักเรียน' },
                { id: 'classrooms' as const, label: 'รายงานห้องเรียน' },
                { id: 'quizzes' as const, label: 'รายงานบทเรียน/แบบทดสอบ' },
              ].map((rt) => (
                <button
                  key={rt.id}
                  type="button"
                  onClick={() => {
                    setReportSubTab(rt.id);
                    setReportFeedback(null);
                  }}
                  className={`flex-1 sm:flex-none min-h-[38px] px-3 py-1.5 rounded-lg transition ${
                    reportSubTab === rt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {rt.label}
                </button>
              ))}
            </div>

            {reportFeedback && (
              <AlertBanner
                variant={reportFeedback.type === 'ok' ? 'success' : 'error'}
                description={reportFeedback.text}
                onClose={() => setReportFeedback(null)}
              />
            )}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              {reportSubTab === 'students' &&
                `พร้อมส่งออกข้อมูลนักเรียนในปี ${selectedYear?.yearLabel} จำนวน ${filteredStudents.length} คน`}
              {reportSubTab === 'classrooms' &&
                `พร้อมส่งออกข้อมูลห้องเรียนในปี ${selectedYear?.yearLabel} จำนวน ${yearClassrooms.length} ห้อง`}
              {reportSubTab === 'quizzes' &&
                `พร้อมส่งออกข้อมูลบทเรียนและแบบทดสอบในปี ${selectedYear?.yearLabel} จำนวน ${yearLessons.length} บท`}
            </div>
          </Card>
        </div>
      )}

      {/* 7. BACKUP & RESTORE TAB */}
      {tab === 'backup' && (
        <div className="space-y-5">
          <PageHeader
            title="สำรองและกู้คืนข้อมูลด้วย Excel (.xlsx)"
            description="ไฟล์ Excel ใช้เป็นไฟล์สำรองเท่านั้น • Supabase เป็นฐานข้อมูลหลัก • ไม่ส่งออก PIN/Password/Secret"
            action={
              <Badge variant="neutral" size="md">
                <Clock3 className="w-3.5 h-3.5 text-indigo-700" />
                {modeLabel} • Scheduler 23:00 น.
              </Badge>
            }
          />

          <Card padding="md" className="space-y-4">
            {backupFeedback && (
              <AlertBanner
                variant={backupFeedback.type === 'ok' ? 'success' : 'error'}
                description={backupFeedback.text}
                onClose={() => setBackupFeedback(null)}
              />
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="text-sm font-bold text-slate-900">1. Full Backup (ทั้งโรงเรียน)</div>
                <p className="text-xs text-slate-600">
                  สำรองข้อมูลทุกปีการศึกษา ระดับชั้น ห้องเรียน ครู นักเรียน บทเรียน และคะแนนเป็นไฟล์ .xlsx
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  loading={isCreatingBackup}
                  onClick={() => setPendingBackupType('full')}
                  leftIcon={<Database className="w-4 h-4" />}
                >
                  {isCreatingBackup ? 'กำลังสร้างไฟล์ .xlsx...' : 'สร้าง Full Backup (.xlsx)'}
                </Button>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="text-sm font-bold text-slate-900">
                  2. Academic Year Backup (เฉพาะปีการศึกษา)
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={backupYearId}
                    onChange={(e) => setBackupYearId(e.target.value)}
                    aria-label="เลือกปีการศึกษาสำหรับสำรองข้อมูล"
                    className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {db.academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        ปีการศึกษา {y.yearLabel}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isCreatingBackup || !backupYearId}
                    onClick={() => setPendingBackupType('academic_year')}
                    leftIcon={<FileSpreadsheet className="w-4 h-4" />}
                  >
                    สำรองเฉพาะปีที่เลือก
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          {/* Restore Section */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-700" />
                  กู้คืนข้อมูลจากไฟล์ Excel (.xlsx)
                </CardTitle>
                <CardDescription>
                  ตรวจสอบโครงสร้าง แสดง Preview/Conflict และสร้าง Safety Backup อัตโนมัติก่อนเขียนข้อมูล
                </CardDescription>
              </div>
              <label className="cursor-pointer min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-2 transition">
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
                  <Button variant="ghost" size="sm" onClick={() => setRestorePreview(null)}>
                    ปิด Preview
                  </Button>
                </div>

                {!restorePreview.valid ? (
                  <AlertBanner variant="error" description={restorePreview.error} />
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
                      <AlertBanner
                        variant="error"
                        title="รายการที่พบข้อขัดแย้ง (จะไม่เขียนทับ):"
                        description={
                          <div className="space-y-1 text-xs mt-1">
                            {restorePreview.conflicts.map((c, i) => (
                              <div key={i}>
                                • [{c.table}] {c.reason}
                              </div>
                            ))}
                          </div>
                        }
                      />
                    )}

                    {restorePreview.skippedItems.length > 0 && (
                      <AlertBanner
                        variant="warning"
                        title="รายการที่ถูกข้าม (เนื่องจากไม่มี Credential/PIN ในไฟล์สำรอง):"
                        description={
                          <div className="space-y-1 text-xs mt-1">
                            {restorePreview.skippedItems.slice(0, 5).map((s, i) => (
                              <div key={i}>• {s.reason}</div>
                            ))}
                          </div>
                        }
                      />
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <Button variant="outline" size="sm" onClick={() => setRestorePreview(null)}>
                        ยกเลิก
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        loading={isRestoring}
                        onClick={handleConfirmRestore}
                      >
                        {isRestoring
                          ? 'กำลังสร้าง Safety Backup และกู้คืน...'
                          : 'ยืนยัน Restore (สร้าง Safety Backup ก่อน)'}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </Card>

          {/* Backup History */}
          <Card padding="md" className="space-y-3">
            <CardTitle>ประวัติ Backup ({backupHistory.length} ไฟล์)</CardTitle>

            {backupHistory.length === 0 ? (
              <EmptyState
                icon={<Database className="w-7 h-7" />}
                title="ยังไม่มีไฟล์ Backup ในเซสชันนี้"
                description='กด "สร้าง Full Backup (.xlsx)" หรือ "สำรองเฉพาะปีที่เลือก" ด้านบนเพื่อสร้างและดาวน์โหลดไฟล์'
              />
            ) : (
              <>
                <div className="md:hidden space-y-2.5">
                  {backupHistory.map((b) => (
                    <div
                      key={b.backupId}
                      className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2.5 text-xs"
                    >
                      <div>
                        <p className="font-mono font-semibold text-slate-900 break-all">{b.filename}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-slate-600">
                          <Badge variant="neutral" size="sm">{b.backupType}</Badge>
                          <span>ปี {b.academicYearLabel ?? 'ทั้งหมด'}</span>
                          <span className="font-mono">{b.totalRecords} แถว</span>
                          <span className="font-mono">{(b.sizeBytes / 1024).toFixed(1)} KB</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={() => downloadExcelArtifact(b)}
                          leftIcon={<Download className="w-3.5 h-3.5" />}
                        >
                          ดาวน์โหลด
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="flex-1"
                          onClick={() => handleSelectRestoreBytes(b.buffer, b.filename)}
                        >
                          Preview Restore
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 uppercase">
                      <tr>
                        <th className="px-3 py-2.5 rounded-l-xl">ชื่อไฟล์</th>
                        <th className="px-3 py-2.5">ประเภท</th>
                        <th className="px-3 py-2.5">ปีการศึกษา</th>
                        <th className="px-3 py-2.5">จำนวนข้อมูล</th>
                        <th className="px-3 py-2.5">ขนาด</th>
                        <th className="px-3 py-2.5 rounded-r-xl text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {backupHistory.map((b) => (
                        <tr key={b.backupId}>
                          <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                            {b.filename}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge variant="neutral" size="sm">{b.backupType}</Badge>
                          </td>
                          <td className="px-3 py-2.5">{b.academicYearLabel ?? 'ทั้งหมด'}</td>
                          <td className="px-3 py-2.5 font-mono">{b.totalRecords} แถว</td>
                          <td className="px-3 py-2.5 font-mono">
                            {(b.sizeBytes / 1024).toFixed(1)} KB
                          </td>
                          <td className="px-3 py-2.5 text-right space-x-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => downloadExcelArtifact(b)}
                              leftIcon={<Download className="w-3.5 h-3.5" />}
                            >
                              ดาวน์โหลด
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleSelectRestoreBytes(b.buffer, b.filename)}
                            >
                              Preview Restore
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>

          {auditLogs.length > 0 && (
            <Card padding="md" className="space-y-3">
              <CardTitle>Audit Log การ Backup / Restore</CardTitle>
              <div className="divide-y divide-slate-100 text-xs">
                {auditLogs.slice(0, 15).map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={log.status === 'success' ? 'success' : 'danger'} size="sm">
                        {log.status}
                      </Badge>
                      <span className="font-bold text-slate-800">{log.action}</span>
                      <span className="text-slate-500">{log.detail}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {log.timestamp.slice(0, 19).replace('T', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* 8. SETTINGS TAB */}
      {tab === 'settings' && (
        <div className="space-y-5">
          <PageHeader
            title="ตั้งค่าระบบ"
            description="แก้ไขข้อมูลโรงเรียน ตรวจสอบสิทธิ์ผู้ดูแลระบบหลัก และจัดการข้อมูลทดสอบ"
          />

          <Card padding="md" className="space-y-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <School className="w-5 h-5 text-indigo-700" /> ข้อมูลโรงเรียน
              </CardTitle>
              <CardDescription>ชื่อโรงเรียนจะแสดงในแถบเมนูและรายงาน</CardDescription>
            </CardHeader>

            {settingsFeedback && (
              <AlertBanner
                variant={settingsFeedback.type === 'ok' ? 'success' : 'error'}
                description={settingsFeedback.text}
                onClose={() => setSettingsFeedback(null)}
              />
            )}

            <div className="flex flex-col sm:flex-row gap-2 max-w-lg">
              <input
                value={schoolName}
                onChange={(e) => {
                  setSchoolName(e.target.value);
                  setSettingsFeedback(null);
                }}
                placeholder="ชื่อโรงเรียน..."
                className="flex-1 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm"
              />
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  if (!schoolName.trim()) {
                    setSettingsFeedback({ type: 'err', text: 'กรุณากรอกชื่อโรงเรียน' });
                    return;
                  }
                  onUpdateSchoolName(schoolName.trim());
                  setSettingsFeedback({ type: 'ok', text: 'บันทึกชื่อโรงเรียนเรียบร้อยแล้ว' });
                }}
              >
                บันทึกชื่อโรงเรียน
              </Button>
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-700" /> สิทธิ์ผู้ดูแลระบบหลัก (Single Admin)
              </CardTitle>
              <CardDescription>
                ระบบจำกัดสิทธิ์ผู้ดูแลระบบไว้เพียง 1 บัญชีหลัก เพื่อป้องกันการสร้างบัญชีแอดมินซ้ำหรือยกระดับสิทธิ์
              </CardDescription>
            </CardHeader>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div>
                ผู้ดูแลระบบปัจจุบัน: <span className="font-bold text-slate-900">{admin.fullName}</span>
              </div>
              <Badge variant="primary" size="sm">{modeLabel}</Badge>
            </div>
          </Card>

          <Card padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-rose-600" /> รีเซ็ตข้อมูลทดสอบ
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                ล้างข้อมูลที่แก้ไขในเครื่องนี้และกลับไปใช้ชุดข้อมูลตัวอย่างเริ่มต้น
              </p>
            </div>
            <Button variant="danger" size="md" onClick={() => setShowResetConfirm(true)}>
              รีเซ็ตข้อมูล
            </Button>
          </Card>
        </div>
      )}

      {/* Add Classroom Modal */}
      <Modal
        open={showAddClassroomModal}
        onClose={() => setShowAddClassroomModal(false)}
        title="เพิ่มห้องเรียนใหม่"
        description="สร้างห้องเรียนใหม่และรหัสเข้าห้องเรียนสำหรับนักเรียน"
        size="md"
        closeLabel="ปิดหน้าต่างเพิ่มห้องเรียน"
      >
        <form onSubmit={handleAddClassroomSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">ปีการศึกษา</label>
              <select
                value={roomYearId}
                onChange={(e) => {
                  setRoomYearId(e.target.value);
                  setClassroomError('');
                }}
                className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm bg-white"
              >
                {db.academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    ปี {y.yearLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">ระดับชั้น</label>
              <select
                value={roomGradeId}
                onChange={(e) => {
                  setRoomGradeId(e.target.value);
                  setClassroomError('');
                }}
                className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm bg-white"
              >
                {activeGrades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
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
                className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">รหัสเข้าห้องเรียน</label>
              <input
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value);
                  setClassroomError('');
                }}
                placeholder="เช่น MATH-P5C"
                className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm uppercase font-mono"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-0.5">
            <div className="font-bold text-slate-900">
              กำลังสร้างห้องเรียน {previewRoomName} ปีการศึกษา {selectedRoomYear?.yearLabel ?? '-'}
            </div>
            <div className="text-slate-600 font-mono">
              รหัสเข้าห้องเรียน: {joinCode.trim().toUpperCase() || '-'}
            </div>
          </div>

          {classroomError && <AlertBanner variant="error" description={classroomError} />}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddClassroomModal(false)}
            >
              ยกเลิก
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={isSavingClassroom}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              {isSavingClassroom ? 'กำลังตรวจสอบและบันทึก...' : 'เพิ่มห้องเรียน'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Backup Modal */}
      <Modal
        open={pendingBackupType !== null}
        onClose={() => setPendingBackupType(null)}
        title="ยืนยันการสร้างไฟล์ Backup (.xlsx)?"
        size="sm"
        closeLabel="ปิดหน้าต่างยืนยัน"
        footer={
          <>
            <Button variant="outline" onClick={() => setPendingBackupType(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const type = pendingBackupType!;
                setPendingBackupType(null);
                handleRunBackup(type);
              }}
            >
              เริ่มสร้างไฟล์
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          {pendingBackupType === 'full'
            ? 'ระบบจะรวบรวมข้อมูลทั้งโรงเรียนทุกปีการศึกษาเป็นไฟล์ Excel (.xlsx)'
            : `ระบบจะสำรองข้อมูลเฉพาะปีการศึกษา ${
                db.academicYears.find((y) => y.id === backupYearId)?.yearLabel ?? '-'
              } เป็นไฟล์ Excel (.xlsx)`}
        </p>
      </Modal>

      {/* Duplicate Classroom Modal */}
      <Modal
        open={duplicateModalClassroom !== null}
        onClose={() => setDuplicateModalClassroom(null)}
        title="พบห้องเรียนนี้อยู่ในระบบแล้ว"
        size="md"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" onClick={() => setDuplicateModalClassroom(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!duplicateModalClassroom) return;
                const target = duplicateModalClassroom;
                setDuplicateModalClassroom(null);
                setHighlightedClassroomId(target.id);
                openEditClassroomModal(target);
              }}
            >
              ดูข้อมูลห้องเรียนเดิม
            </Button>
          </>
        }
      >
        {duplicateModalClassroom && (
          <div className="space-y-4">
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
          </div>
        )}
      </Modal>

      {/* Edit Classroom Modal with Diff Preview */}
      <Modal
        open={editingClassroom !== null}
        onClose={() => setEditingClassroom(null)}
        title={editingClassroom ? `แก้ไขข้อมูลห้องเรียน ${editingClassroom.roomName}` : ''}
        size="md"
        closeLabel="ปิดหน้าต่างแก้ไขห้องเรียน"
      >
        {editingClassroom && !editConfirmStep && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ปีการศึกษา</label>
                <select
                  value={editYearId}
                  onChange={(e) => setEditYearId(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {db.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      ปี {y.yearLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ระดับชั้น</label>
                <select
                  value={editGradeId}
                  onChange={(e) => setEditGradeId(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm bg-white"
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
                  value={editRoomNumber}
                  onChange={(e) => setEditRoomNumber(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">รหัสเข้าห้องเรียน</label>
                <input
                  value={editJoinCode}
                  onChange={(e) => setEditJoinCode(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 text-sm uppercase font-mono"
                />
              </div>
            </div>

            {editError && <AlertBanner variant="error" description={editError} />}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditingClassroom(null)}>
                ยกเลิก
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setEditError('');
                  const num = Number(editRoomNumber);
                  if (!Number.isInteger(num) || num < 1 || !editJoinCode.trim()) {
                    setEditError('กรุณากรอกเลขห้องและรหัสเข้าห้องให้ถูกต้อง');
                    return;
                  }
                  setEditConfirmStep(true);
                }}
              >
                ตรวจสอบการเปลี่ยนแปลง
              </Button>
            </div>
          </div>
        )}

        {editingClassroom && editConfirmStep && (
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
                  {db.grades.find((g) => g.id === editGradeId)?.name ?? '-'}/{editRoomNumber} • ปี{' '}
                  {db.academicYears.find((y) => y.id === editYearId)?.yearLabel ?? '-'} • รหัส{' '}
                  {editJoinCode.trim().toUpperCase()}
                </span>
              </div>
              <div className="text-[11px] text-emerald-700">
                * ความสัมพันธ์กับนักเรียน ครู และบทเรียนเดิมจะยังคงอยู่ครบถ้วน
              </div>
            </div>

            {editError && <AlertBanner variant="error" description={editError} />}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditConfirmStep(false)}>
                ย้อนกลับ
              </Button>
              <Button
                variant="primary"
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
              >
                ยืนยันการแก้ไข
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Archive Academic Year Confirmation Modal */}
      <Modal
        open={archiveYearTargetId !== null}
        onClose={() => setArchiveYearTargetId(null)}
        title="ยืนยันการ Archive ปีการศึกษา?"
        size="sm"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" onClick={() => setArchiveYearTargetId(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!archiveYearTargetId) return;
                const res = onToggleArchiveAcademicYear(archiveYearTargetId);
                if (!res.ok) {
                  setYearFeedback({ type: 'err', text: res.error ?? 'ดำเนินการไม่สำเร็จ' });
                } else {
                  setYearFeedback({ type: 'ok', text: 'Archive ปีการศึกษาเรียบร้อยแล้ว' });
                }
                setArchiveYearTargetId(null);
              }}
            >
              ยืนยัน Archive
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          เมื่อ Archive ปีการศึกษา{' '}
          <span className="font-bold">
            {db.academicYears.find((y) => y.id === archiveYearTargetId)?.yearLabel ?? '-'}
          </span>{' '}
          แล้ว ข้อมูลในปีนี้จะเปลี่ยนเป็นโหมดอ่านอย่างเดียว (สามารถกู้คืนภายหลังได้)
        </p>
      </Modal>

      {/* Safe Delete Academic Year Modal with Impact Summary */}
      <Modal
        open={deleteYearTargetId !== null}
        onClose={() => setDeleteYearTargetId(null)}
        title={`ยืนยันการลบปีการศึกษา ${
          db.academicYears.find((y) => y.id === deleteYearTargetId)?.yearLabel ?? ''
        }`}
        size="md"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteYearTargetId(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!deleteYearTargetId) return;
                const res = onDeleteAcademicYearSafely(deleteYearTargetId);
                if (!res.ok) {
                  setYearFeedback({ type: 'err', text: res.error ?? 'ลบไม่สำเร็จ' });
                } else {
                  setYearFeedback({ type: 'ok', text: 'ลบปีการศึกษาเรียบร้อยแล้ว' });
                }
                setDeleteYearTargetId(null);
              }}
            >
              ยืนยันลบเฉพาะปีนี้
            </Button>
          </>
        }
      >
        {deleteYearTargetId && (() => {
          const impact = getAcademicYearImpact(deleteYearTargetId);
          return (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  ข้อมูลที่จะถูกลบในเฉพาะปีนี้:
                </div>
                <div>• ระดับชั้น: {impact.grades} รายการ</div>
                <div>• ห้องเรียน: {impact.classrooms} ห้อง</div>
                <div>• การลงทะเบียนนักเรียน: {impact.enrollments} รายการ</div>
                <div>• บทเรียน: {impact.lessons} บท</div>
                <div>• คะแนน: {impact.scores} รายการ</div>
              </div>
              <p className="text-xs text-slate-600">
                แนะนำให้สร้าง Backup (.xlsx) หรือใช้โหมด Archive แทนการลบจริง
                การลบนี้จะไม่กระทบข้อมูลของปีการศึกษาอื่น
              </p>
            </div>
          );
        })()}
      </Modal>

      {/* Confirm Suspend Student Modal */}
      <Modal
        open={pendingSuspendStudent !== null}
        onClose={() => setPendingSuspendStudent(null)}
        title="ยืนยันการระงับบัญชีนักเรียน?"
        size="sm"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" onClick={() => setPendingSuspendStudent(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!pendingSuspendStudent) return;
                onTransferOrUpdateStudent(pendingSuspendStudent.studentId, {
                  status: 'suspended',
                  academicYearId: selectedYear?.id,
                });
                setStudentFeedback({
                  type: 'ok',
                  text: `ระงับการใช้งานของ ${pendingSuspendStudent.name} เรียบร้อยแล้ว`,
                });
                setPendingSuspendStudent(null);
              }}
            >
              ยืนยันระงับบัญชี
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          นักเรียน <span className="font-bold">{pendingSuspendStudent?.name}</span>{' '}
          จะไม่สามารถเข้าใช้งานระบบในปีการศึกษา {selectedYear?.yearLabel} ได้จนกว่าจะเปิดใช้งานอีกครั้ง
        </p>
      </Modal>

      {/* Confirm Delete Teacher Modal */}
      <Modal
        open={deleteTeacherTarget !== null}
        onClose={() => { if (!isDeletingAccount) setDeleteTeacherTarget(null); }}
        title={`ยืนยันการลบบัญชีครู ${deleteTeacherTarget?.fullName ?? ''}?`}
        size="sm"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" disabled={isDeletingAccount} onClick={() => setDeleteTeacherTarget(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="danger"
              disabled={isDeletingAccount}
              onClick={async () => {
                if (!deleteTeacherTarget) return;
                setIsDeletingAccount(true);
                try {
                  await onDeleteTeacher(deleteTeacherTarget.id);
                  setTeacherFeedback({ type: 'ok', text: `ลบบัญชีครู "${deleteTeacherTarget.fullName}" เรียบร้อยแล้ว` });
                  setDeleteTeacherTarget(null);
                } catch (err) {
                  setTeacherFeedback({ type: 'err', text: err instanceof Error ? err.message : 'ลบบัญชีครูไม่สำเร็จ' });
                  setDeleteTeacherTarget(null);
                } finally {
                  setIsDeletingAccount(false);
                }
              }}
            >
              {isDeletingAccount ? 'กำลังลบ...' : 'ยืนยันลบครู'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
            บัญชีครูนี้จะถูกลบ**ถาวร** ไม่สามารถกู้คืนได้
          </div>
          <p className="text-sm text-slate-600">
            บทเรียนที่ครูท่านนี้สร้างไว้จะยังอยู่ในระบบ แต่ครูท่านนี้จะไม่สามารถเข้าสู่ระบบได้อีก
            แนะนำให้สร้าง Backup (.xlsx) ก่อนลบ
          </p>
        </div>
      </Modal>

      {/* Confirm Delete Student Modal */}
      <Modal
        open={deleteStudentTarget !== null}
        onClose={() => { if (!isDeletingAccount) setDeleteStudentTarget(null); }}
        title={`ยืนยันการลบบัญชีนักเรียน ${deleteStudentTarget?.name ?? ''}?`}
        size="sm"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" disabled={isDeletingAccount} onClick={() => setDeleteStudentTarget(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="danger"
              disabled={isDeletingAccount}
              onClick={async () => {
                if (!deleteStudentTarget) return;
                setIsDeletingAccount(true);
                try {
                  await onDeleteStudent(deleteStudentTarget.studentId);
                  setStudentFeedback({
                    type: 'ok',
                    text: `ลบบัญชีนักเรียน "${deleteStudentTarget.name}" (${deleteStudentTarget.code}) เรียบร้อยแล้ว`,
                  });
                  setDeleteStudentTarget(null);
                } catch (err) {
                  setStudentFeedback({
                    type: 'err',
                    text: err instanceof Error ? err.message : 'ลบบัญชีนักเรียนไม่สำเร็จ',
                  });
                  setDeleteStudentTarget(null);
                } finally {
                  setIsDeletingAccount(false);
                }
              }}
            >
              {isDeletingAccount ? 'กำลังลบ...' : 'ยืนยันลบนักเรียน'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              ข้อมูลที่จะถูกลบถาวร:
            </div>
            <div>• บัญชีและโปรไฟล์นักเรียน {deleteStudentTarget?.name} (รหัส {deleteStudentTarget?.code})</div>
            {deleteStudentTarget?.roomName && <div>• ห้องเรียน: {deleteStudentTarget.roomName}</div>}
            <div>• ประวัติการทำแบบทดสอบ คำตอบ และคะแนนของนักเรียนคนนี้ทั้งหมด</div>
          </div>
          <p className="text-sm text-slate-600">
            การลบนี้ไม่สามารถกู้คืนได้ แนะนำให้สร้าง Backup (.xlsx) ก่อนลบ
          </p>
        </div>
      </Modal>

      {/* Reset Teacher Password Modal (admin sets a new temporary password) */}
      <Modal
        open={resetTeacherTarget !== null}
        onClose={() => { if (!isResettingCredential) setResetTeacherTarget(null); }}
        title={`ตั้งรหัสผ่านใหม่ให้ครู ${resetTeacherTarget?.fullName ?? ''}`}
        size="sm"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" disabled={isResettingCredential} onClick={() => setResetTeacherTarget(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="primary"
              disabled={isResettingCredential || newTeacherPassword.length < 12}
              onClick={async () => {
                if (!resetTeacherTarget) return;
                setIsResettingCredential(true);
                try {
                  await onResetTeacherPassword(resetTeacherTarget.id, newTeacherPassword);
                  setTeacherFeedback({
                    type: 'ok',
                    text: `ตั้งรหัสผ่านใหม่ให้ครู "${resetTeacherTarget.fullName}" เรียบร้อยแล้ว กรุณาแจ้งรหัสผ่านนี้ให้ครูทางช่องทางที่ปลอดภัย`,
                  });
                  setResetTeacherTarget(null);
                  setNewTeacherPassword('');
                } catch (err) {
                  setTeacherFeedback({ type: 'err', text: err instanceof Error ? err.message : 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ' });
                } finally {
                  setIsResettingCredential(false);
                }
              }}
            >
              {isResettingCredential ? 'กำลังตั้งค่า...' : 'ยืนยันตั้งรหัสผ่าน'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            ระบบไม่เก็บรหัสผ่านแบบเปิดเผย จึง**ไม่สามารถดูรหัสเดิมของครูได้** — การตั้งค่าครั้งนี้จะแทนที่รหัสเดิมทันที
            ครูต้องใช้รหัสใหม่นี้ในการเข้าสู่ระบบครั้งต่อไป
          </p>
          <label className="block text-xs font-semibold text-slate-700" htmlFor="reset-teacher-password">รหัสผ่านชั่วคราวใหม่ (อย่างน้อย 12 ตัว)</label>
          <div className="flex gap-2">
            <input
              id="reset-teacher-password"
              type="text"
              autoComplete="off"
              value={newTeacherPassword}
              onChange={(e) => setNewTeacherPassword(e.target.value)}
              placeholder="พิมพ์หรือกดสุ่มรหัส"
              className="flex-1 min-w-0 px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm font-mono"
            />
            <Button
              variant="outline"
              onClick={() => {
                const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
                let generated = '';
                const buf = new Uint32Array(16);
                crypto.getRandomValues(buf);
                for (const n of buf) generated += chars[n % chars.length];
                setNewTeacherPassword(generated);
              }}
            >
              สุ่มรหัส
            </Button>
          </div>
        </div>
      </Modal>

      {/* Reset Student PIN Modal */}
      <Modal
        open={resetStudentTarget !== null}
        onClose={() => { if (!isResettingCredential) setResetStudentTarget(null); }}
        title={`ตั้ง PIN ใหม่ให้นักเรียน ${resetStudentTarget?.name ?? ''}`}
        size="sm"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" disabled={isResettingCredential} onClick={() => setResetStudentTarget(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="primary"
              disabled={isResettingCredential || (newStudentPin.length > 0 && validateStrongPin(newStudentPin) !== null)}
              onClick={async () => {
                if (!resetStudentTarget) return;
                if (newStudentPin.trim()) {
                  const pinErr = validateStrongPin(newStudentPin);
                  if (pinErr) {
                    setStudentFeedback({ type: 'err', text: getPinPolicyErrorMessage(pinErr) });
                    return;
                  }
                }
                setIsResettingCredential(true);
                try {
                  const res = await onResetStudentPin(
                    resetStudentTarget.studentId,
                    newStudentPin.trim() || undefined
                  );
                  setStudentFeedback({
                    type: 'ok',
                    text: res.temporaryPin
                      ? `ออก PIN ชั่วคราวให้นักเรียน "${resetStudentTarget.name}" (${resetStudentTarget.code}) เรียบร้อย: ${res.temporaryPin} (หมดอายุใน 24 ชม. และบังคับเปลี่ยนทันทีที่เข้าสู่ระบบ)`
                      : `ตั้ง PIN ชั่วคราวให้นักเรียน "${resetStudentTarget.name}" เรียบร้อยแล้ว`,
                  });
                  setResetStudentTarget(null);
                  setNewStudentPin('');
                } catch (err) {
                  setStudentFeedback({ type: 'err', text: err instanceof Error ? err.message : 'ตั้ง PIN ใหม่ไม่สำเร็จ' });
                } finally {
                  setIsResettingCredential(false);
                }
              }}
            >
              {isResettingCredential ? 'กำลังตั้งค่า...' : 'ยืนยันออก PIN ชั่วคราว'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            ระบบเก็บ PIN แบบเข้ารหัสจึงไม่สามารถดู PIN เดิมได้ การรีเซ็ตจะออก <b>PIN ชั่วคราว (หมดอายุ 24 ชม.)</b> ยกเลิกเซสชันเดิมทันที บังคับให้นักเรียนเปลี่ยน PIN เมื่อเข้าสู่ระบบ และบันทึกผู้ดำเนินการในประวัติระบบ
          </p>
          <label className="block text-xs font-semibold text-slate-700" htmlFor="reset-student-pin">PIN ชั่วคราว (เว้นว่างให้ระบบสุ่ม 6 หลัก หรือกรอก 4–6 หลัก)</label>
          <div className="flex gap-2">
            <input
              id="reset-student-pin"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={newStudentPin}
              onChange={(e) => setNewStudentPin(e.target.value.replace(/\D/g, ''))}
              placeholder="เว้นว่าง = สุ่มอัตโนมัติ"
              className="flex-1 min-w-0 px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm font-mono"
            />
            <Button
              variant="outline"
              onClick={() => {
                setNewStudentPin(generateStrongTemporaryPin());
              }}
            >
              สุ่ม PIN 6 หลัก
            </Button>
          </div>
          {newStudentPin.length > 0 && validateStrongPin(newStudentPin) !== null && (
            <p className="text-xs font-semibold text-rose-600">
              {getPinPolicyErrorMessage(validateStrongPin(newStudentPin)!)}
            </p>
          )}
        </div>
      </Modal>

      {/* Reset Demo Confirm Modal */}
      <Modal
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        title="ยืนยันการรีเซ็ตข้อมูล?"
        size="sm"
        closeLabel="ปิดหน้าต่าง"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowResetConfirm(false)}>
              ยกเลิก
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setShowResetConfirm(false);
                onResetDemo();
              }}
            >
              ยืนยันรีเซ็ต
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          ข้อมูลบทเรียน คะแนน และการตั้งค่าที่แก้ไขไว้ในเบราว์เซอร์นี้จะถูกล้างทั้งหมด
        </p>
      </Modal>
    </AppShell>
  );
};
