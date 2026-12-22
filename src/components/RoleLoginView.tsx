import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  filterClassroomStudents,
  getTeacherAssignmentForYear,
  searchGradesAndClassrooms,
} from '../services/gradeClassroomService';
import { AppDatabase, GradeCategory, GradeLevel, StudentRecord, UserRole } from '../types';
import { verifyPin } from '../utils/pinHash';
import { supabase } from '../services/supabaseClient';

interface RoleLoginViewProps {
  db: AppDatabase;
  modeLabel: string;
  isSupabaseMode: boolean;
  currentAcademicYearId: string;
  onLoginProfile: (profileId: string) => void;
  onAuthenticateStudent: (studentCode: string, pin: string) => Promise<void>;
  onAuthenticateStaff: (email: string, password: string, role: 'teacher' | 'admin') => Promise<void>;
  onRegisterStudentRemote: (params: { classroomId: string; joinCode: string; firstName: string; lastName: string; nickname?: string; studentCode: string; pin: string }) => Promise<void>;
  onRegisterStudent: (params: {
    classroomId: string;
    firstName: string;
    lastName: string;
    nickname?: string;
    studentCode: string;
    pin: string;
  }) => StudentRecord;
}

const CATEGORY_LABELS: Record<GradeCategory, string> = {
  kindergarten: 'อนุบาล',
  primary: 'ประถมศึกษา',
  secondary: 'มัธยมศึกษา',
};

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

