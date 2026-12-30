import { SEED_DATABASE } from '../data/seedData';
import { AppDatabase, PinResetRequestItem } from '../types';
import { SupabaseDataRepository } from './supabaseDataRepository';

interface DataRepository {
  readonly mode: 'local_demo' | 'local_excel' | 'supabase';
  readonly modeLabel: string;
  loadDatabase(): AppDatabase;
  saveDatabase(db: AppDatabase): void;
  loadSessionUserId(): string | null;
  saveSessionUserId(userId: string | null): void;
  loadSelectedAcademicYearId(): string | null;
  saveSelectedAcademicYearId(yearId: string | null): void;
  resetToSeed(): AppDatabase;
  loadDatabaseAsync(): Promise<AppDatabase>;
  saveDatabaseAsync(db: AppDatabase, role?: 'teacher' | 'admin'): Promise<void>;
  getServerClockOffsetMs(): number;
  isPhase1SecurityReady(): boolean;
  getSessionProfileId(): Promise<string | null>;
  authenticateStudent(schoolCode: string, classroomId: string, studentCode: string, pin: string): Promise<string>;
  authenticateStaff(email: string, password: string, role: 'teacher' | 'admin'): Promise<string>;
  registerStudentRemote(input: { classroomId: string; joinCode: string; firstName: string; lastName: string; nickname?: string; studentCode: string; pin: string }): Promise<string>;
  signOutAsync(): Promise<void>;
  saveQuizDraft(attempt: AppDatabase['quizAttempts'][number]): Promise<void>;
  submitQuizAttempt(attemptId: string, draftAnswers: Record<string, string>): Promise<AppDatabase['quizAttempts'][number] | null>;
  startQuizAttempt(lessonId: string): Promise<AppDatabase['quizAttempts'][number]>;
  createTeacherAccount(input: { fullName: string; email: string; password: string }): Promise<void>;
  deleteTeacherAccount(teacherId: string): Promise<void>;
  deleteStudentAccount(studentId: string): Promise<void>;
  resetTeacherPassword(teacherId: string, newPassword: string): Promise<void>;
  resetStudentPin(studentId: string, newPin?: string): Promise<{ temporaryPin?: string; expiresAt?: string }>;
  requestPinReset(schoolCode: string, classroomId: string, studentCode: string): Promise<string>;
  changeOwnPin(currentPin: string, newPin: string): Promise<void>;
  listPinResetRequests(): Promise<PinResetRequestItem[]>;
  approvePinResetRequest(requestId: string): Promise<{ temporaryPin: string; expiresAt: string; studentCode: string }>;
  rejectPinResetRequest(requestId: string, note?: string): Promise<void>;
  acceptPdpaNotice(version?: string): Promise<string>;
  gradeWrittenAnswer(attemptId: string, questionId: string, earnedPoints: number, feedback: string): Promise<void>;
}

const STORAGE_KEY = 'lumio_math_db_v3';
const SESSION_KEY = 'lumio_math_session_v3';
const YEAR_CONTEXT_KEY = 'lumio_math_selected_year_v1';

