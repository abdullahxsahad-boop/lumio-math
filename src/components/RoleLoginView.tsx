import React, { useEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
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
  Lock,
  Mail,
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
import { getPinPolicyErrorMessage, validateStrongPin } from '../../supabase/functions/_shared/pinPolicy';
import { supabase } from '../services/supabaseClient';
import { LoginUniverseBackdrop } from './universe/LoginUniverseBackdrop';

interface RoleLoginViewProps {
  db: AppDatabase;
  modeLabel: string;
  isSupabaseMode: boolean;
  currentAcademicYearId: string;
  onLoginProfile: (profileId: string) => void;
  onAuthenticateStudent: (classroomId: string, studentCode: string, pin: string) => Promise<void>;
  onAuthenticateStaff: (email: string, password: string, role: 'teacher' | 'admin') => Promise<void>;
  onRequestStudentPinReset: (classroomId: string, studentCode: string) => Promise<string>;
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
  onRequestStudentPinReset,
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

  // Student forgot PIN (requests teacher/admin approval — NO join_code self-reset)
  const [showForgotPin, setShowForgotPin] = useState(false);
  const [forgotPinCode, setForgotPinCode] = useState('');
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
  const [showStaffPassword, setShowStaffPassword] = useState(false);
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
    requestAnimationFrame(() => {
      const el = document.getElementById('student-search-combobox');
      el?.focus();
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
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
    setPinInput('');
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
    setError('');
    requestAnimationFrame(() => {
      const el = document.getElementById('student-pin-input');
      el?.focus();
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleClearStudent = () => {
    setSelectedStudentId('');
    setStudentQuery('');
    setDebouncedQuery('');
    setPinInput('');
    setShowPin(false);
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const focusField = (id: string) => {
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      el?.focus();
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleRequestPinReset = async () => {
    setForgotPinMsg(null);
    if (!matchedClassroom) {
      setForgotPinMsg({ type: 'err', text: 'กรุณากลับไปเลือกห้องเรียนของคุณก่อนแจ้งลืม PIN' });
      return;
    }
    const code = forgotPinCode.trim() || studentQuery.trim().match(/^\[([^\]]+)\]/)?.[1] || studentQuery.trim();
    if (!code) {
      setForgotPinMsg({ type: 'err', text: 'กรุณากรอกรหัสประจำตัวนักเรียน' });
      return;
    }
    setIsResettingPin(true);
    try {
      const message = await onRequestStudentPinReset(matchedClassroom.id, code);
      setForgotPinMsg({ type: 'ok', text: message });
      setPinInput('');
    } catch (err) {
      setForgotPinMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ส่งคำขอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
      });
    } finally {
      setIsResettingPin(false);
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!matchedClassroom) {
      setError('กรุณาค้นหาและเลือกห้องเรียนของคุณก่อนเข้าสู่ระบบ');
      focusField('classroom-search-combobox');
      return;
    }

    if (studentMode === 'existing') {
      if (isSupabaseMode) {
        if (!studentQuery.trim()) { setError('กรุณากรอกรหัสนักเรียน'); focusField('student-search-combobox'); return; }
        if (!pinInput.trim()) { setError('กรุณากรอกรหัส PIN'); focusField('student-pin-input'); return; }
        // When a name is picked from the dropdown the query holds "[CODE] ชื่อ นามสกุล"
        // — the server must receive only the student code, scoped to the classroom.
        const bracketedCode = studentQuery.trim().match(/^\[([^\]]+)\]/)?.[1];
        const studentCode = selectedStudent?.studentCode ?? bracketedCode ?? studentQuery.trim();
        setIsAuthenticating(true);
        try { await onAuthenticateStudent(matchedClassroom.id, studentCode, pinInput); }
        catch (err) { setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ'); }
        finally { setIsAuthenticating(false); }
        return;
      }
      if (classroomStudents.length === 0) {
        setError('ยังไม่มีรายชื่อนักเรียนในห้องนี้ กรุณาเลือก "ลงทะเบียนนักเรียนใหม่"');
        return;
      }
      const typedCode = (studentQuery.trim().match(/^\[([^\]]+)\]/)?.[1] ?? studentQuery.trim()).toLowerCase();
      const target =
        classroomStudents.find((s) => s.id === selectedStudentId) ??
        classroomStudents.find((s) => s.studentCode.toLowerCase() === typedCode);
      if (!target) {
        setError('กรุณาค้นหาและเลือกรายชื่อนักเรียนจากรายการแนะนำก่อนเข้าสู่ระบบ');
        focusField('student-search-combobox');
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
        focusField('student-pin-input');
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

    if (!firstName.trim() || !lastName.trim() || !newCode.trim() || !newPin.trim()) {
      setError('กรุณากรอกชื่อ นามสกุล รหัสนักเรียน และตั้ง PIN 4–6 หลัก');
      return;
    }
    const newPinError = validateStrongPin(newPin);
    if (newPinError) {
      setError(getPinPolicyErrorMessage(newPinError));
      focusField('new-pin');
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
      const message = err instanceof Error ? err.message : 'ไม่สามารถลงทะเบียนนักเรียนได้';
      setError(message);
      if (message.includes('ลงทะเบียนในระบบแล้ว')) {
        setStudentMode('existing');
        setStudentQuery(newCode.trim());
        setSelectedStudentId('');
        focusField(isSupabaseMode ? 'student-pin-input' : 'student-search-combobox');
      }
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
      <div className="min-h-svh bg-paper-grid flex items-center justify-center p-4">
        <div className="lumio-enter w-full max-w-md bg-white rounded-[28px] border border-slate-200/80 shadow-[0_24px_70px_rgba(15,23,42,0.1)] p-6 sm:p-7 space-y-4">
          <button
            type="button"
            onClick={() => setShowForgotTeacher(false)}
            className="inline-flex items-center gap-1.5 min-h-[44px] -ml-1 px-1 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            กลับไปหน้าเข้าสู่ระบบ
          </button>
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center">
            <KeyRound className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">ลืมรหัสผ่าน?</h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              กรอกอีเมลบัญชีครูของคุณ เราจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปยังอีเมลนั้น
              (ขอคืนรหัสผ่านได้สัปดาห์ละ 1 ครั้งต่ออีเมล)
            </p>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700" htmlFor="forgot-teacher-email">อีเมลครู</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                id="forgot-teacher-email"
                type="email"
                autoComplete="email"
                autoFocus
                value={forgotTeacherEmail}
                onChange={(e) => setForgotTeacherEmail(e.target.value)}
                placeholder="teacher@school.ac.th"
                className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
          {forgotTeacherMsg && (
            <div role="alert" className={`p-3 rounded-xl text-xs font-medium ${forgotTeacherMsg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-rose-50 border border-rose-200 text-rose-700'}`}>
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
            className="w-full min-h-[48px] py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold transition active:scale-[0.985]"
          >
            {isSendingTeacherReset ? 'กำลังส่ง...' : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}
          </button>
        </div>
      </div>
    );
  }

  if (showForgotPin) {
    return (
      <div className="min-h-svh bg-paper-grid flex items-center justify-center p-4">
        <div className="lumio-enter w-full max-w-md bg-white rounded-[28px] border border-slate-200/80 shadow-[0_24px_70px_rgba(15,23,42,0.1)] p-6 sm:p-7 space-y-4">
          <button
            type="button"
            onClick={() => setShowForgotPin(false)}
            className="inline-flex items-center gap-1.5 min-h-[44px] -ml-1 px-1 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            กลับไปหน้าเข้าสู่ระบบ
          </button>
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center">
            <KeyRound className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">แจ้งลืม PIN</h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              เพื่อความปลอดภัย ระบบปิดการรีเซ็ตด้วยรหัสห้องแล้ว กรุณาส่งคำขอเพื่อให้<b>ครูประจำห้องหรือผู้ดูแลระบบ</b>อนุมัติและมอบ PIN ชั่วคราวให้คุณ
              {matchedClassroom ? <> (ห้องที่เลือก: <span className="font-bold text-slate-800">{matchedClassroom.roomName}</span>)</> : null}
            </p>
          </div>
          {!matchedClassroom && (
            <div role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
              กรุณากลับไปเลือกห้องเรียนก่อน แล้วค่อยกด &quot;แจ้งลืม PIN&quot;
            </div>
          )}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="forgot-pin-code">รหัสประจำตัวนักเรียน</label>
              <input
                id="forgot-pin-code"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={forgotPinCode}
                onChange={(e) => setForgotPinCode(e.target.value)}
                placeholder="รหัสนักเรียนของคุณ"
                className="w-full px-3.5 py-2.5 min-h-[48px] rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
          {forgotPinMsg && (
            <div role="alert" className={`p-3 rounded-xl text-xs font-medium leading-relaxed ${forgotPinMsg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-rose-50 border border-rose-200 text-rose-700'}`}>
              {forgotPinMsg.text}
            </div>
          )}
          <button
            type="button"
            disabled={isResettingPin || !matchedClassroom}
            onClick={handleRequestPinReset}
            className="w-full min-h-[48px] py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold transition active:scale-[0.985]"
          >
            {isResettingPin ? 'กำลังส่งคำขอ...' : 'ส่งคำขอแจ้งลืม PIN'}
          </button>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            ระบบจะไม่แสดงว่ามีบัญชีนี้อยู่หรือไม่ เพื่อคุ้มครองความเป็นส่วนตัวของนักเรียน
          </p>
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
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-svh overflow-x-clip flex items-center justify-center p-3 sm:p-6 bg-[#050b1f]">
        <LoginUniverseBackdrop />

        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 w-full max-w-[1000px] rounded-[28px] border border-white/15 shadow-[0_28px_80px_rgba(2,6,23,0.55)] overflow-hidden grid md:grid-cols-12"
        >
          {/* Left Cosmic Beacon Column (locked proportion across all tabs) */}
          <div className="md:col-span-5 relative overflow-hidden text-white p-5 sm:p-8 lg:p-9 flex flex-col justify-between bg-[linear-gradient(155deg,rgba(7,19,48,0.72),rgba(12,30,74,0.56))] backdrop-blur-md border-b md:border-b-0 md:border-r border-white/10">
            {/* Subtle beacon halo framing the logo */}
            <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 overflow-hidden">
              <div
                className="absolute -left-16 -top-16 w-64 h-64 rounded-full blur-3xl opacity-55"
                style={{
                  background: 'radial-gradient(circle, rgba(56,189,248,0.55) 0%, rgba(37,99,235,0.18) 50%, transparent 75%)',
                }}
              />
              <div className="hidden md:block absolute -right-14 -bottom-14 w-56 h-56 rounded-full border border-sky-200/15" />
              <div className="hidden md:block absolute -right-4 -bottom-4 w-40 h-40 rounded-full border border-amber-200/15" />
            </div>

            <div className="relative space-y-4 sm:space-y-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-[linear-gradient(145deg,#38bdf8,#1d4ed8)] text-base font-extrabold text-white shadow-[0_0_24px_rgba(56,189,248,0.55),0_8px_20px_rgba(29,78,216,0.45)]">
                    <motion.span
                      aria-hidden="true"
                      animate={{ scale: [1, 1.24, 1], opacity: [0.55, 0.12, 0.55] }}
                      transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-0 rounded-xl border border-sky-200/70"
                    />
                    <span className="relative">∑+</span>
                  </div>
                  <div>
                    <span className="block text-xl font-extrabold tracking-tight leading-none">LUMIO</span>
                    <span className="block text-[10px] font-medium text-sky-200/80 tracking-wide mt-0.5">
                      จักรวาลคณิตศาสตร์
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full bg-white/10 border border-white/15 backdrop-blur text-slate-100 font-semibold shrink-0">
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${isSupabaseMode ? 'bg-emerald-400' : 'bg-amber-300'}`}
                  />
                  {isSupabaseMode ? 'ระบบออนไลน์' : modeLabel}
                </span>
              </div>

              <div>
                <p className="text-xs font-medium text-sky-200/95">
                  {db.school.name} • ปีการศึกษา {currentSchoolYear?.yearLabel ?? '-'}
                </p>
                <h1 className="mt-2 text-[21px] sm:text-[26px] lg:text-[28px] font-bold leading-[1.35] text-balance">
                  แสงนำทางสู่จักรวาลคณิตศาสตร์
                </h1>
                <p className="mt-3 hidden text-sm leading-relaxed text-sky-100/80 md:block">
                  พื้นที่เรียนรู้สำหรับโรงเรียนไทย แยกประสบการณ์ตามระดับชั้น อนุบาล ประถม และมัธยมอย่างชัดเจน
                </p>
              </div>
            </div>

            <div className="relative hidden md:block space-y-3 pt-6 mt-8 border-t border-white/15 text-[13px] text-slate-100/90">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-sky-400/15 border border-sky-200/20 flex items-center justify-center shrink-0">
                  <Search className="w-4 h-4 text-sky-300" aria-hidden="true" />
                </span>
                <span>ค้นหาห้องเรียนและรายชื่อนักเรียนได้ทันที</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-200/20 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4 text-amber-200" aria-hidden="true" />
                </span>
                <span>รองรับอนุบาล ประถมศึกษา และมัธยมศึกษา</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-emerald-400/15 border border-emerald-200/20 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                </span>
                <span>ติดตั้งเป็นแอป (PWA) ได้ทั้งมือถือและคอมพิวเตอร์</span>
              </div>
            </div>
          </div>

          {/* Right Form Column — ultra-crisp, solid surface, tappable immediately without waiting for 3D */}
          <div className="md:col-span-7 bg-white/[0.97] p-5 sm:p-8 lg:p-9 flex flex-col justify-center">
          {selectedRole !== 'admin' && (
            <div className="mb-4 sm:mb-5">
              <p className="mb-2 hidden text-[11px] font-semibold uppercase tracking-wider text-slate-500 sm:block">
                เลือกบทบาทผู้ใช้งาน
              </p>
              <div role="tablist" aria-label="เลือกบทบาทผู้ใช้งาน" className="grid grid-cols-2 gap-2">
                {[
                  { id: 'student' as const, label: 'นักเรียน', icon: <GraduationCap className="w-4 h-4" aria-hidden="true" /> },
                  { id: 'teacher' as const, label: 'คุณครู', icon: <BookOpen className="w-4 h-4" aria-hidden="true" /> },
                ].map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedRole === role.id}
                    onClick={() => {
                      setSelectedRole(role.id);
                      setError('');
                    }}
                    className={`min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-sm font-semibold transition-all active:scale-[0.985] ${
                      selectedRole === role.id
                        ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {role.icon}
                    {role.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedRole === 'student' && (
            <form onSubmit={handleStudentSubmit} className="space-y-3.5 sm:space-y-4">
              {/* Grade & Classroom Autocomplete */}
              <div ref={classroomBoxRef} className="relative space-y-1.5">
                <label
                  htmlFor="classroom-search-combobox"
                  className="block text-xs font-semibold text-slate-700"
                >
                  ระดับชั้นหรือห้องเรียน
                </label>

                {matchedClassroom ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-300 bg-blue-50/80 px-3.5 py-2 min-h-[48px]">
                    <span className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
                      <span className="font-bold text-sm text-blue-950 truncate">{matchedClassroom.roomName}</span>
                      {matchedClassroom.joinCode && (
                        <span className="font-mono text-xs text-blue-700 shrink-0">{matchedClassroom.joinCode}</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleClearClassroom();
                        requestAnimationFrame(() => document.getElementById('classroom-search-combobox')?.focus());
                      }}
                      className="min-h-[40px] px-2.5 rounded-lg text-xs font-bold text-blue-700 hover:bg-blue-100/70 transition shrink-0"
                    >
                      เปลี่ยนห้อง
                    </button>
                  </div>
                ) : (
                <>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    id="classroom-search-combobox"
                    type="text"
                    autoComplete="off"
                    value={classroomQuery}
                    aria-expanded={isClassroomOpen && Boolean(classroomQuery.trim())}
                    aria-haspopup="listbox"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setIsClassroomOpen(false);
                      if (e.key === 'ArrowDown') setIsClassroomOpen(true);
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (matchedClassrooms[0]) handleSelectClassroom(matchedClassrooms[0]);
                        else if (matchedGrades[0]) handleSelectGrade(matchedGrades[0]);
                      }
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
                    className="w-full min-h-[48px] pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition"
                  />
                  {classroomQuery && (
                    <button
                      type="button"
                      onClick={handleClearClassroom}
                      aria-label="ล้างการเลือกห้องเรียน"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {isClassroomOpen && !matchedClassroom && classroomQuery.trim() && (
                  <div className="lumio-slim-scroll absolute z-40 mt-1.5 w-full rounded-2xl border border-slate-200 bg-white shadow-[0_18px_42px_rgba(15,23,42,0.14)] ring-1 ring-slate-200/70 max-h-60 overflow-y-auto py-1.5">
                    {matchedGrades.length === 0 && matchedClassrooms.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-rose-600 font-medium">
                        ไม่พบห้องเรียนที่ตรงกัน — ลองพิมพ์แบบสั้น ๆ เช่น ป6, ม3 หรือ อ1
                      </div>
                    ) : (
                      <>
                        {matchedGrades.length > 0 && (
                          <div className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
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
                              className="w-full min-h-[40px] text-left px-3.5 py-2 text-sm hover:bg-slate-50 flex items-center justify-between transition"
                            >
                              <span className="font-semibold text-slate-900">
                                {g.name}{' '}
                                <span className="text-xs font-normal text-slate-500">
                                  ({CATEGORY_LABELS[g.category]})
                                </span>
                              </span>
                              <span className="text-xs text-slate-500 font-mono">{roomCount} ห้อง</span>
                            </button>
                          );
                        })}

                        {matchedClassrooms.length > 0 && (
                          <div className="px-3.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-t border-slate-100 mt-1">
                            ห้องเรียน
                          </div>
                        )}
                        {matchedClassrooms.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectClassroom(c)}
                            className="w-full min-h-[40px] text-left px-3.5 py-2 text-sm hover:bg-blue-50 flex items-center justify-between transition"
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
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:border-blue-600 hover:bg-blue-50 text-xs font-bold text-slate-800 transition"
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

              <div role="tablist" aria-label="ประเภทการเข้าสู่ระบบนักเรียน" className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold gap-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={studentMode === 'existing'}
                  onClick={() => setStudentMode('existing')}
                  className={`min-h-[40px] py-2 px-2 rounded-lg transition ${
                    studentMode === 'existing'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  มีชื่อในห้องแล้ว
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={studentMode === 'new'}
                  onClick={() => setStudentMode('new')}
                  className={`min-h-[40px] py-2 px-2 rounded-lg transition ${
                    studentMode === 'new'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ลงทะเบียนนักเรียนใหม่
                </button>
              </div>

              {studentMode === 'existing' ? (
                <div className="space-y-3.5">
                  {/* Student Search / Code Input */}
                  <div ref={comboboxRef} className="relative">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="student-search-combobox"
                        className="flex items-center gap-2 text-xs font-semibold text-slate-700"
                      >
                        <span>{isSupabaseMode ? 'รหัสประจำตัวนักเรียน' : 'รายชื่อนักเรียนในห้อง'}</span>
                        {matchedClassroom && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[11px] font-semibold">
                            {matchedClassroom.roomName}
                          </span>
                        )}
                      </label>
                      {selectedStudent && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          <Check className="w-3 h-3" /> เลือกแล้ว
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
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
                            setPinInput('');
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
                            ? (isSupabaseMode ? 'กรอกรหัสนักเรียนของคุณ' : 'พิมพ์รหัส (เช่น 67001) หรือชื่อ')
                            : 'เลือกห้องเรียนด้านบนก่อน'
                        }
                        className={`w-full min-h-[48px] pl-10 pr-10 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400 transition ${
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
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {isDropdownOpen && !selectedStudent && matchedClassroom && !isSupabaseMode && (
                      <div
                        id="student-search-listbox"
                        role="listbox"
                        className="lumio-slim-scroll absolute z-40 mt-1.5 w-full rounded-2xl border border-slate-200 bg-white shadow-[0_18px_42px_rgba(15,23,42,0.14)] ring-1 ring-slate-200/70 max-h-60 overflow-y-auto py-1.5"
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
                                className={`w-full min-h-[42px] text-left px-3.5 py-2 text-sm flex items-center justify-between gap-2 transition ${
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

                  {/* PIN Input */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="student-pin-input"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        รหัส PIN
                      </label>
                      {isSupabaseMode && (
                        <button
                          type="button"
                          onClick={() => { setForgotPinCode(selectedStudent?.studentCode ?? studentQuery.trim().match(/^\[([^\]]+)\]/)?.[1] ?? studentQuery.trim()); setForgotPinMsg(null); setShowForgotPin(true); }}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline-offset-2 hover:underline px-1.5 py-1 -my-1 rounded-md"
                        >
                          ลืม PIN?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input
                        id="student-pin-input"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        autoComplete="off"
                        value={pinInput}
                        onChange={(e) => {
                          setPinInput(e.target.value.replace(/\D/g, ''));
                          setError('');
                        }}
                        placeholder="กรอกรหัส PIN 4–6 หลัก"
                        className="w-full min-h-[48px] pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        aria-label={showPin ? 'ซ่อนรหัส PIN' : 'แสดงรหัส PIN'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {!isSupabaseMode && (
                      <p className="mt-1.5 text-xs text-slate-500">
                        โหมดทดลองในเครื่องนี้: นักเรียนใช้ PIN{' '}
                        <span className="font-bold text-slate-700 font-mono">1234</span> เพื่อทดสอบ
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {isSupabaseMode && (
                    <div>
                      <label htmlFor="new-join-code" className="block text-xs font-semibold text-slate-700 mb-1">
                        รหัสเข้าห้องเรียนจากครู
                      </label>
                      <input
                        id="new-join-code"
                        type="text"
                        autoComplete="off"
                        maxLength={128}
                        value={newJoinCode}
                        onChange={(e) => setNewJoinCode(e.target.value)}
                        placeholder="กรอกรหัสที่ครูแจ้ง"
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="new-first-name" className="block text-xs font-semibold text-slate-700 mb-1">ชื่อ</label>
                      <input
                        id="new-first-name"
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="ต้นกล้า"
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-last-name" className="block text-xs font-semibold text-slate-700 mb-1">
                        นามสกุล
                      </label>
                      <input
                        id="new-last-name"
                        type="text"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="มานะ"
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label htmlFor="new-nickname" className="block text-xs font-semibold text-slate-700 mb-1">
                        ชื่อเล่น
                      </label>
                      <input
                        id="new-nickname"
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder="กล้า"
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-student-code" className="block text-xs font-semibold text-slate-700 mb-1">
                        รหัสนักเรียน
                      </label>
                      <input
                        id="new-student-code"
                        type="text"
                        inputMode="numeric"
                        value={newCode}
                        onChange={(e) => setNewCode(e.target.value)}
                        placeholder="67009"
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label htmlFor="new-student-pin" className="block text-xs font-semibold text-slate-700 mb-1">
                        ตั้ง PIN
                      </label>
                      <input
                        id="new-student-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                        placeholder="4–6 หลัก"
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                disabled={remainingLockSec > 0 || isAuthenticating}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 py-3 text-sm font-semibold text-white shadow-[0_6px_16px_rgba(29,78,216,0.22)] transition-all hover:bg-blue-800 active:scale-[0.985] disabled:opacity-50"
              >
                {remainingLockSec > 0 ? (
                  `กรุณารอ ${remainingLockSec} วินาที`
                ) : isAuthenticating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    กำลังตรวจสอบ...
                  </>
                ) : (
                  <>
                    {studentMode === 'new' ? 'ลงทะเบียนและเข้าสู่ห้องเรียน' : 'เข้าสู่ห้องเรียน'} <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => { setSelectedRole('admin'); setError(''); setShowStaffPassword(false); }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  เข้าสู่ระบบผู้ดูแลระบบ
                </button>
              </div>
            </form>
          )}

          {selectedRole === 'teacher' && (
            <div className="space-y-4">
              {isSupabaseMode ? (
                <form className="space-y-3.5" onSubmit={async (event) => {
                  event.preventDefault(); setError(''); setIsAuthenticating(true);
                  try { await onAuthenticateStaff(staffEmail, staffPassword, 'teacher'); }
                  catch (err) { setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ'); }
                  finally { setIsAuthenticating(false); }
                }}>
                  <div>
                    <label htmlFor="teacher-email-input" className="block text-xs font-semibold text-slate-700 mb-1.5">อีเมลครู</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input
                        id="teacher-email-input"
                        type="email"
                        autoComplete="username"
                        required
                        placeholder="teacher@school.ac.th"
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 transition"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="teacher-password-input" className="block text-xs font-semibold text-slate-700">รหัสผ่าน</label>
                      <button
                        type="button"
                        onClick={() => { setForgotTeacherMsg(null); setForgotTeacherEmail(staffEmail); setShowForgotTeacher(true); }}
                        className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline-offset-2 hover:underline py-1"
                      >
                        ลืมรหัสผ่าน?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input
                        id="teacher-password-input"
                        type={showStaffPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        placeholder="กรอกรหัสผ่านของคุณ"
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        className="w-full min-h-[48px] pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowStaffPassword((v) => !v)}
                        aria-label={showStaffPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                      >
                        {showStaffPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">{error}</div>}
                  <button
                    disabled={isAuthenticating}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.985] disabled:opacity-50 text-white text-sm font-semibold shadow-[0_6px_16px_rgba(29,78,216,0.22)] transition-all"
                  >
                    {isAuthenticating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        กำลังตรวจสอบ...
                      </>
                    ) : (
                      <>เข้าสู่ระบบครู <ArrowRight className="w-4 h-4" /></>
                    )}
                  </button>
                  <div className="pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => { setSelectedRole('admin'); setError(''); setShowStaffPassword(false); }}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition"
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      เข้าสู่ระบบผู้ดูแลระบบ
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
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => { setSelectedRole('student'); setError(''); setShowStaffPassword(false); }}
                className="inline-flex items-center gap-1.5 min-h-[44px] -ml-1 px-1 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                กลับไปหน้าเข้าสู่ระบบนักเรียน / คุณครู
              </button>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">เข้าสู่ระบบผู้ดูแลโรงเรียน</h2>
                  <p className="text-xs text-slate-500">จัดการโครงสร้างชั้นเรียน บัญชีผู้ใช้ และสิทธิ์ครู</p>
                </div>
              </div>
              {isSupabaseMode ? (
                <form className="space-y-3.5" onSubmit={async (event) => {
                  event.preventDefault(); setError(''); setIsAuthenticating(true);
                  try { await onAuthenticateStaff(staffEmail, staffPassword, 'admin'); }
                  catch (err) { setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ'); }
                  finally { setIsAuthenticating(false); }
                }}>
                  <div>
                    <label htmlFor="admin-email-input" className="block text-xs font-semibold text-slate-700 mb-1.5">อีเมลผู้ดูแลระบบ</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input
                        id="admin-email-input"
                        type="email"
                        autoComplete="username"
                        required
                        placeholder="admin@school.ac.th"
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 transition"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="admin-password-input" className="block text-xs font-semibold text-slate-700 mb-1.5">รหัสผ่าน</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input
                        id="admin-password-input"
                        type={showStaffPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        placeholder="กรอกรหัสผ่านผู้ดูแลระบบ"
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        className="w-full min-h-[48px] pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowStaffPassword((v) => !v)}
                        aria-label={showStaffPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                      >
                        {showStaffPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">{error}</div>}
                  <button
                    disabled={isAuthenticating}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.985] disabled:opacity-50 text-white text-sm font-semibold shadow-[0_6px_16px_rgba(29,78,216,0.22)] transition-all"
                  >
                    {isAuthenticating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        กำลังตรวจสอบ...
                      </>
                    ) : (
                      <>เข้าสู่ระบบผู้ดูแล <ArrowRight className="w-4 h-4" /></>
                    )}
                  </button>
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
              <p className="text-xs text-slate-500 leading-relaxed">
                สำหรับผู้ดูแลระบบที่ได้รับสิทธิ์เท่านั้น ระบบไม่อนุญาตให้สมัครผู้ดูแลระบบใหม่จากหน้าสาธารณะ
              </p>
            </div>
          )}

        </div>
        </motion.div>
      </div>
    </MotionConfig>
  );
};
