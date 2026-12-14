import { SEED_DATABASE } from '../data/seedData';
import { AppDatabase } from '../types';

export interface DataRepository {
  readonly mode: 'local_demo' | 'supabase';
  readonly modeLabel: string;
  loadDatabase(): AppDatabase;
  saveDatabase(db: AppDatabase): void;
  loadSessionUserId(): string | null;
  saveSessionUserId(userId: string | null): void;
  loadSelectedAcademicYearId(): string | null;
  saveSelectedAcademicYearId(yearId: string | null): void;
  resetToSeed(): AppDatabase;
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
}

export class SupabaseAdapter implements DataRepository {
  readonly mode = 'supabase' as const;
  readonly modeLabel = 'โหมดทดลอง (ยังไม่ได้เชื่อมต่อ Supabase)';
  private fallback = new LocalStorageAdapter();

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
}

export function createDataRepository(): DataRepository {
  const hasSupabaseEnv =
    Boolean(import.meta.env.VITE_SUPABASE_URL) &&
    Boolean(import.meta.env.VITE_SUPABASE_ANON_KEY);

  if (hasSupabaseEnv) {
    return new SupabaseAdapter();
  }
  return new LocalStorageAdapter();
}