function migrateDatabaseIfNeeded(rawDb: AppDatabase): AppDatabase {
  const defaultYearId =
    rawDb.academicYears.find((y) => y.isActive)?.id ?? rawDb.academicYears[0]?.id ?? 'ay-2569';

  const academicYears = rawDb.academicYears.map((y) => ({
    ...y,
    status: y.status ?? ('active' as const),
  }));

  const grades = rawDb.grades.map((g) => ({
    ...g,
    academicYearId: g.academicYearId ?? defaultYearId,
  }));

  const studentEnrollments =
    rawDb.studentEnrollments && rawDb.studentEnrollments.length > 0
      ? rawDb.studentEnrollments
      : rawDb.students.map((s) => ({
          id: `enr-${s.academicYearId}-${s.id}`,
          studentId: s.id,
          schoolId: s.schoolId,
          academicYearId: s.academicYearId,
          gradeId: s.gradeId,
          classroomId: s.classroomId,
          status: s.status,
          enrolledAt: new Date().toISOString(),
        }));

  const teachers = rawDb.teachers.map((t) => ({
    ...t,
    assignmentsByYear: t.assignmentsByYear ?? {
      [defaultYearId]: {
        academicYearId: defaultYearId,
        assignedGradeIds: t.assignedGradeIds,
        assignedClassroomIds: t.assignedClassroomIds,
      },
    },
  }));

  const scores = rawDb.scores.map((sc) => {
    const les = rawDb.lessons.find((l) => l.id === sc.lessonId);
    return {
      ...sc,
      academicYearId: sc.academicYearId ?? les?.academicYearId ?? defaultYearId,
    };
  });

  const quizAttempts = rawDb.quizAttempts.map((qa) => {
    const les = rawDb.lessons.find((l) => l.id === qa.lessonId);
    return {
      ...qa,
      academicYearId: qa.academicYearId ?? les?.academicYearId ?? defaultYearId,
    };
  });

  const lessons = rawDb.lessons.map((l) => ({
    ...l,
    explanationPolicy:
      l.explanationPolicy ??
      (l.showExplanations === false ? ('hidden' as const) : ('answer_and_explanation' as const)),
  }));

  return {
    ...rawDb,
    school: {
      ...rawDb.school,
      currentAcademicYearId: rawDb.school.currentAcademicYearId ?? defaultYearId,
    },
    academicYears,
    grades,
    studentEnrollments,
    teachers,
    lessons,
    scores,
    quizAttempts,
  };
}

export class LocalStorageAdapter implements DataRepository {
  readonly mode = 'local_demo' as const;
  readonly modeLabel = 'โหมดทดลอง (LocalStorage)';