export const RoleLoginView: React.FC<RoleLoginViewProps> = ({
  db,
  modeLabel,
  isSupabaseMode,
  currentAcademicYearId,
  onLoginProfile,
  onAuthenticateStudent,
  onAuthenticateStaff,
  onRegisterStudentRemote,
  onRegisterStudent,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [studentMode, setStudentMode] = useState<'existing' | 'new'>('existing');

  // Grade & Classroom Autocomplete state
  const [classroomQuery, setClassroomQuery] = useState('');
  const [isClassroomOpen, setIsClassroomOpen] = useState(false);
  const [selectedGradeId, setSelectedGradeId] = useState<string>('');
  const [selectedClassroomId, setSelectedClassroomId] = useState<string>('');
  const classroomBoxRef = useRef<HTMLDivElement>(null);

  // Student Search Combobox state
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [studentQuery, setStudentQuery] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [isSearchingStudents, setIsSearchingStudents] = useState<boolean>(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const comboboxRef = useRef<HTMLDivElement>(null);

  // PIN Security state (starts empty, never pre-filled)
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [failedAttemptsByStudent, setFailedAttemptsByStudent] = useState<Record<string, number>>(
    {}
  );
  const [lockoutUntilByStudent, setLockoutUntilByStudent] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Teacher forgot-password (email link, weekly cooldown per email on this device)
  const [showForgotTeacher, setShowForgotTeacher] = useState(false);
  const [forgotTeacherEmail, setForgotTeacherEmail] = useState('');
  const [forgotTeacherMsg, setForgotTeacherMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isSendingTeacherReset, setIsSendingTeacherReset] = useState(false);

  // Student forgot PIN (self-reset with classroom join code, server weekly limit)
  const [showForgotPin, setShowForgotPin] = useState(false);
  const [forgotPinCode, setForgotPinCode] = useState('');
  const [resetJoinCode, setResetJoinCode] = useState('');
  const [resetNewPin, setResetNewPin] = useState('');
  const [resetConfirmPin, setResetConfirmPin] = useState('');
  const [forgotPinMsg, setForgotPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isResettingPin, setIsResettingPin] = useState(false);

  // Password-recovery landing (clicked email reset link)
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isUpdatingRecovery, setIsUpdatingRecovery] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setIsRecoveryMode(true);
    });
    return () => subscription.subscription.unsubscribe();
  }, []);

  // New Student Registration state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nickname, setNickname] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newJoinCode, setNewJoinCode] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  const activeClassrooms = db.classrooms.filter(
    (c) => c.isActive && c.academicYearId === currentAcademicYearId
  );
  const matchedClassroom = activeClassrooms.find((c) => c.id === selectedClassroomId);

  const { matchedGrades, matchedClassrooms } = searchGradesAndClassrooms({
    grades: db.grades,
    classrooms: db.classrooms,
    academicYearId: currentAcademicYearId,
    query: classroomQuery,
  });

  const classroomsInSelectedGrade = selectedGradeId
    ? activeClassrooms
        .filter((c) => c.gradeId === selectedGradeId)
        .sort((a, b) => a.roomNumber - b.roomNumber)
    : [];

  const enrolledIdsInClassroom = matchedClassroom
    ? new Set(
        db.studentEnrollments
          .filter(
            (e) =>
              e.academicYearId === currentAcademicYearId &&
              e.classroomId === matchedClassroom.id &&
              e.status === 'active'
          )
          .map((e) => e.studentId)
      )
    : new Set<string>();

  const classroomStudents = matchedClassroom
    ? db.students.filter((s) => s.status === 'active' && enrolledIdsInClassroom.has(s.id))
    : [];

  const selectedStudent = classroomStudents.find((s) => s.id === selectedStudentId) ?? null;

  const filteredSuggestions = filterClassroomStudents({
    students: db.students,
    enrollments: db.studentEnrollments,
    academicYearId: currentAcademicYearId,
    classroom: matchedClassroom,
    query: debouncedQuery,
  }).slice(0, 8);

  // Reset when school current academic year changes
  const prevYearRef = useRef<string>(currentAcademicYearId);
  useEffect(() => {
    if (prevYearRef.current === currentAcademicYearId) return;
    prevYearRef.current = currentAcademicYearId;
    setClassroomQuery('');
    setSelectedGradeId('');
    setSelectedClassroomId('');
    setSelectedStudentId('');
    setStudentQuery('');
    setDebouncedQuery('');
    setPinInput('');
    setIsClassroomOpen(false);
    setIsDropdownOpen(false);
  }, [currentAcademicYearId]);

  useEffect(() => {
    const trimmed = studentQuery.trim();
    if (
      !trimmed ||
      (selectedStudent &&
        studentQuery ===
          `[${selectedStudent.studentCode}] ${selectedStudent.firstName} ${selectedStudent.lastName}`)
    ) {
      setDebouncedQuery(trimmed);
      setIsSearchingStudents(false);
      return;
    }
    setIsSearchingStudents(true);
    const timer = setTimeout(() => {
      setDebouncedQuery(trimmed);
      setIsSearchingStudents(false);
      setHighlightedIndex(0);
    }, 100);
    return () => clearTimeout(timer);
  }, [studentQuery, selectedStudent]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (classroomBoxRef.current && !classroomBoxRef.current.contains(e.target as Node)) {
        setIsClassroomOpen(false);
      }
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Countdown tick when locked out
  const activeLockoutUntil = selectedStudentId ? lockoutUntilByStudent[selectedStudentId] ?? 0 : 0;
  const remainingLockSec = Math.max(0, Math.ceil((activeLockoutUntil - nowMs) / 1000));

  useEffect(() => {
    if (remainingLockSec <= 0) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [remainingLockSec]);

  const formatStudentLabel = (stu: StudentRecord) =>
    `[${stu.studentCode}] ${stu.firstName} ${stu.lastName}`;

  const handleSelectGrade = (grade: GradeLevel) => {
    setSelectedGradeId(grade.id);
    setSelectedClassroomId('');
    setClassroomQuery(grade.name);
    setIsClassroomOpen(false);
    handleClearStudent();
    setError('');
  };

  const handleSelectClassroom = (room: (typeof activeClassrooms)[number]) => {
    setSelectedGradeId(room.gradeId);
    setSelectedClassroomId(room.id);
    setClassroomQuery(room.joinCode ? `${room.roomName} (${room.joinCode})` : room.roomName);
    setIsClassroomOpen(false);
    handleClearStudent();
    setError('');
  };

  const handleClearClassroom = () => {
    setSelectedGradeId('');
    setSelectedClassroomId('');
    setClassroomQuery('');
    handleClearStudent();
  };

  const handleSelectStudent = (stu: StudentRecord) => {
    setSelectedStudentId(stu.id);
    setStudentQuery(formatStudentLabel(stu));
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
    setError('');
  };

  const handleClearStudent = () => {
    setSelectedStudentId('');
    setStudentQuery('');
    setDebouncedQuery('');
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const handleResetPinByJoinCode = async () => {
    setForgotPinMsg(null);
    const code = forgotPinCode.trim() || studentQuery.trim();
    if (!code) { setForgotPinMsg({ type: 'err', text: 'กรุณากรอกรหัสนักเรียน' }); return; }
    if (!resetJoinCode.trim()) { setForgotPinMsg({ type: 'err', text: 'กรุณากรอกรหัสเข้าห้องเรียนที่ได้รับจากครู' }); return; }
    if (!/^\d{4,6}$/.test(resetNewPin)) { setForgotPinMsg({ type: 'err', text: 'PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก' }); return; }
    if (resetNewPin !== resetConfirmPin) { setForgotPinMsg({ type: 'err', text: 'PIN ใหม่และยืนยันไม่ตรงกัน' }); return; }
    if (!supabase) { setForgotPinMsg({ type: 'err', text: 'ระบบยังไม่ได้เชื่อมต่อ กรุณาลองใหม่' }); return; }
    setIsResettingPin(true);
    try {
      const { data, error } = await supabase.functions.invoke('student-pin-auth', {
        body: {
          action: 'resetPin',
          schoolCode: db.school.code,
          studentCode: code,
          joinCode: resetJoinCode.trim(),
          newPin: resetNewPin,
        },
      });
      if (error || !data?.ok) {
        if (data?.error === 'RESET_LIMITED') {
          setForgotPinMsg({ type: 'err', text: `รีเซ็ต PIN ด้วยตนเองได้สัปดาห์ละ 1 ครั้ง กรุณารออีก ${data.retryAfterDays ?? 7} วัน หรือให้ผู้ดูแลระบบตั้ง PIN ให้` });
        } else if (data?.error === 'INVALID_JOIN_CODE') {
          setForgotPinMsg({ type: 'err', text: 'รหัสเข้าห้องเรียนไม่ถูกต้อง' });
        } else {
          setForgotPinMsg({ type: 'err', text: 'ตั้ง PIN ใหม่ไม่สำเร็จ กรุณาตรวจสอบข้อมูลและลองใหม่' });
        }
        return;
      }
      setForgotPinMsg({ type: 'ok', text: 'ตั้ง PIN ใหม่สำเร็จ ใช้ PIN ใหม่เข้าสู่ระบบได้เลย' });
      setResetJoinCode('');
      setResetNewPin('');
      setResetConfirmPin('');
      setPinInput('');
    } catch {
      setForgotPinMsg({ type: 'err', text: 'ตั้ง PIN ใหม่ไม่สำเร็จ กรุณาลองใหม่' });
    } finally {
      setIsResettingPin(false);
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!matchedClassroom) {
      setError('กรุณาค้นหาและเลือกห้องเรียนของคุณก่อนเข้าสู่ระบบ');
      return;
    }

    if (studentMode === 'existing') {
      if (isSupabaseMode) {
        if (!studentQuery.trim()) { setError('กรุณากรอกรหัสนักเรียน'); return; }
        if (!pinInput.trim()) { setError('กรุณากรอกรหัส PIN'); return; }
        setIsAuthenticating(true);
        try { await onAuthenticateStudent(studentQuery.trim(), pinInput); }
        catch (err) { setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ'); }
        finally { setIsAuthenticating(false); }
        return;
      }
      if (classroomStudents.length === 0) {
        setError('ยังไม่มีรายชื่อนักเรียนในห้องนี้ กรุณาเลือก "ลงทะเบียนนักเรียนใหม่"');
        return;
      }
      const target = classroomStudents.find((s) => s.id === selectedStudentId);
      if (!target) {
        setError('กรุณาค้นหาและเลือกรายชื่อนักเรียนจากรายการแนะนำก่อนเข้าสู่ระบบ');
        return;
      }

      if (isSupabaseMode) {
        if (!pinInput.trim()) { setError('กรุณากรอกรหัส PIN'); return; }
        setIsAuthenticating(true);
        try { await onAuthenticateStudent(target.studentCode, pinInput); }
        catch (err) { setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ'); }
        finally { setIsAuthenticating(false); }
        return;
      }

      const lockUntil = lockoutUntilByStudent[target.id] ?? 0;
      const currentNow = Date.now();
      if (lockUntil > currentNow) {
        const secs = Math.ceil((lockUntil - currentNow) / 1000);
        setError(`กรอก PIN ผิดเกินกำหนด กรุณารอ ${secs} วินาทีแล้วลองใหม่อีกครั้ง`);
        return;
      }

      if (!pinInput.trim()) {
        setError('กรุณากรอกรหัส PIN');
        return;
      }

      if (!verifyPin(pinInput, target.pinHash)) {
        const nextFails = (failedAttemptsByStudent[target.id] ?? 0) + 1;
        setFailedAttemptsByStudent((prev) => ({ ...prev, [target.id]: nextFails }));
        if (nextFails >= MAX_PIN_ATTEMPTS) {
          const until = currentNow + LOCKOUT_MS;
          setLockoutUntilByStudent((prev) => ({ ...prev, [target.id]: until }));
          setFailedAttemptsByStudent((prev) => ({ ...prev, [target.id]: 0 }));
          setNowMs(currentNow);
          setError('กรอก PIN ผิดเกิน 5 ครั้ง กรุณารอ 30 วินาทีแล้วลองใหม่');
        } else {
          setError(`รหัส PIN ไม่ถูกต้อง (เหลือโอกาสอีก ${MAX_PIN_ATTEMPTS - nextFails} ครั้ง)`);
        }
        return;
      }

      setFailedAttemptsByStudent((prev) => ({ ...prev, [target.id]: 0 }));
      onLoginProfile(target.profileId);
      return;
    }

    if (!firstName.trim() || !lastName.trim() || !newCode.trim() || newPin.trim().length < 4) {
      setError('กรุณากรอกชื่อ นามสกุล รหัสนักเรียน และตั้ง PIN อย่างน้อย 4 หลัก');
      return;
    }
    if (isSupabaseMode && !newJoinCode.trim()) {
      setError('กรุณากรอกรหัสเข้าห้องเรียนที่ได้รับจากครู');
      return;
    }

    try {
      const input = {
        classroomId: matchedClassroom.id,
        firstName,
        lastName,
        nickname,
        studentCode: newCode,
        pin: newPin,
      };
      if (isSupabaseMode) {
        setIsAuthenticating(true);
        await onRegisterStudentRemote({ ...input, joinCode: newJoinCode });
      } else onRegisterStudent(input);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลงทะเบียนนักเรียนได้');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const admins = db.users
    .filter((u) => u.role === 'admin' && u.schoolId === db.school.id)
    .slice(0, 1);
  const currentSchoolYear = db.academicYears.find((y) => y.id === currentAcademicYearId);

  if (showForgotTeacher) {
    return (
      <div className="min-h-screen bg-paper-grid flex items-center justify-center p-4">
        <div className="lumio-enter w-full max-w-md bg-white rounded-[28px] border border-slate-200 shadow-[0_24px_70px_rgba(15,23,42,0.12)] p-6 space-y-4">
          <button
            type="button"
            onClick={() => setShowForgotTeacher(false)}
            className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-bold text-slate-600 hover:text-slate-900 transition"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            กลับไปหน้าเข้าสู่ระบบ
          </button>
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <KeyRound className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">ลืมรหัสผ่าน?</h1>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              กรอกอีเมลบัญชีครูของคุณ เราจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปยังอีเมลนั้น
              (ขอคืนรหัสผ่านได้สัปดาห์ละ 1 ครั้งต่ออีเมล)
            </p>
          </div>
          <label className="block text-xs font-semibold text-slate-700" htmlFor="forgot-teacher-email">อีเมลครู</label>
          <input
            id="forgot-teacher-email"
            type="email"
            autoComplete="email"
            autoFocus
            value={forgotTeacherEmail}
            onChange={(e) => setForgotTeacherEmail(e.target.value)}
            placeholder="อีเมลครูของคุณ"
            className="w-full px-3.5 py-3 min-h-[52px] rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          {forgotTeacherMsg && (
            <div role="alert" className={`p-3 rounded-xl text-xs ${forgotTeacherMsg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-rose-50 border border-rose-200 text-rose-700'}`}>
              {forgotTeacherMsg.text}
            </div>
          )}
          <button
            type="button"
            disabled={isSendingTeacherReset}
            onClick={async () => {
              const email = forgotTeacherEmail.trim().toLowerCase();
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setForgotTeacherMsg({ type: 'err', text: 'กรุณากรอกอีเมลให้ถูกต้อง' }); return; }
              const cooldownKey = `lumio_teacher_pw_reset_${email}`;
              const last = Number(localStorage.getItem(cooldownKey) ?? 0);
              const weekMs = 7 * 24 * 3600 * 1000;
              if (last && Date.now() - last < weekMs) {
                const days = Math.max(1, Math.ceil((weekMs - (Date.now() - last)) / 86400000));
                setForgotTeacherMsg({ type: 'err', text: `ขอคืนรหัสผ่านได้สัปดาห์ละ 1 ครั้ง กรุณารออีก ${days} วัน หรือให้ผู้ดูแลระบบตั้งรหัสใหม่ให้` });
                return;
              }
              if (!supabase) { setForgotTeacherMsg({ type: 'err', text: 'ระบบยังไม่ได้เชื่อมต่อ' }); return; }
              setIsSendingTeacherReset(true);
              try {
                const { error } = await supabase.auth.resetPasswordForEmail(email, {
                  redirectTo: `${window.location.origin}${window.location.pathname}`,
                });
                if (error) throw error;
                localStorage.setItem(cooldownKey, String(Date.now()));
                setForgotTeacherMsg({ type: 'ok', text: 'ส่งลิงก์ตั้งรหัสผ่านใหม่ไปยังอีเมลแล้ว กรุณาตรวจสอบกล่องจดหมายและกดลิงก์เพื่อตั้งรหัสใหม่' });
              } catch {
                setForgotTeacherMsg({ type: 'err', text: 'ส่งลิงก์ไม่สำเร็จ กรุณาตรวจสอบอีเมลและลองใหม่' });
              } finally {
                setIsSendingTeacherReset(false);
              }
            }}
            className="w-full min-h-[52px] py-3 rounded-xl bg-blue-700 disabled:opacity-50 text-white font-bold"
          >
            {isSendingTeacherReset ? 'กำลังส่ง...' : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}
          </button>
        </div>
      </div>
    );
  }

  if (showForgotPin) {
    return (
      <div className="min-h-screen bg-paper-grid flex items-center justify-center p-4">
        <div className="lumio-enter w-full max-w-md bg-white rounded-[28px] border border-slate-200 shadow-[0_24px_70px_rgba(15,23,42,0.12)] p-6 space-y-4">
          <button
            type="button"
            onClick={() => setShowForgotPin(false)}
            className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-bold text-slate-600 hover:text-slate-900 transition"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            กลับไปหน้าเข้าสู่ระบบ
          </button>
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <KeyRound className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">ลืม PIN?</h1>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              ใช้รหัสเข้าห้องเรียนจากครูยืนยันตัวตนเพื่อตั้ง PIN ใหม่
              {matchedClassroom ? <> ห้องปัจจุบัน: <span className="font-bold text-slate-800">{matchedClassroom.roomName}</span></> : null}
              {' '}(ทำด้วยตนเองได้สัปดาห์ละ 1 ครั้ง ถ้าไม่สำเร็จให้ผู้ดูแลระบบตั้ง PIN ให้)
            </p>
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700" htmlFor="forgot-pin-code">รหัสประจำตัวนักเรียน</label>
            <input
              id="forgot-pin-code"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              value={forgotPinCode}
              onChange={(e) => setForgotPinCode(e.target.value)}
              placeholder="รหัสนักเรียนของคุณ"
              className="w-full px-3.5 py-3 min-h-[52px] rounded-xl border border-slate-300 text-base font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <label className="block text-xs font-semibold text-slate-700" htmlFor="forgot-join-code">รหัสเข้าห้องเรียน</label>
            <input
              id="forgot-join-code"
              type="text"
              autoComplete="off"
              value={resetJoinCode}
              onChange={(e) => setResetJoinCode(e.target.value)}
              placeholder="รหัสที่ครูแจ้ง เช่น SIM-P6A"
              className="w-full px-3.5 py-3 min-h-[52px] rounded-xl border border-slate-300 text-base font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="forgot-new-pin">PIN ใหม่</label>
                <input
                  id="forgot-new-pin"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={resetNewPin}
                  onChange={(e) => setResetNewPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="4–6 หลัก"
                  className="w-full px-3 py-3 min-h-[52px] rounded-xl border border-slate-300 text-base font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="forgot-confirm-pin">ยืนยัน PIN ใหม่</label>
                <input
                  id="forgot-confirm-pin"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={resetConfirmPin}
                  onChange={(e) => setResetConfirmPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="อีกครั้ง"
                  className="w-full px-3 py-3 min-h-[52px] rounded-xl border border-slate-300 text-base font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>
          {forgotPinMsg && (
            <div role="alert" className={`p-3 rounded-xl text-xs ${forgotPinMsg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-rose-50 border border-rose-200 text-rose-700'}`}>
              {forgotPinMsg.text}
            </div>
          )}
          <button
            type="button"
            disabled={isResettingPin}
            onClick={handleResetPinByJoinCode}
            className="w-full min-h-[52px] py-3 rounded-xl bg-blue-700 disabled:opacity-50 text-white font-bold"
          >
            {isResettingPin ? 'กำลังตั้ง PIN...' : 'ตั้ง PIN ใหม่'}
          </button>
        </div>
      </div>
    );
  }

  if (isRecoveryMode) {
    return (
      <div className="min-h-screen bg-paper-grid flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
          <h1 className="text-lg font-bold text-slate-900">ตั้งรหัสผ่านใหม่</h1>
          <p className="text-sm text-slate-600">
            จากลิงก์รีเซ็ตรหัสผ่านทางอีเมล กรุณาตั้งรหัสผ่านใหม่สำหรับบัญชีครู/ผู้ดูแลของคุณ
          </p>
          <label className="block text-xs font-semibold text-slate-700" htmlFor="recovery-password">รหัสผ่านใหม่ (อย่างน้อย 12 ตัว)</label>
          <input
            id="recovery-password"
            type="password"
            autoComplete="new-password"
            value={recoveryPassword}
            onChange={(e) => setRecoveryPassword(e.target.value)}
            className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm"
          />
          <label className="block text-xs font-semibold text-slate-700" htmlFor="recovery-confirm">ยืนยันรหัสผ่านใหม่</label>
          <input
            id="recovery-confirm"
            type="password"
            autoComplete="new-password"
            value={recoveryConfirm}
            onChange={(e) => setRecoveryConfirm(e.target.value)}
            className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm"
          />
          {recoveryMsg && (
            <div role="alert" className={`p-3 rounded-xl text-xs ${recoveryMsg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-rose-50 border border-rose-200 text-rose-700'}`}>
              {recoveryMsg.text}
            </div>
          )}
          <button
            type="button"
            disabled={isUpdatingRecovery}
            onClick={async () => {
              if (recoveryPassword.length < 12) { setRecoveryMsg({ type: 'err', text: 'รหัสผ่านใหม่ต้องอย่างน้อย 12 ตัวอักษร' }); return; }
              if (recoveryPassword !== recoveryConfirm) { setRecoveryMsg({ type: 'err', text: 'รหัสผ่านและยืนยันไม่ตรงกัน' }); return; }
              if (!supabase) { setRecoveryMsg({ type: 'err', text: 'ระบบยังไม่ได้เชื่อมต่อ' }); return; }
              setIsUpdatingRecovery(true);
              try {
                const { error } = await supabase.auth.updateUser({ password: recoveryPassword });
                if (error) throw error;
                setRecoveryMsg({ type: 'ok', text: 'ตั้งรหัสผ่านใหม่สำเร็จ กำลังกลับไปหน้าเข้าสู่ระบบ...' });
                await supabase.auth.signOut();
                setIsRecoveryMode(false);
                setRecoveryPassword('');
                setRecoveryConfirm('');
              } catch (err) {
                setRecoveryMsg({ type: 'err', text: err instanceof Error ? err.message : 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ' });
              } finally {
                setIsUpdatingRecovery(false);
              }
            }}
            className="w-full min-h-[44px] py-3 rounded-xl bg-blue-700 disabled:opacity-50 text-white font-semibold"
          >
            {isUpdatingRecovery ? 'กำลังตั้งค่า...' : 'ยืนยันตั้งรหัสผ่านใหม่'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper-grid flex items-center justify-center p-4 sm:p-6">
      <div className="lumio-enter w-full max-w-5xl bg-white rounded-[28px] border border-slate-200/80 shadow-[0_24px_70px_rgba(15,23,42,0.12)] overflow-hidden grid md:grid-cols-12">
        {/* Left Brand Column */}
        <div className="md:col-span-5 relative overflow-hidden text-white p-5 sm:p-9 flex flex-col justify-between bg-[linear-gradient(150deg,#0b1120_0%,#172554_55%,#1d4ed8_135%)]">
          <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-blue-500/25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-20 w-80 h-80 rounded-full bg-indigo-500/20 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.13] [background-image:radial-gradient(rgba(255,255,255,0.9)_1px,transparent_1px)] [background-size:22px_22px]" />

          <div className="relative space-y-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-lg shadow-blue-950/40">
                  ∑+
                </div>
                <span className="text-xl font-extrabold tracking-tight">LUMIO</span>
              </div>
              <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/10 border border-white/15 backdrop-blur text-slate-100 font-semibold">
                {modeLabel}
              </span>
            </div>

            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-bold text-blue-100">
                <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
                {db.school.name} • ปีการศึกษา {currentSchoolYear?.yearLabel ?? '-'}
              </span>
              <h1 className="text-[28px] sm:text-3xl font-extrabold leading-tight mt-4">
                พื้นที่เรียนรู้
                <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-amber-200 bg-clip-text text-transparent"> คณิตศาสตร์</span>
                {' '}สำหรับโรงเรียน
              </h1>
              <p className="text-sm text-slate-300 mt-3 leading-relaxed">
                ออกแบบมาเพื่อใช้งานจริงในห้องเรียน แยกสิทธิ์บทเรียนตามระดับชั้นและห้องเรียนอย่างชัดเจน
              </p>
            </div>

            <div className="hidden md:block">
              <p className="text-[11px] font-bold tracking-widest text-blue-300/80 mb-2">ครอบคลุมทุกระดับชั้น</p>
              <div className="flex flex-wrap gap-1.5">
                {['อ.1', 'อ.2', 'อ.3', 'ป.1', 'ป.2', 'ป.3', 'ป.4', 'ป.5', 'ป.6', 'ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6'].map((lvl) => (
                  <span key={lvl} className="rounded-full bg-white/10 border border-white/15 px-2.5 py-1 text-[11px] font-bold text-blue-50">
                    {lvl}
                  </span>
                ))}
              </div>
            </div>

            <div className="hidden md:block rounded-2xl bg-white/[0.08] border border-white/15 backdrop-blur p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-blue-200">ตัวอย่างบทเรียน</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ทำเสร็จแล้ว
                </span>
              </div>
              <p className="text-sm font-bold leading-snug">พื้นที่และความยาวรอบรูปสี่เหลี่ยม</p>
              <div className="h-2 rounded-full bg-white/15 overflow-hidden" role="progressbar" aria-valuenow={67} aria-valuemin={0} aria-valuemax={100} aria-label="ตัวอย่างความคืบหน้าบทเรียน">
                <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-sky-400 to-emerald-400" />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>บทที่ 2 • คณิตศาสตร์</span>
                <span className="font-bold text-white">ทำแล้ว 2/3 บท</span>
              </div>
            </div>
          </div>

          <div className="relative hidden md:block space-y-2.5 pt-6 mt-8 border-t border-white/10 text-[13px] text-slate-200">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <Search className="w-4 h-4 text-sky-300" aria-hidden="true" />
              </span>
              <span>ค้นหาห้องเรียนและรายชื่อนักเรียนได้ทันที</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4 text-sky-300" aria-hidden="true" />
              </span>
              <span>รองรับอนุบาล ประถมศึกษา และมัธยมศึกษา</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4 text-sky-300" aria-hidden="true" />
              </span>
              <span>ติดตั้งเป็นแอป (PWA) ได้ทั้งมือถือและคอมพิวเตอร์</span>
            </div>
          </div>

          {selectedRole !== 'admin' && (
            <button
              type="button"
              onClick={() => { setSelectedRole('admin'); setError(''); }}
              className="relative mt-5 w-full min-h-[48px] hidden md:inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur text-sm font-bold text-white transition"
            >
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              เข้าสู่ระบบผู้ดูแลระบบ
            </button>
          )}
        </div>

        {/* Right Form Column */}
        <div className="md:col-span-7 p-5 sm:p-8">
          <div className="mb-5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              เลือกบทบาทผู้ใช้งาน
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'student' as const, label: 'นักเรียน', icon: <GraduationCap className="w-4 h-4" /> },
                { id: 'teacher' as const, label: 'คุณครู', icon: <BookOpen className="w-4 h-4" /> },
              ].map((role) => (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => {
                    setSelectedRole(role.id);
                    setError('');
                  }}
                  className={`flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2 sm:px-3 rounded-xl border text-xs font-semibold transition ${
                    selectedRole === role.id
                      ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {role.icon}
                  {role.label}
                </button>
              ))}
            </div>
          </div>

          {selectedRole === 'student' && (
            <form onSubmit={handleStudentSubmit} className="space-y-4">
              {/* Step 1: Grade & Classroom Autocomplete */}
              <div ref={classroomBoxRef} className="relative space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="classroom-search-combobox"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    1. ค้นหาระดับชั้นหรือห้องเรียน
                  </label>
                </div>

                {matchedClassroom ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2 min-h-[52px]">
                    <span className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
                      <span className="font-bold text-sm text-blue-900 truncate">{matchedClassroom.roomName}</span>
                      {matchedClassroom.joinCode && (
                        <span className="font-mono text-xs text-blue-600 shrink-0">{matchedClassroom.joinCode}</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleClearClassroom();
                        requestAnimationFrame(() => document.getElementById('classroom-search-combobox')?.focus());
                      }}
                      className="min-h-[44px] px-2 text-xs font-bold text-blue-700 shrink-0"
                    >
                      เปลี่ยนห้อง
                    </button>
                  </div>
                ) : (
                <>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    id="classroom-search-combobox"
                    type="text"
                    autoComplete="off"
                    value={classroomQuery}
                    aria-expanded={isClassroomOpen && Boolean(classroomQuery.trim())}
                    aria-haspopup="listbox"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setIsClassroomOpen(false);
                    }}
                    onChange={(e) => {
                      setClassroomQuery(e.target.value);
                      setSelectedClassroomId('');
                      setSelectedGradeId('');
                      handleClearStudent();
                      setIsClassroomOpen(true);
                      setError('');
                    }}
                    placeholder="พิมพ์ ป6, ม3, อ1 หรือ ป.6/1"
                    className={`w-full pl-10 pr-9 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                      matchedClassroom
                        ? 'border-blue-400 bg-blue-50/30 font-medium text-slate-900'
                        : 'border-slate-300 bg-white text-slate-900'
                    }`}
                  />
                  {classroomQuery && (
                    <button
                      type="button"
                      onClick={handleClearClassroom}
                      aria-label="ล้างการเลือกห้องเรียน"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {isClassroomOpen && !matchedClassroom && classroomQuery.trim() && (
                  <div className="absolute z-30 mt-1 w-full rounded-2xl border border-slate-200 bg-white shadow-lg max-h-64 overflow-y-auto py-1.5">
                    {matchedGrades.length === 0 && matchedClassrooms.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-rose-600 font-medium">
                        ไม่พบห้องเรียนที่ตรงกัน — ลองพิมพ์แบบสั้น ๆ เช่น ป6, ม3 หรือ อ1
                      </div>
                    ) : (
                      <>
                        {matchedGrades.length > 0 && (
                          <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            ระดับชั้น
                          </div>
                        )}
                        {matchedGrades.map((g) => {
                          const roomCount = activeClassrooms.filter((c) => c.gradeId === g.id).length;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => handleSelectGrade(g)}
                              className="w-full min-h-[44px] text-left px-3.5 py-2 text-sm hover:bg-slate-50 flex items-center justify-between"
                            >
                              <span className="font-semibold text-slate-900">
                                {g.name}{' '}
                                <span className="text-xs font-normal text-slate-500">
                                  ({CATEGORY_LABELS[g.category]})
                                </span>
                              </span>
                              <span className="text-xs text-slate-500">{roomCount} ห้อง</span>
                            </button>
                          );
                        })}

                        {matchedClassrooms.length > 0 && (
                          <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-t border-slate-100 mt-1">
                            ห้องเรียน
                          </div>
                        )}
                        {matchedClassrooms.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectClassroom(c)}
                            className="w-full min-h-[44px] text-left px-3.5 py-2 text-sm hover:bg-blue-50 flex items-center justify-between"
                          >
                            <span className="font-semibold text-slate-900">{c.roomName}</span>
                            {c.joinCode && (
                              <span className="font-mono text-xs text-blue-700">{c.joinCode}</span>
                            )}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {/* When Grade is selected, show Classrooms under that Grade */}
                {selectedGradeId && !matchedClassroom && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      เลือกห้องเรียนในระดับชั้น{' '}
                      {db.grades.find((g) => g.id === selectedGradeId)?.name}:
                    </div>
                    {classroomsInSelectedGrade.length === 0 ? (
                      <div className="text-xs text-slate-500">
                        ยังไม่มีห้องเรียนที่เปิดใช้งานในระดับชั้นนี้
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {classroomsInSelectedGrade.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectClassroom(c)}
                            className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:border-blue-600 hover:bg-blue-50 text-xs font-bold text-slate-800 transition"
                          >
                            {c.roomName}
                            {c.joinCode && (
                              <span className="font-mono font-normal text-slate-500"> ({c.joinCode})</span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                </>
                )}
              </div>

              <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setStudentMode('existing')}
                  className={`flex-1 py-2 rounded-lg transition ${
                    studentMode === 'existing'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  มีชื่อในห้องแล้ว
                </button>
                <button
                  type="button"
                  onClick={() => setStudentMode('new')}
                  className={`flex-1 py-2 rounded-lg transition ${
                    studentMode === 'new' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  ลงทะเบียนนักเรียนใหม่
                </button>
              </div>

              {studentMode === 'existing' ? (
                <div className="space-y-3">
                  {/* Step 2: Student Search Combobox */}
                  <div ref={comboboxRef} className="relative">
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="student-search-combobox"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        2. รายชื่อนักเรียนในห้อง {matchedClassroom?.roomName ?? '-'}
                      </label>
                      {selectedStudent && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          <Check className="w-3 h-3" /> เลือกแล้ว
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                      <input
                        id="student-search-combobox"
                        type="text"
                        role="combobox"
                        disabled={!matchedClassroom}
                        aria-expanded={isDropdownOpen}
                        aria-controls="student-search-listbox"
                        aria-autocomplete="list"
                        autoComplete="off"
                        value={studentQuery}
                        onFocus={() => setIsDropdownOpen(true)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStudentQuery(val);
                          if (selectedStudent && val !== formatStudentLabel(selectedStudent)) {
                            setSelectedStudentId('');
                          }
                          setIsDropdownOpen(true);
                          setError('');
                        }}
                        onKeyDown={(e) => {
                          if (!isDropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                            setIsDropdownOpen(true);
                            return;
                          }
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setHighlightedIndex((prev) =>
                              filteredSuggestions.length > 0
                                ? (prev + 1) % filteredSuggestions.length
                                : -1
                            );
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setHighlightedIndex((prev) =>
                              filteredSuggestions.length > 0
                                ? (prev - 1 + filteredSuggestions.length) %
                                  filteredSuggestions.length
                                : -1
                            );
                          } else if (e.key === 'Enter' && isDropdownOpen && highlightedIndex >= 0) {
                            const item = filteredSuggestions[highlightedIndex];
                            if (item) {
                              e.preventDefault();
                              handleSelectStudent(item);
                            }
                          } else if (e.key === 'Escape') {
                            setIsDropdownOpen(false);
                          }
                        }}
                        placeholder={
                          matchedClassroom
                            ? (isSupabaseMode ? 'กรอกรหัสนักเรียนของคุณ' : 'พิมพ์รหัสนักเรียน (เช่น 67001) หรือชื่อ-นามสกุล')
                            : 'เลือกห้องเรียนด้านบนก่อนค้นหารายชื่อ'
                        }
                        className={`w-full pl-10 pr-9 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400 ${
                          selectedStudent
                            ? 'border-emerald-400 bg-emerald-50/30 font-medium text-slate-900'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      />
                      {studentQuery && (
                        <button
                          type="button"
                          onClick={handleClearStudent}
                          aria-label="ล้างการค้นหา"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {isDropdownOpen && !selectedStudent && matchedClassroom && !isSupabaseMode && (
                      <div
                        id="student-search-listbox"
                        role="listbox"
                        className="absolute z-30 mt-1.5 w-full rounded-2xl border border-slate-200 bg-white shadow-lg max-h-60 overflow-y-auto py-1.5"
                      >
                        {!studentQuery.trim() ? (
                          <div className="px-4 py-3 text-xs text-slate-500">
                            พิมพ์รหัสนักเรียน (เช่น 67001) หรือชื่อ-นามสกุลเพื่อค้นหา
                          </div>
                        ) : isSearchingStudents ? (
                          <div className="px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                            กำลังค้นหารายชื่อนักเรียน...
                          </div>
                        ) : filteredSuggestions.length === 0 ? (
                          <div className="px-4 py-3 text-xs text-rose-600 font-medium">
                            ไม่พบรายชื่อนักเรียน
                          </div>
                        ) : (
                          filteredSuggestions.map((stu, idx) => {
                            const isActive = idx === highlightedIndex;
                            return (
                              <button
                                key={stu.id}
                                type="button"
                                role="option"
                                aria-selected={isActive}
                                onMouseEnter={() => setHighlightedIndex(idx)}
                                onClick={() => handleSelectStudent(stu)}
                                className={`w-full text-left px-3.5 py-2.5 text-sm flex items-center justify-between gap-2 transition ${
                                  isActive
                                    ? 'bg-blue-50 text-blue-950'
                                    : 'text-slate-800 hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 shrink-0">
                                    {stu.studentCode}
                                  </span>
                                  <span className="font-medium truncate">
                                    {stu.firstName} {stu.lastName}
                                  </span>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* Step 3: PIN Input (Empty by default, Show/Hide toggle, Rate-limited) */}
                  <div>
                    <label
                      htmlFor="student-pin-input"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      3. รหัส PIN ประจำตัวนักเรียน
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        id="student-pin-input"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        autoComplete="off"
                        value={pinInput}
                        onChange={(e) => {
                          setPinInput(e.target.value);
                          setError('');
                        }}
                        placeholder="กรอกรหัส PIN 4–6 หลัก"
                        className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        aria-label={showPin ? 'ซ่อนรหัส PIN' : 'แสดงรหัส PIN'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {!isSupabaseMode && (
                      <p className="mt-1.5 text-xs text-slate-500">
                        โหมดทดลองในเครื่องนี้: นักเรียนใช้ PIN{' '}
                        <span className="font-bold text-slate-700">1234</span> เพื่อทดสอบ
                      </p>
                    )}
                    {isSupabaseMode && (
                      <button
                        type="button"
                        onClick={() => { setForgotPinCode(studentQuery); setForgotPinMsg(null); setShowForgotPin(true); }}
                        className="mt-1 min-h-[44px] px-1 text-xs font-semibold text-slate-500 underline-offset-2 hover:underline"
                      >
                        ลืม PIN?
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {isSupabaseMode && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        รหัสเข้าห้องเรียนจากครู
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        maxLength={128}
                        value={newJoinCode}
                        onChange={(e) => setNewJoinCode(e.target.value)}
                        placeholder="กรอกรหัสที่ครูแจ้ง"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">ชื่อ</label>
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="ต้นกล้า"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        นามสกุล
                      </label>
                      <input
                        type="text"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="มานะ"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ชื่อเล่น
                      </label>
                      <input
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder="กล้า"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        รหัสนักเรียน
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={newCode}
                        onChange={(e) => setNewCode(e.target.value)}
                        placeholder="67009"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ตั้ง PIN
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value)}
                        placeholder="4 หลัก+"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={remainingLockSec > 0}
                className="w-full py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition"
              >
                {remainingLockSec > 0 ? (
                  `กรุณารอ ${remainingLockSec} วินาที`
                ) : (
                  <>
                    เข้าสู่ห้องเรียน <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {selectedRole === 'teacher' && (
            <div className="space-y-3">
              {isSupabaseMode ? (
                <form className="space-y-3" onSubmit={async (event) => {
                  event.preventDefault(); setError(''); setIsAuthenticating(true);
                  try { await onAuthenticateStaff(staffEmail, staffPassword, 'teacher'); }
                  catch (err) { setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ'); }
                  finally { setIsAuthenticating(false); }
                }}>
                  <label className="block text-xs font-semibold text-slate-700">อีเมลครู</label>
                  <input type="email" autoComplete="username" required value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm" />
                  <label className="block text-xs font-semibold text-slate-700">รหัสผ่าน</label>
                  <input type="password" autoComplete="current-password" required value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm" />
                  {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
                  <button disabled={isAuthenticating} className="w-full py-3 rounded-xl bg-blue-700 disabled:opacity-50 text-white font-semibold">{isAuthenticating ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบครู'}</button>
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => { setForgotTeacherMsg(null); setForgotTeacherEmail(staffEmail); setShowForgotTeacher(true); }}
                      className="min-h-[44px] px-2 text-xs font-semibold text-slate-500 underline-offset-2 hover:underline"
                    >
                      ลืมรหัสผ่าน?
                    </button>
                  </div>
                </form>
              ) : <>
              <p className="text-xs font-medium text-slate-600">
                เลือกบัญชีคุณครู (ระบบจำกัดสิทธิ์เฉพาะระดับชั้นและห้องเรียนที่ได้รับมอบหมาย):
              </p>
              {db.teachers.map((t) => {
                const yearAssign = getTeacherAssignmentForYear(t, currentAcademicYearId);
                const gradeNames = yearAssign.assignedGradeIds
                  .map((gid) => db.grades.find((g) => g.id === gid)?.name)
                  .filter(Boolean)
                  .join(', ');
                return (
                  <button
                    key={t.id}
                    onClick={() => onLoginProfile(t.profileId)}
                    className="w-full p-4 rounded-2xl border border-slate-200 hover:border-slate-900 hover:bg-slate-50 flex items-center justify-between transition text-left"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 text-sm">{t.fullName}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          ระดับชั้น: {gradeNames || '-'} • {yearAssign.assignedClassroomIds.length} ห้อง
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </button>
                );
              })}
              </>}
            </div>
          )}

          {selectedRole === 'admin' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => { setSelectedRole('student'); setError(''); }}
                className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                กลับไปหน้าเข้าสู่ระบบนักเรียน / คุณครู
              </button>
              <p className="text-xs font-medium text-slate-600">
                เข้าสู่ระบบผู้ดูแลโรงเรียนเพื่อจัดการโครงสร้างชั้นเรียนและสิทธิ์ครู (จำกัดผู้ดูแลระบบ 1 บัญชีหลัก):
              </p>
              {isSupabaseMode ? (
                <form className="space-y-3" onSubmit={async (event) => {
                  event.preventDefault(); setError(''); setIsAuthenticating(true);
                  try { await onAuthenticateStaff(staffEmail, staffPassword, 'admin'); }
                  catch (err) { setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ'); }
                  finally { setIsAuthenticating(false); }
                }}>
                  <label className="block text-xs font-semibold text-slate-700">อีเมลผู้ดูแลระบบ</label>
                  <input type="email" autoComplete="username" required value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm" />
                  <label className="block text-xs font-semibold text-slate-700">รหัสผ่าน</label>
                  <input type="password" autoComplete="current-password" required value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm" />
                  {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>}
                  <button disabled={isAuthenticating} className="w-full py-3 rounded-xl bg-blue-700 disabled:opacity-50 text-white font-semibold">{isAuthenticating ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบผู้ดูแล'}</button>
                </form>
              ) : admins.length === 0 ? (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium"
                >
                  ไม่พบบัญชีผู้ดูแลระบบหลักสำหรับโรงเรียนนี้
                </div>
              ) : (
                admins.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => onLoginProfile(a.id)}
                    className="w-full p-4 rounded-2xl border border-slate-200 hover:border-slate-900 hover:bg-slate-50 flex items-center justify-between transition text-left"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 text-sm">{a.fullName}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          จัดการปีการศึกษา ระดับชั้น ห้องเรียน บทเรียน และบัญชีผู้ใช้
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </button>
                ))
              )}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                หมายเหตุความปลอดภัย: ระบบไม่อนุญาตให้สมัครผู้ดูแลระบบใหม่จากหน้าสาธารณะ ในโหมดใช้งานจริง (Supabase) ต้องยืนยันตัวตนผ่าน Supabase Auth และ RLS
              </p>
            </div>
          )}

          {selectedRole !== 'admin' && (
            <div className="mt-5 border-t border-slate-200 pt-3 text-center md:hidden">
              <button
                type="button"
                onClick={() => { setSelectedRole('admin'); setError(''); }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-slate-400 hover:text-slate-700 transition"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                เจ้าหน้าที่โรงเรียน • เข้าสู่ระบบผู้ดูแลระบบ
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