  loadDatabase(): AppDatabase {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_DATABASE));
        return SEED_DATABASE;
      }
      return migrateDatabaseIfNeeded(JSON.parse(raw) as AppDatabase);
    } catch {
      return SEED_DATABASE;
    }
  }

  saveDatabase(db: AppDatabase): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore storage quota errors
    }
  }

  loadSessionUserId(): string | null {
    try {
      return localStorage.getItem(SESSION_KEY);
    } catch {
      return null;
    }
  }

  saveSessionUserId(userId: string | null): void {
    try {
      if (userId) {
        localStorage.setItem(SESSION_KEY, userId);
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  loadSelectedAcademicYearId(): string | null {
    try {
      return localStorage.getItem(YEAR_CONTEXT_KEY);
    } catch {
      return null;
    }
  }

  saveSelectedAcademicYearId(yearId: string | null): void {
    try {
      if (yearId) localStorage.setItem(YEAR_CONTEXT_KEY, yearId);
      else localStorage.removeItem(YEAR_CONTEXT_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  resetToSeed(): AppDatabase {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_DATABASE));
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore
    }
    return SEED_DATABASE;
  }

  async loadDatabaseAsync(): Promise<AppDatabase> { return this.loadDatabase(); }
  async saveDatabaseAsync(db: AppDatabase): Promise<void> { this.saveDatabase(db); }
  getServerClockOffsetMs(): number { return 0; }
  isPhase1SecurityReady(): boolean { return false; }
  async getSessionProfileId(): Promise<string | null> { return this.loadSessionUserId(); }
  async authenticateStudent(): Promise<string> { throw new Error('Local demo ใช้การตรวจ PIN ในหน้าแอป'); }
  async authenticateStaff(): Promise<string> { throw new Error('Local demo ใช้การเลือกบัญชีตัวอย่าง'); }
  async registerStudentRemote(): Promise<string> { throw new Error('Local demo ใช้การลงทะเบียนในเครื่อง'); }
  async signOutAsync(): Promise<void> { this.saveSessionUserId(null); }
  async saveQuizDraft(): Promise<void> { /* LocalStorage state is saved through saveDatabase. */ }
  async submitQuizAttempt(): Promise<AppDatabase['quizAttempts'][number] | null> { return null; }
  async startQuizAttempt(): Promise<AppDatabase['quizAttempts'][number]> { throw new Error('ใช้โหมดตัวอย่างสำหรับเริ่มแบบทดสอบ'); }
  async createTeacherAccount(): Promise<void> { throw new Error('Local demo ใช้การสร้างบัญชีตัวอย่าง'); }
  async deleteTeacherAccount(): Promise<void> { throw new Error('Local demo ลบบัญชีผ่าน state ของแอป'); }
  async deleteStudentAccount(): Promise<void> { throw new Error('Local demo ลบบัญชีผ่าน state ของแอป'); }
  async resetTeacherPassword(): Promise<void> { throw new Error('Local demo ไม่ใช้รหัสผ่านครู'); }
  async resetStudentPin(): Promise<{ temporaryPin?: string; expiresAt?: string }> { return {}; }
  async requestPinReset(): Promise<string> { return 'โหมดทดลอง: ระบบส่งคำขอรีเซ็ต PIN จำลองเรียบร้อยแล้ว'; }
  async changeOwnPin(): Promise<void> { /* Handled in store state for demo mode. */ }
  async listPinResetRequests(): Promise<PinResetRequestItem[]> { return []; }
  async approvePinResetRequest(): Promise<{ temporaryPin: string; expiresAt: string; studentCode: string }> { throw new Error('ใช้โหมด Supabase สำหรับอนุมัติคำขอรีเซ็ต PIN'); }
  async rejectPinResetRequest(): Promise<void> { /* No-op in local demo */ }
  async acceptPdpaNotice(): Promise<string> { return new Date().toISOString(); }
  async gradeWrittenAnswer(): Promise<void> { /* Handled in store state for demo mode. */ }
}

/**
 * Interim private storage: the local Excel server (server/excelServer.mjs)
 * keeps the whole database in data/lumio.xlsx on this machine.
 * LocalStorage acts as an offline cache/fallback: if the Excel server is not
 * running, the app still works exactly like LocalStorageAdapter, and the
 * first successful load seeds the Excel file from the cache.
 */
class ExcelFileAdapter implements DataRepository {
  readonly mode = 'local_excel' as const;
  readonly modeLabel = import.meta.env.DEV
    ? 'Excel ในเครื่อง (data/lumio.xlsx)'
    : 'โหมดทดลอง (เบราว์เซอร์เครื่องนี้)';
  private fallback = new LocalStorageAdapter();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saveQueue: Promise<unknown> = Promise.resolve();

  loadDatabase(): AppDatabase {
    return this.fallback.loadDatabase();
  }

  saveDatabase(db: AppDatabase): void {
    this.fallback.saveDatabase(db);
    this.queueExcelSave(db);
  }

  private queueExcelSave(db: AppDatabase): Promise<unknown> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    const write = new Promise<unknown>((resolve, reject) => {
      this.saveTimer = setTimeout(() => {
        this.saveTimer = null;
        this.saveQueue = this.saveQueue
          .then(() => this.putToExcel(db))
          .then(resolve, reject);
      }, 600);
    });
    write.catch(() => undefined);
    return write;
  }

  private async putToExcel(db: AppDatabase): Promise<void> {
    const res = await fetch('/api/data', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ db }),
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => null);
      throw new Error(`บันทึก Excel ไม่สำเร็จ (${res.status})${detail?.error ? `: ${detail.error}` : ''}`);
    }
  }

  loadSessionUserId(): string | null { return this.fallback.loadSessionUserId(); }
  saveSessionUserId(userId: string | null): void { this.fallback.saveSessionUserId(userId); }
  loadSelectedAcademicYearId(): string | null { return this.fallback.loadSelectedAcademicYearId(); }
  saveSelectedAcademicYearId(yearId: string | null): void { this.fallback.saveSelectedAcademicYearId(yearId); }

  resetToSeed(): AppDatabase {
    const fresh = this.fallback.resetToSeed();
    this.queueExcelSave(fresh);
    return fresh;
  }

  async loadDatabaseAsync(): Promise<AppDatabase> {
    try {
      const res = await fetch('/api/data');
      if (res.ok) {
        const data = await res.json();
        if (data?.db) {
          const migrated = migrateDatabaseIfNeeded(data.db as AppDatabase);
          this.fallback.saveDatabase(migrated);
          return migrated;
        }
        // Excel file does not exist yet: seed it from the local cache/seed.
        const local = this.fallback.loadDatabase();
        await this.putToExcel(local).catch(() => undefined);
        return local;
      }
    } catch {
      // Excel server offline — transparently fall back to LocalStorage.
    }
    return this.fallback.loadDatabase();
  }

  async saveDatabaseAsync(db: AppDatabase): Promise<void> {
    this.fallback.saveDatabase(db);
    await this.queueExcelSave(db);
  }
  getServerClockOffsetMs(): number { return 0; }
  isPhase1SecurityReady(): boolean { return false; }
  async getSessionProfileId(): Promise<string | null> { return this.loadSessionUserId(); }
  async authenticateStudent(): Promise<string> { throw new Error('โหมด Excel ใช้การตรวจ PIN ในหน้าแอป'); }
  async authenticateStaff(): Promise<string> { throw new Error('โหมด Excel ใช้การเลือกบัญชีตัวอย่าง'); }
  async registerStudentRemote(): Promise<string> { throw new Error('โหมด Excel ใช้การลงทะเบียนในเครื่อง'); }
  async signOutAsync(): Promise<void> { this.saveSessionUserId(null); }
  async saveQuizDraft(): Promise<void> { /* State persists through saveDatabase -> Excel. */ }
  async submitQuizAttempt(): Promise<AppDatabase['quizAttempts'][number] | null> { return null; }
  async startQuizAttempt(): Promise<AppDatabase['quizAttempts'][number]> { throw new Error('ใช้โหมดตัวอย่างสำหรับเริ่มแบบทดสอบ'); }
  async createTeacherAccount(): Promise<void> { throw new Error('โหมด Excel ใช้การสร้างบัญชีตัวอย่าง'); }
  async deleteTeacherAccount(): Promise<void> { throw new Error('โหมด Excel ลบบัญชีผ่าน state ของแอป'); }
  async deleteStudentAccount(): Promise<void> { throw new Error('โหมด Excel ลบบัญชีผ่าน state ของแอป'); }
  async resetTeacherPassword(): Promise<void> { throw new Error('โหมด Excel ไม่ใช้รหัสผ่านครู'); }
  async resetStudentPin(): Promise<{ temporaryPin?: string; expiresAt?: string }> { return {}; }
  async requestPinReset(): Promise<string> { return 'โหมดทดลอง: ระบบส่งคำขอรีเซ็ต PIN จำลองเรียบร้อยแล้ว'; }
  async changeOwnPin(): Promise<void> { /* Handled in store state for demo mode. */ }
  async listPinResetRequests(): Promise<PinResetRequestItem[]> { return []; }
  async approvePinResetRequest(): Promise<{ temporaryPin: string; expiresAt: string; studentCode: string }> { throw new Error('ใช้โหมด Supabase สำหรับอนุมัติคำขอรีเซ็ต PIN'); }
  async rejectPinResetRequest(): Promise<void> { /* No-op in local demo */ }
  async acceptPdpaNotice(): Promise<string> { return new Date().toISOString(); }
  async gradeWrittenAnswer(): Promise<void> { /* Handled in store state for demo mode. */ }
}

class SupabaseAdapter implements DataRepository {
  readonly mode = 'supabase' as const;
  readonly modeLabel = 'Supabase';
  private fallback = new LocalStorageAdapter();
  private remote = new SupabaseDataRepository();

  loadDatabase(): AppDatabase {
    return this.fallback.loadDatabase();
  }

  saveDatabase(db: AppDatabase): void {
    this.fallback.saveDatabase(db);
  }

  loadSessionUserId(): string | null {
    return this.fallback.loadSessionUserId();
  }

  saveSessionUserId(userId: string | null): void {
    this.fallback.saveSessionUserId(userId);
  }

  loadSelectedAcademicYearId(): string | null {
    try {
      return localStorage.getItem(YEAR_CONTEXT_KEY);
    } catch {
      return null;
    }
  }

  saveSelectedAcademicYearId(yearId: string | null): void {
    try {
      if (yearId) localStorage.setItem(YEAR_CONTEXT_KEY, yearId);
      else localStorage.removeItem(YEAR_CONTEXT_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  resetToSeed(): AppDatabase {
    return this.fallback.resetToSeed();
  }

  loadDatabaseAsync(): Promise<AppDatabase> { return this.remote.loadDatabase(); }
  saveDatabaseAsync(db: AppDatabase, role: 'teacher' | 'admin' = 'admin'): Promise<void> { return this.remote.saveDatabase(db, role); }
  getServerClockOffsetMs(): number { return this.remote.getServerClockOffsetMs(); }
  isPhase1SecurityReady(): boolean { return this.remote.isPhase1SecurityReady(); }
  getSessionProfileId(): Promise<string | null> { return this.remote.getSessionProfileId(); }
  authenticateStudent(schoolCode: string, classroomId: string, studentCode: string, pin: string): Promise<string> { return this.remote.authenticateStudent(schoolCode, classroomId, studentCode, pin); }
  authenticateStaff(email: string, password: string, role: 'teacher' | 'admin'): Promise<string> { return this.remote.authenticateStaff(email, password, role); }
  registerStudentRemote(input: { classroomId: string; joinCode: string; firstName: string; lastName: string; nickname?: string; studentCode: string; pin: string }): Promise<string> { return this.remote.registerStudent(input); }
  signOutAsync(): Promise<void> { return this.remote.signOut(); }
  saveQuizDraft(attempt: AppDatabase['quizAttempts'][number]): Promise<void> { return this.remote.saveQuizDraft(attempt); }
  submitQuizAttempt(attemptId: string, draftAnswers: Record<string, string>): Promise<AppDatabase['quizAttempts'][number] | null> { return this.remote.submitQuizAttempt(attemptId, draftAnswers); }
  startQuizAttempt(lessonId: string): Promise<AppDatabase['quizAttempts'][number]> { return this.remote.startQuizAttempt(lessonId); }
  createTeacherAccount(input: { fullName: string; email: string; password: string }): Promise<void> { return this.remote.createTeacherAccount(input); }
  deleteTeacherAccount(teacherId: string): Promise<void> { return this.remote.deleteTeacherAccount(teacherId); }
  deleteStudentAccount(studentId: string): Promise<void> { return this.remote.deleteStudentAccount(studentId); }
  resetTeacherPassword(teacherId: string, newPassword: string): Promise<void> { return this.remote.resetTeacherPassword(teacherId, newPassword); }
  resetStudentPin(studentId: string, newPin?: string): Promise<{ temporaryPin?: string; expiresAt?: string }> { return this.remote.resetStudentPin(studentId, newPin); }
  requestPinReset(schoolCode: string, classroomId: string, studentCode: string): Promise<string> { return this.remote.requestPinReset(schoolCode, classroomId, studentCode); }
  changeOwnPin(currentPin: string, newPin: string): Promise<void> { return this.remote.changeOwnPin(currentPin, newPin); }
  listPinResetRequests(): Promise<PinResetRequestItem[]> { return this.remote.listPinResetRequests(); }
  approvePinResetRequest(requestId: string): Promise<{ temporaryPin: string; expiresAt: string; studentCode: string }> { return this.remote.approvePinResetRequest(requestId); }
  rejectPinResetRequest(requestId: string, note?: string): Promise<void> { return this.remote.rejectPinResetRequest(requestId, note); }
  acceptPdpaNotice(version = '1.0'): Promise<string> { return this.remote.acceptPdpaNotice(version); }
  gradeWrittenAnswer(attemptId: string, questionId: string, earnedPoints: number, feedback: string): Promise<void> { return this.remote.gradeWrittenAnswer(attemptId, questionId, earnedPoints, feedback); }
}

export function createDataRepository(): DataRepository {
  const hasSupabaseEnv =
    Boolean(import.meta.env.VITE_SUPABASE_URL) &&
    Boolean(import.meta.env.VITE_SUPABASE_ANON_KEY);

  if (hasSupabaseEnv) {
    return new SupabaseAdapter();
  }
  return new ExcelFileAdapter();
}
