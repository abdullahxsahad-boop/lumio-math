import { useEffect, useMemo, useRef, useState } from 'react';
import {
  canManageLessonExercises,
  canStudentAccessLesson,
  validateExercisePayload,
  validateLessonWriteAccess,
} from '../services/accessControl';
import { createDataRepository } from '../services/dataRepository';
import {
  computeGradeOrderIndex,
  findDuplicateClassroom,
  findDuplicateJoinCode,
  getTeacherAssignmentForYear,
} from '../services/gradeClassroomService';
import {
  AppDatabase,
  Classroom,
  Exercise,
  ExplanationPolicy,
  GradeCategory,
  GradeLevel,
  LatePolicy,
  Lesson,
  LessonKind,
  LessonStatus,
  PinResetRequestItem,
  QuizAttempt,
  StudentAnswerRecord,
  StudentRecord,
  StudentStatus,
  UserProfile,
} from '../types';
import { evaluateAnswer } from '../utils/mathChecker';
import { getMissingStandardGrades } from '../services/csvImportService';
import { hashPin } from '../utils/pinHash';

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface LessonScheduleInput {
  kind?: LessonKind;
  opensAt?: string;
  durationDays?: number;
  durationHours?: number;
  durationMinutes?: number;
  dueAt?: string;
  latePolicy?: LatePolicy;
  timeLimitMinutes?: number;
}

export interface ClassroomActionResult extends ActionResult<Classroom> {
  duplicateClassroom?: Classroom;
  duplicateJoinCodeClassroom?: Classroom;
}

export function getAuthoritativeAdminProfile(
  users: UserProfile[],
  schoolId: string
): UserProfile | null {
  const schoolAdmins = users.filter((u) => u.role === 'admin' && u.schoolId === schoolId);
  if (schoolAdmins.length === 0) return null;
  return schoolAdmins.find((u) => u.id === 'prof-adm-1') ?? schoolAdmins[0];
}

export function sanitizeSingleAdminUsers(users: UserProfile[], schoolId: string): UserProfile[] {
  const primaryAdmin = getAuthoritativeAdminProfile(users, schoolId);
  return users.filter((u) => {
    if (u.role !== 'admin') return true;
    return primaryAdmin !== null && u.id === primaryAdmin.id && u.schoolId === schoolId;
  });
}

const EMPTY_SUPABASE_BOOTSTRAP_DB: AppDatabase = {
  school: { id: '', name: '', code: '' },
  academicYears: [],
  grades: [],
  classrooms: [],
  users: [],
  students: [],
  studentEnrollments: [],
  teachers: [],
  lessons: [],
  quizAttempts: [],
  scores: [],
};

export function useAppStore() {
  const repository = useMemo(() => createDataRepository(), []);
  const [isRepositoryReady, setIsRepositoryReady] = useState(repository.mode === 'local_demo');
  const [repositoryError, setRepositoryError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const authEpochRef = useRef(0);
  const [db, setDb] = useState<AppDatabase>(() => {
    if (repository.mode === 'supabase') return EMPTY_SUPABASE_BOOTSTRAP_DB;
    const loaded = repository.loadDatabase();
    return {
      ...loaded,
      users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id),
    };
  });
  const dbRef = useRef<AppDatabase>(db);
  dbRef.current = db;
  const [currentProfileId, setCurrentProfileId] = useState<string | null>(() =>
    repository.mode !== 'supabase' ? repository.loadSessionUserId() : null
  );
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string>(() => {
    if (repository.mode === 'supabase') return '';
    const initialDb = repository.loadDatabase();
    const saved = repository.loadSelectedAcademicYearId();
    if (saved && initialDb.academicYears.some((y) => y.id === saved)) {
      return saved;
    }
    return initialDb.academicYears.find((y) => y.isActive)?.id ?? initialDb.academicYears[0]?.id ?? '';
  });

  useEffect(() => {
    if (repository.mode === 'local_demo') return;
    let active = true;
    void (async () => {
      try {
        const [loaded, profileId] = await Promise.all([
          repository.loadDatabaseAsync(),
          repository.getSessionProfileId(),
        ]);
        if (!active) return;
        setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
        setCurrentProfileId(profileId);
        setSelectedAcademicYearId(loaded.school.currentAcademicYearId ?? loaded.academicYears.find((year) => year.isActive)?.id ?? loaded.academicYears[0]?.id ?? '');
        setIsRepositoryReady(true);
      } catch (error) {
        console.error('Unable to initialize Supabase repository', error);
        if (active) {
          setRepositoryError(error instanceof Error ? error.message : 'เชื่อมต่อ Supabase ไม่สำเร็จ');
          setIsRepositoryReady(true);
        }
      }
    })();
    return () => { active = false; };
  }, [repository]);

  useEffect(() => {
    if (repository.mode === 'local_demo' || repository.mode === 'local_excel') repository.saveDatabase(db);
    else if (isRepositoryReady && currentProfileId) {
      const role = db.users.find((user) => user.id === currentProfileId)?.role;
      if (role === 'admin' || role === 'teacher') {
        void repository
          .saveDatabaseAsync(db, role)
          .then(() => setSaveError(null))
          .catch((error) => {
            console.error('Supabase save failed', error);
            setSaveError(error instanceof Error ? error.message : 'บันทึกข้อมูลไม่สำเร็จ กรุณาลองใหม่');
          });
      }
    }
  }, [db, repository, isRepositoryReady, currentProfileId]);

  useEffect(() => {
    if (repository.mode !== 'supabase') repository.saveSessionUserId(currentProfileId);
  }, [currentProfileId, repository]);

  useEffect(() => {
    if (repository.mode !== 'supabase') repository.saveSelectedAcademicYearId(selectedAcademicYearId || null);
  }, [selectedAcademicYearId, repository]);

  const schoolCurrentAcademicYearId: string =
    db.school.currentAcademicYearId ??
    db.academicYears.find((y) => y.isActive)?.id ??
    db.academicYears[0]?.id ??
    '';

  const selectAcademicYear = (yearId: string) => {
    if (db.academicYears.some((y) => y.id === yearId)) {
      setSelectedAcademicYearId(yearId);
    }
  };

  const authoritativeAdmin = useMemo(
    () => getAuthoritativeAdminProfile(db.users, db.school.id),
    [db.users, db.school.id]
  );

  const currentUser: UserProfile | null =
    db.users.find((u) => u.id === currentProfileId && u.schoolId === db.school.id) ?? null;

  const isAuthorizedAdmin: boolean = Boolean(
    currentUser &&
      authoritativeAdmin &&
      currentUser.id === authoritativeAdmin.id &&
      currentUser.role === 'admin' &&
      currentUser.schoolId === db.school.id
  );

  const currentStudent: StudentRecord | null =
    currentUser?.role === 'student'
      ? db.students.find((s) => s.profileId === currentUser.id) ?? null
      : null;

  const currentTeacher =
    currentUser?.role === 'teacher'
      ? db.teachers.find((t) => t.profileId === currentUser.id) ?? null
      : null;

  const loginAsProfile = (profileId: string) => {
    if (repository.mode === 'supabase') return;
    const target = db.users.find((u) => u.id === profileId && u.schoolId === db.school.id);
    if (!target) return;
    if (target.role === 'admin' && target.id !== authoritativeAdmin?.id) {
      return;
    }
    setCurrentProfileId(target.id);
  };

  const registerAndLoginStudent = (params: {
    classroomId: string;
    firstName: string;
    lastName: string;
    nickname?: string;
    studentCode: string;
    pin: string;
  }): StudentRecord => {
    const classroom = db.classrooms.find((c) => c.id === params.classroomId);
    if (!classroom) {
      throw new Error('ไม่พบห้องเรียนที่เลือก');
    }
    if (classroom.academicYearId !== schoolCurrentAcademicYearId) {
      throw new Error('ห้องเรียนนี้ไม่ได้อยู่ในปีการศึกษาปัจจุบันของโรงเรียน');
    }

    const normalizedCode = params.studentCode.trim().toLowerCase();
    const existing = db.students.find(
      (s) =>
        s.schoolId === db.school.id &&
        s.status === 'active' &&
        s.studentCode.trim().toLowerCase() === normalizedCode
    );

    if (existing) {
      throw new Error(
        'รหัสนักเรียนนี้ลงทะเบียนในระบบแล้ว กรุณาเลือกแท็บ "มีชื่อในห้องแล้ว" และกรอก PIN เพื่อเข้าสู่ระบบ'
      );
    }

    if (params.pin.trim().length < 4) {
      throw new Error('กรุณาตั้งรหัส PIN อย่างน้อย 4 หลัก');
    }

    const profileId = crypto.randomUUID();
    const fullName = `${params.firstName.trim()} ${params.lastName.trim()}`.trim();

    const newProfile: UserProfile = {
      id: profileId,
      schoolId: db.school.id,
      role: 'student',
      fullName,
    };

    const newStudent: StudentRecord = {
      id: crypto.randomUUID(),
      profileId,
      schoolId: db.school.id,
      academicYearId: classroom.academicYearId,
      gradeId: classroom.gradeId,
      classroomId: classroom.id,
      studentCode: params.studentCode.trim(),
      firstName: params.firstName.trim(),
      lastName: params.lastName.trim(),
      nickname: params.nickname?.trim() || undefined,
      status: 'active',
      pinHash: hashPin(params.pin.trim()),
      totalScore: 0,
    };

    const newEnrollment = {
      id: crypto.randomUUID(),
      studentId: newStudent.id,
      schoolId: db.school.id,
      academicYearId: classroom.academicYearId,
      gradeId: classroom.gradeId,
      classroomId: classroom.id,
      status: 'active' as const,
      enrolledAt: new Date().toISOString(),
    };

    setDb((prev) => ({
      ...prev,
      users: [...prev.users, newProfile],
      students: [...prev.students, newStudent],
      studentEnrollments: [...prev.studentEnrollments, newEnrollment],
    }));
    setCurrentProfileId(profileId);
    return newStudent;
  };

  const authenticateStudent = async (classroomId: string, studentCode: string, pin: string) => {
    const epoch = authEpochRef.current;
    const profileId = await repository.authenticateStudent(db.school.code, classroomId, studentCode, pin);
    const loaded = await repository.loadDatabaseAsync();
    if (authEpochRef.current !== epoch) return;
    setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
    setCurrentProfileId(profileId);
  };

  const authenticateStaff = async (email: string, password: string, role: 'teacher' | 'admin') => {
    const epoch = authEpochRef.current;
    const profileId = await repository.authenticateStaff(email, password, role);
    const loaded = await repository.loadDatabaseAsync();
    if (authEpochRef.current !== epoch) return;
    setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
    setCurrentProfileId(profileId);
  };

  const registerStudentRemote = async (input: { classroomId: string; joinCode: string; firstName: string; lastName: string; nickname?: string; studentCode: string; pin: string }) => {
    const epoch = authEpochRef.current;
    const profileId = await repository.registerStudentRemote(input);
    const loaded = await repository.loadDatabaseAsync();
    if (authEpochRef.current !== epoch) return;
    setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
    setCurrentProfileId(profileId);
  };

  const logout = () => {
    authEpochRef.current += 1;
    setSaveError(null);
    if (repository.mode === 'supabase') void repository.signOutAsync().catch((error) => console.error('Supabase sign out failed', error));
    setCurrentProfileId(null);
  };

  // --- Student Lesson Access & Quiz Lifecycle ---

  const getVisibleLessonsForStudent = (student: StudentRecord): Lesson[] => {
    return db.lessons
      .filter((l) => canStudentAccessLesson(student, l).allowed)
      .sort((a, b) => a.chapterNumber - b.chapterNumber);
  };

  const startOrResumeQuizAttempt = (
    studentId: string,
    lessonId: string
  ): ActionResult<QuizAttempt> | Promise<ActionResult<QuizAttempt>> => {
    if (repository.mode === 'supabase') {
      return repository.startQuizAttempt(lessonId).then((attempt) => {
        setDb((prev) => ({ ...prev, quizAttempts: [...prev.quizAttempts.filter((item) => item.id !== attempt.id), attempt] }));
        return { ok: true, data: attempt };
      });
    }
    const student = db.students.find((s) => s.id === studentId);
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!student || !lesson) {
      return { ok: false, error: 'ไม่พบข้อมูลนักเรียนหรือบทเรียน' };
    }

    const access = canStudentAccessLesson(student, lesson);
    if (!access.allowed) {
      return { ok: false, error: access.reason ?? 'ไม่มีสิทธิ์เข้าถึงบทเรียนนี้' };
    }

    const existingActive = db.quizAttempts.find(
      (a) => a.studentId === studentId && a.lessonId === lessonId && a.status === 'in_progress'
    );
    if (existingActive) return { ok: true, data: existingActive };

    const nowMs = Date.now() + repository.getServerClockOffsetMs();
    if (lesson.opensAt && Number.isFinite(Date.parse(lesson.opensAt)) && nowMs < Date.parse(lesson.opensAt)) {
      return { ok: false, error: 'แบบทดสอบนี้ยังไม่ถึงเวลาเปิดให้ทำ' };
    }
    if (
      lesson.dueAt &&
      lesson.latePolicy === 'block_after_due' &&
      Number.isFinite(Date.parse(lesson.dueAt)) &&
      nowMs > Date.parse(lesson.dueAt)
    ) {
      return { ok: false, error: 'เลยกำหนดส่งแล้ว และแบบทดสอบนี้ปิดรับคำตอบ' };
    }

    const maxScore = lesson.exercises.reduce((s, e) => s + e.points, 0);
    const expiresAt =
      lesson.timeLimitMinutes && lesson.timeLimitMinutes > 0
        ? new Date(nowMs + lesson.timeLimitMinutes * 60_000).toISOString()
        : undefined;

    const newAttempt: QuizAttempt = {
      id: crypto.randomUUID(),
      studentId,
      lessonId,
      academicYearId: lesson.academicYearId,
      status: 'in_progress',
      startedAt: new Date(nowMs).toISOString(),
      expiresAt,
      isLate: false,
      lateBySeconds: 0,
      submittedReason: 'manual',
      currentQuestionIndex: 0,
      draftAnswers: {},
      score: 0,
      maxScore,
      percentage: 0,
      correctCount: 0,
      wrongCount: 0,
      unansweredCount: lesson.exercises.length,
    };

    setDb((prev) => ({
      ...prev,
      quizAttempts: [...prev.quizAttempts, newAttempt],
    }));

    return { ok: true, data: newAttempt };
  };

  const updateQuizDraft = (
    attemptId: string,
    updates: { questionIndex?: number; answer?: { questionId: string; value: string } }
  ) => {
    const currentDb = dbRef.current;
    const current = currentDb.quizAttempts.find((attempt) => attempt.id === attemptId);
    const next = current && current.status === 'in_progress' ? {
      ...current,
      currentQuestionIndex: updates.questionIndex ?? current.currentQuestionIndex,
      draftAnswers: updates.answer ? { ...current.draftAnswers, [updates.answer.questionId]: updates.answer.value } : current.draftAnswers,
    } : null;
    if (next) {
      dbRef.current = {
        ...currentDb,
        quizAttempts: currentDb.quizAttempts.map((att) => (att.id === attemptId ? next : att)),
      };
    }
    setDb((prev) => ({
      ...prev,
      quizAttempts: prev.quizAttempts.map((att) => {
        if (att.id !== attemptId || att.status !== 'in_progress') return att;
        return {
          ...att,
          currentQuestionIndex: updates.questionIndex ?? att.currentQuestionIndex,
          draftAnswers: updates.answer
            ? { ...att.draftAnswers, [updates.answer.questionId]: updates.answer.value }
            : att.draftAnswers,
        };
      }),
    }));
    if (repository.mode === 'supabase' && next) {
      void repository
        .saveQuizDraft(next)
        .then(() => setSaveError(null))
        .catch((error) => {
          console.error('Unable to save quiz draft', error);
          setSaveError(error instanceof Error ? error.message : 'บันทึกคำตอบชั่วคราวไม่สำเร็จ');
        });
    }
  };

  const submitQuizAttempt = (attemptId: string): QuizAttempt | null | Promise<QuizAttempt | null> => {
    if (repository.mode === 'supabase') {
      const target = dbRef.current.quizAttempts.find((attempt) => attempt.id === attemptId);
      if (!target) return Promise.resolve(null);
      return repository.submitQuizAttempt(attemptId, target.draftAnswers).then(async (attempt) => {
        const loaded = await repository.loadDatabaseAsync();
        setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
        return attempt;
      });
    }
    const targetAttempt = dbRef.current.quizAttempts.find((a) => a.id === attemptId);
    if (!targetAttempt) return null;
    if (targetAttempt.status === 'submitted') return targetAttempt;

    const lesson = db.lessons.find((l) => l.id === targetAttempt.lessonId);
    if (!lesson) return null;
    const student = db.students.find((s) => s.id === targetAttempt.studentId);
    if (!student) return null;
    if (canStudentAccessLesson(student, lesson).allowed === false) return null;

    let score = 0;
    let maxScore = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let pendingReviewCount = 0;

    const gradedAnswers: StudentAnswerRecord[] = lesson.exercises.map((ex) => {
      maxScore += ex.points;
      const raw = targetAttempt.draftAnswers[ex.id] ?? '';
      if (!raw.trim()) {
        unansweredCount += 1;
        return {
          questionId: ex.id,
          rawAnswer: '',
          normalizedAnswer: '',
          isCorrect: false,
          earnedPoints: 0,
          gradingStatus: 'auto_graded',
        };
      }
      const res = evaluateAnswer(ex, raw);
      if (res.gradingStatus === 'pending_review') {
        pendingReviewCount += 1;
      } else if (res.isCorrect) {
        score += res.earnedPoints;
        correctCount += 1;
      } else {
        wrongCount += 1;
      }
      return {
        questionId: ex.id,
        rawAnswer: raw,
        normalizedAnswer: res.normalizedInput,
        isCorrect: res.isCorrect,
        earnedPoints: res.earnedPoints,
        gradingStatus: res.gradingStatus,
      };
    });

    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const submittedMs = Date.now() + repository.getServerClockOffsetMs();
    const submittedAt = new Date(submittedMs).toISOString();
    const dueMs = lesson.dueAt ? Date.parse(lesson.dueAt) : NaN;
    const isLate = Number.isFinite(dueMs) && submittedMs > dueMs;
    const lateBySeconds = isLate ? Math.max(0, Math.floor((submittedMs - dueMs) / 1000)) : 0;
    const expMs = targetAttempt.expiresAt ? Date.parse(targetAttempt.expiresAt) : NaN;
    const submittedReason = Number.isFinite(expMs) && submittedMs >= expMs ? 'time_expired' : 'manual';

    const completedAttempt: QuizAttempt = {
      ...targetAttempt,
      status: 'submitted',
      submittedAt,
      isLate,
      lateBySeconds,
      submittedReason,
      gradedAnswers,
      score,
      maxScore,
      percentage,
      correctCount,
      wrongCount,
      unansweredCount,
      pendingReviewCount,
    };

    setDb((prev) => {
      const updatedAttempts = prev.quizAttempts.map((a) =>
        a.id === attemptId ? completedAttempt : a
      );

      const scoreIdx = prev.scores.findIndex(
        (s) =>
          s.studentId === targetAttempt.studentId &&
          s.lessonId === targetAttempt.lessonId &&
          s.academicYearId === lesson.academicYearId
      );
      const updatedScores = [...prev.scores];
      if (scoreIdx >= 0) {
        const cur = updatedScores[scoreIdx];
        updatedScores[scoreIdx] = {
          ...cur,
          bestScore: Math.max(cur.bestScore, score),
          maxScore,
          attemptsCount: cur.attemptsCount + 1,
          lastSubmittedAt: submittedAt,
        };
      } else {
        updatedScores.push({
          studentId: targetAttempt.studentId,
          lessonId: targetAttempt.lessonId,
          academicYearId: lesson.academicYearId,
          bestScore: score,
          maxScore,
          attemptsCount: 1,
          lastSubmittedAt: submittedAt,
        });
      }

      const newTotalScore = updatedScores
        .filter((s) => s.studentId === targetAttempt.studentId && s.academicYearId === student.academicYearId)
        .reduce((sum, s) => sum + s.bestScore, 0);

      const updatedStudents = prev.students.map((stu) =>
        stu.id === targetAttempt.studentId ? { ...stu, totalScore: newTotalScore } : stu
      );

      return {
        ...prev,
        quizAttempts: updatedAttempts,
        scores: updatedScores,
        students: updatedStudents,
      };
    });

    return completedAttempt;
  };

  // --- Teacher & Lesson Operations (Backend-like Access Validation) ---

  const addLesson = (params: {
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
  }): ActionResult<Lesson> => {
    if (!currentUser) return { ok: false, error: 'กรุณาเข้าสู่ระบบ' };
    if (!isAuthorizedAdmin && currentUser.role !== 'teacher') {
      return { ok: false, error: 'ไม่มีสิทธิ์สร้างบทเรียน' };
    }

    const validation = validateLessonWriteAccess({
      actorProfile: currentUser,
      teacher: currentTeacher,
      schoolId: db.school.id,
      gradeId: params.gradeId,
      academicYearId: params.academicYearId,
      publishToAllClassroomsInGrade: params.publishToAllClassroomsInGrade,
      targetClassroomIds: params.targetClassroomIds,
      allClassrooms: db.classrooms,
      allGrades: db.grades,
      allAcademicYears: db.academicYears,
    });

    if (!validation.allowed) {
      return { ok: false, error: validation.reason };
    }

    const gradeObj = db.grades.find((g) => g.id === params.gradeId);
    const nowIso = new Date().toISOString();

    const newLesson: Lesson = {
      id: crypto.randomUUID(),
      schoolId: db.school.id,
      academicYearId: params.academicYearId,
      gradeId: params.gradeId,
      gradeLabel: gradeObj?.name ?? 'ทั่วไป',
      subject: params.subject.trim() || 'คณิตศาสตร์',
      chapterNumber: params.chapterNumber || 1,
      title: params.title.trim(),
      description: params.description.trim() || 'บทเรียนคณิตศาสตร์',
      estimatedMinutes: params.estimatedMinutes || 10,
      blocks: [
        { type: 'heading', content: params.title.trim() },
        { type: 'text', content: params.contentText.trim() || 'เนื้อหาบทเรียน' },
      ],
      exercises: [],
      publishToAllClassroomsInGrade: params.publishToAllClassroomsInGrade,
      targetClassroomIds: params.publishToAllClassroomsInGrade ? [] : params.targetClassroomIds,
      createdByProfileId: currentUser.id,
      status: params.status,
      explanationPolicy:
        params.explanationPolicy ??
        (params.showExplanations ? 'answer_and_explanation' : 'hidden'),
      showExplanations:
        params.explanationPolicy !== undefined
          ? params.explanationPolicy !== 'hidden'
          : params.showExplanations,
      kind: params.schedule?.kind ?? 'lesson',
      opensAt: params.schedule?.opensAt,
      durationDays: params.schedule?.durationDays,
      durationHours: params.schedule?.durationHours,
      durationMinutes: params.schedule?.durationMinutes,
      dueAt: params.schedule?.dueAt,
      latePolicy: params.schedule?.latePolicy ?? 'allow_late',
      timeLimitMinutes: params.schedule?.timeLimitMinutes,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setDb((prev) => ({ ...prev, lessons: [...prev.lessons, newLesson] }));
    return { ok: true, data: newLesson };
  };

  const updateLessonStatus = (lessonId: string, status: LessonStatus): ActionResult => {
    if (!currentUser) return { ok: false, error: 'กรุณาเข้าสู่ระบบ' };
    if (!isAuthorizedAdmin && currentUser.role !== 'teacher') {
      return { ok: false, error: 'เฉพาะผู้ดูแลระบบหรือครูผู้สอนเท่านั้นที่สามารถเปลี่ยนสถานะบทเรียนได้' };
    }
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) return { ok: false, error: 'ไม่พบบทเรียน' };

    if (
      currentUser.role === 'teacher' &&
      (!currentTeacher ||
        !getTeacherAssignmentForYear(currentTeacher, lesson.academicYearId).assignedGradeIds.includes(
          lesson.gradeId
        ))
    ) {
      return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขบทเรียนนอกระดับชั้นที่ได้รับมอบหมาย' };
    }

    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.map((l) =>
        l.id === lessonId ? { ...l, status, updatedAt: new Date().toISOString() } : l
      ),
    }));
    return { ok: true };
  };

  const updateLessonExplanationPolicy = (
    lessonId: string,
    explanationPolicy: ExplanationPolicy
  ) => {
    if (!currentUser) return;
    if (!isAuthorizedAdmin && currentUser.role !== 'teacher') return;
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) return;
    if (
      currentUser.role === 'teacher' &&
      (!currentTeacher ||
        !getTeacherAssignmentForYear(currentTeacher, lesson.academicYearId).assignedGradeIds.includes(
          lesson.gradeId
        ))
    ) {
      return;
    }
    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.map((l) =>
        l.id === lessonId
          ? {
              ...l,
              explanationPolicy,
              showExplanations: explanationPolicy !== 'hidden',
              updatedAt: new Date().toISOString(),
            }
          : l
      ),
    }));
  };

  const updateLessonRetakePolicy = (lessonId: string, allowRetake: boolean) => {
    if (!currentUser) return;
    if (!isAuthorizedAdmin && currentUser.role !== 'teacher') return;
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) return;
    if (
      currentUser.role === 'teacher' &&
      (!currentTeacher ||
        !getTeacherAssignmentForYear(currentTeacher, lesson.academicYearId).assignedGradeIds.includes(
          lesson.gradeId
        ))
    ) {
      return;
    }
    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.map((l) =>
        l.id === lessonId
          ? { ...l, allowRetake, updatedAt: new Date().toISOString() }
          : l
      ),
    }));
  };

  const updateLessonSchedule = (lessonId: string, schedule: LessonScheduleInput): ActionResult => {
    if (!currentUser) return { ok: false, error: 'กรุณาเข้าสู่ระบบ' };
    if (!isAuthorizedAdmin && currentUser.role !== 'teacher') {
      return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขกำหนดเวลาบทเรียน' };
    }
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) return { ok: false, error: 'ไม่พบบทเรียนหรือแบบทดสอบ' };
    if (
      currentUser.role === 'teacher' &&
      (!currentTeacher ||
        !getTeacherAssignmentForYear(currentTeacher, lesson.academicYearId).assignedGradeIds.includes(
          lesson.gradeId
        ))
    ) {
      return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขบทเรียนนอกระดับชั้นที่ได้รับมอบหมาย' };
    }
    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.map((l) =>
        l.id === lessonId
          ? {
              ...l,
              kind: schedule.kind ?? l.kind ?? 'lesson',
              opensAt: schedule.opensAt,
              durationDays: schedule.durationDays,
              durationHours: schedule.durationHours,
              durationMinutes: schedule.durationMinutes,
              dueAt: schedule.dueAt,
              latePolicy: schedule.latePolicy ?? l.latePolicy ?? 'allow_late',
              timeLimitMinutes: schedule.timeLimitMinutes,
              updatedAt: new Date().toISOString(),
            }
          : l
      ),
    }));
    return { ok: true };
  };

  const addExerciseToLesson = (
    lessonId: string,
    exercise: Omit<Exercise, 'id' | 'lessonId'>
  ): ActionResult<Exercise> => {
    if (!currentUser) return { ok: false, error: 'กรุณาเข้าสู่ระบบ' };
    if (!isAuthorizedAdmin && currentUser.role !== 'teacher') {
      return { ok: false, error: 'ไม่มีสิทธิ์เพิ่มคำถาม' };
    }
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) return { ok: false, error: 'ไม่พบบทเรียน' };

    const perm = canManageLessonExercises({
      actorProfile: currentUser,
      teacher: currentTeacher,
      lesson,
      academicYears: db.academicYears,
    });
    if (!perm.allowed) return { ok: false, error: perm.reason };

    const valid = validateExercisePayload(exercise);
    if (!valid.allowed) return { ok: false, error: valid.reason };

    const newExercise: Exercise = { ...exercise, id: crypto.randomUUID(), lessonId };
    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.map((les) =>
        les.id === lessonId
          ? {
              ...les,
              exercises: [...les.exercises, newExercise],
              updatedAt: new Date().toISOString(),
            }
          : les
      ),
    }));
    return { ok: true, data: newExercise };
  };

  const updateExerciseInLesson = (
    lessonId: string,
    exerciseId: string,
    updates: Omit<Exercise, 'id' | 'lessonId'>
  ): ActionResult<Exercise> => {
    if (!currentUser) return { ok: false, error: 'กรุณาเข้าสู่ระบบ' };
    if (!isAuthorizedAdmin && currentUser.role !== 'teacher') {
      return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขคำถาม' };
    }
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) return { ok: false, error: 'ไม่พบบทเรียน' };

    const perm = canManageLessonExercises({
      actorProfile: currentUser,
      teacher: currentTeacher,
      lesson,
      academicYears: db.academicYears,
    });
    if (!perm.allowed) return { ok: false, error: perm.reason };

    if (!lesson.exercises.some((ex) => ex.id === exerciseId)) {
      return { ok: false, error: 'ไม่พบคำถามที่ต้องการแก้ไข' };
    }

    const valid = validateExercisePayload(updates);
    if (!valid.allowed) return { ok: false, error: valid.reason };

    const updatedExercise: Exercise = { ...updates, id: exerciseId, lessonId };
    // Preserve existing quizAttempts, student answers, and historical scores untouched
    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.map((les) =>
        les.id === lessonId
          ? {
              ...les,
              exercises: les.exercises.map((ex) =>
                ex.id === exerciseId ? updatedExercise : ex
              ),
              updatedAt: new Date().toISOString(),
            }
          : les
      ),
    }));
    return { ok: true, data: updatedExercise };
  };

  const deleteExerciseFromLesson = (lessonId: string, exerciseId: string): ActionResult => {
    if (!currentUser) return { ok: false, error: 'กรุณาเข้าสู่ระบบ' };
    if (!isAuthorizedAdmin && currentUser.role !== 'teacher') {
      return { ok: false, error: 'ไม่มีสิทธิ์ลบคำถาม' };
    }
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) return { ok: false, error: 'ไม่พบบทเรียน' };

    const perm = canManageLessonExercises({
      actorProfile: currentUser,
      teacher: currentTeacher,
      lesson,
      academicYears: db.academicYears,
    });
    if (!perm.allowed) return { ok: false, error: perm.reason };

    if (!lesson.exercises.some((ex) => ex.id === exerciseId)) {
      return { ok: false, error: 'ไม่พบคำถามที่ต้องการลบ' };
    }

    // Preserve existing quizAttempts, student answers, and historical scores untouched
    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.map((les) =>
        les.id === lessonId
          ? {
              ...les,
              exercises: les.exercises.filter((ex) => ex.id !== exerciseId),
              updatedAt: new Date().toISOString(),
            }
          : les
      ),
    }));
    return { ok: true };
  };

  // --- Admin Operations ---

  const updateSchoolName = (name: string) => {
    if (!isAuthorizedAdmin) return;
    if (!name.trim()) return;
    setDb((prev) => ({
      ...prev,
      school: { ...prev.school, name: name.trim() || prev.school.name },
    }));
  };

  const addAcademicYear = (yearLabel: string): ActionResult => {
    if (!isAuthorizedAdmin) {
      return { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้น' };
    }
    const normalized = yearLabel.trim();
    if (!normalized) return { ok: false, error: 'กรุณากรอกปีการศึกษา' };
    if (db.academicYears.some((y) => y.yearLabel === normalized)) {
      return { ok: false, error: `ปีการศึกษา ${normalized} มีอยู่ในระบบแล้ว` };
    }
    const newYear = {
      id: crypto.randomUUID(),
      schoolId: db.school.id,
      yearLabel: normalized,
      isActive: false,
      status: 'active' as const,
    };
    setDb((prev) => ({ ...prev, academicYears: [...prev.academicYears, newYear] }));
    return { ok: true };
  };

  const setActiveAcademicYear = (yearId: string) => {
    if (!isAuthorizedAdmin) return;
    const target = db.academicYears.find((y) => y.id === yearId);
    if (!target || target.status === 'archived') return;
    setDb((prev) => ({
      ...prev,
      school: { ...prev.school, currentAcademicYearId: yearId },
      academicYears: prev.academicYears.map((y) => ({ ...y, isActive: y.id === yearId })),
    }));
    setSelectedAcademicYearId(yearId);
  };

  const toggleArchiveAcademicYear = (yearId: string): ActionResult => {
    if (!isAuthorizedAdmin) return { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้น' };
    const target = db.academicYears.find((y) => y.id === yearId);
    if (!target) return { ok: false, error: 'ไม่พบปีการศึกษา' };
    if (target.isActive && target.status === 'active') {
      return { ok: false, error: 'ไม่สามารถ Archive ปีการศึกษาที่กำลังใช้งานอยู่ได้ กรุณาเปลี่ยนปีหลักก่อน' };
    }
    const nextStatus = target.status === 'archived' ? 'active' : 'archived';
    setDb((prev) => ({
      ...prev,
      academicYears: prev.academicYears.map((y) =>
        y.id === yearId ? { ...y, status: nextStatus } : y
      ),
    }));
    return { ok: true };
  };

  const getAcademicYearImpact = (yearId: string) => ({
    grades: db.grades.filter((g) => g.academicYearId === yearId).length,
    classrooms: db.classrooms.filter((c) => c.academicYearId === yearId).length,
    enrollments: db.studentEnrollments.filter((e) => e.academicYearId === yearId).length,
    lessons: db.lessons.filter((l) => l.academicYearId === yearId).length,
    scores: db.scores.filter((s) => s.academicYearId === yearId).length,
  });

  const deleteAcademicYearSafely = (yearId: string): ActionResult => {
    if (!isAuthorizedAdmin) return { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้น' };
    const target = db.academicYears.find((y) => y.id === yearId);
    if (!target) return { ok: false, error: 'ไม่พบปีการศึกษา' };
    if (target.isActive) {
      return { ok: false, error: 'ไม่สามารถลบปีการศึกษาที่กำลังใช้งานอยู่ได้' };
    }
    setDb((prev) => {
      const remainingYears = prev.academicYears.filter((y) => y.id !== yearId);
      return {
        ...prev,
        academicYears: remainingYears,
        grades: prev.grades.filter((g) => g.academicYearId !== yearId),
        classrooms: prev.classrooms.filter((c) => c.academicYearId !== yearId),
        studentEnrollments: prev.studentEnrollments.filter((e) => e.academicYearId !== yearId),
        lessons: prev.lessons.filter((l) => l.academicYearId !== yearId),
        quizAttempts: prev.quizAttempts.filter((a) => a.academicYearId !== yearId),
        scores: prev.scores.filter((s) => s.academicYearId !== yearId),
      };
    });
    if (selectedAcademicYearId === yearId) {
      const fallback = db.academicYears.find((y) => y.id !== yearId);
      setSelectedAcademicYearId(fallback?.id ?? '');
    }
    return { ok: true };
  };

  const addGrade = (
    name: string,
    category: GradeCategory,
    academicYearId: string
  ): ActionResult<GradeLevel> => {
    if (!isAuthorizedAdmin) {
      return { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถเพิ่มระดับชั้นได้' };
    }
    const year = db.academicYears.find((y) => y.id === academicYearId);
    if (!year || year.schoolId !== db.school.id) {
      return { ok: false, error: 'ไม่พบปีการศึกษาที่เลือก' };
    }
    if (year.status === 'archived') {
      return { ok: false, error: 'ปีการศึกษานี้ถูก Archive แล้ว ไม่สามารถเพิ่มระดับชั้นได้' };
    }
    const normalized = name.trim();
    if (!normalized) {
      return { ok: false, error: 'กรุณากรอกชื่อระดับชั้น' };
    }
    if (
      db.grades.some(
        (g) =>
          g.schoolId === db.school.id &&
          g.academicYearId === academicYearId &&
          g.name === normalized
      )
    ) {
      return { ok: false, error: `ระดับชั้น "${normalized}" มีอยู่แล้วในปีการศึกษา ${year.yearLabel}` };
    }
    const newGrade: GradeLevel = {
      id: crypto.randomUUID(),
      schoolId: db.school.id,
      academicYearId,
      name: normalized,
      category,
      orderIndex: computeGradeOrderIndex(normalized, category, db.grades.length),
      isActive: true,
    };
    setDb((prev) => ({ ...prev, grades: [...prev.grades, newGrade] }));
    return { ok: true, data: newGrade };
  };

  const toggleGradeActive = (gradeId: string) => {
    if (!isAuthorizedAdmin) return;
    const grade = db.grades.find((g) => g.id === gradeId);
    if (!grade) return;
    const year = db.academicYears.find((y) => y.id === grade.academicYearId);
    if (year?.status === 'archived') return;
    setDb((prev) => ({
      ...prev,
      grades: prev.grades.map((g) => (g.id === gradeId ? { ...g, isActive: !g.isActive } : g)),
    }));
  };

  const addClassroom = (params: {
    academicYearId: string;
    gradeId: string;
    roomNumber: number;
    joinCode: string;
  }): ClassroomActionResult => {
    if (!isAuthorizedAdmin) {
      return { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถเพิ่มห้องเรียนได้' };
    }
    const grade = db.grades.find((g) => g.id === params.gradeId);
    const year = db.academicYears.find((y) => y.id === params.academicYearId);
    if (!grade || grade.schoolId !== db.school.id) {
      return { ok: false, error: 'กรุณาเลือกระดับชั้นที่ถูกต้อง' };
    }
    if (!year || year.schoolId !== db.school.id) {
      return { ok: false, error: 'กรุณาเลือกปีการศึกษาที่ถูกต้อง' };
    }
    if (year.status === 'archived') {
      return { ok: false, error: 'ปีการศึกษานี้ถูก Archive แล้ว ไม่สามารถเพิ่มห้องเรียนได้' };
    }
    if (grade.academicYearId !== params.academicYearId) {
      return { ok: false, error: 'ระดับชั้นที่เลือกไม่ได้อยู่ในปีการศึกษาเดียวกัน' };
    }
    if (!Number.isInteger(params.roomNumber) || params.roomNumber < 1) {
      return { ok: false, error: 'เลขห้องต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป' };
    }
    const normalizedCode = params.joinCode.trim().toUpperCase();
    if (!normalizedCode) {
      return { ok: false, error: 'กรุณากรอกรหัสเข้าห้องเรียน' };
    }

    const duplicateRoom = findDuplicateClassroom(db.classrooms, {
      schoolId: db.school.id,
      academicYearId: params.academicYearId,
      gradeId: params.gradeId,
      roomNumber: params.roomNumber,
    });
    if (duplicateRoom) {
      return {
        ok: false,
        error: `ห้องเรียน ${duplicateRoom.roomName} มีอยู่ในระบบแล้ว`,
        duplicateClassroom: duplicateRoom,
      };
    }

    const duplicateCode = findDuplicateJoinCode(db.classrooms, normalizedCode);
    if (duplicateCode) {
      return {
        ok: false,
        error: `รหัสเข้าห้อง "${normalizedCode}" ถูกใช้งานแล้วในห้อง ${duplicateCode.roomName}`,
        duplicateJoinCodeClassroom: duplicateCode,
      };
    }

    const roomName = `${grade.name}/${params.roomNumber}`;
    const newRoom: Classroom = {
      id: crypto.randomUUID(),
      schoolId: db.school.id,
      academicYearId: params.academicYearId,
      gradeId: params.gradeId,
      roomNumber: params.roomNumber,
      roomName,
      joinCode: normalizedCode,
      isActive: true,
    };
    setDb((prev) => ({ ...prev, classrooms: [...prev.classrooms, newRoom] }));
    return { ok: true, data: newRoom };
  };

  const updateClassroom = (params: {
    classroomId: string;
    academicYearId: string;
    gradeId: string;
    roomNumber: number;
    joinCode: string;
  }): ClassroomActionResult => {
    if (!isAuthorizedAdmin) {
      return { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถแก้ไขห้องเรียนได้' };
    }
    const existing = db.classrooms.find((c) => c.id === params.classroomId);
    if (!existing) {
      return { ok: false, error: 'ไม่พบห้องเรียนที่ต้องการแก้ไข' };
    }
    const grade = db.grades.find((g) => g.id === params.gradeId);
    const year = db.academicYears.find((y) => y.id === params.academicYearId);
    if (!grade || !year) {
      return { ok: false, error: 'ระดับชั้นหรือปีการศึกษาไม่ถูกต้อง' };
    }
    if (!Number.isInteger(params.roomNumber) || params.roomNumber < 1) {
      return { ok: false, error: 'เลขห้องต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป' };
    }
    const normalizedCode = params.joinCode.trim().toUpperCase();
    if (!normalizedCode) {
      return { ok: false, error: 'กรุณากรอกรหัสเข้าห้องเรียน' };
    }

    const duplicateRoom = findDuplicateClassroom(db.classrooms, {
      schoolId: existing.schoolId,
      academicYearId: params.academicYearId,
      gradeId: params.gradeId,
      roomNumber: params.roomNumber,
      excludeClassroomId: existing.id,
    });
    if (duplicateRoom) {
      return {
        ok: false,
        error: `ห้องเรียน ${duplicateRoom.roomName} มีอยู่ในระบบแล้ว`,
        duplicateClassroom: duplicateRoom,
      };
    }

    const duplicateCode = findDuplicateJoinCode(db.classrooms, normalizedCode, existing.id);
    if (duplicateCode) {
      return {
        ok: false,
        error: `รหัสเข้าห้อง "${normalizedCode}" ถูกใช้งานแล้วในห้อง ${duplicateCode.roomName}`,
        duplicateJoinCodeClassroom: duplicateCode,
      };
    }

    const updatedRoom: Classroom = {
      ...existing,
      academicYearId: params.academicYearId,
      gradeId: params.gradeId,
      roomNumber: params.roomNumber,
      roomName: `${grade.name}/${params.roomNumber}`,
      joinCode: normalizedCode,
    };

    // Preserve UUID (existing.id) and keep student/teacher/lesson links intact
    setDb((prev) => ({
      ...prev,
      classrooms: prev.classrooms.map((c) => (c.id === existing.id ? updatedRoom : c)),
      students: prev.students.map((s) =>
        s.classroomId === existing.id
          ? {
              ...s,
              gradeId: updatedRoom.gradeId,
              academicYearId: updatedRoom.academicYearId,
            }
          : s
      ),
    }));

    return { ok: true, data: updatedRoom };
  };

  const toggleClassroomActive = (classroomId: string) => {
    if (!isAuthorizedAdmin) return;
    if (!db.classrooms.some((c) => c.id === classroomId)) return;
    setDb((prev) => ({
      ...prev,
      classrooms: prev.classrooms.map((c) =>
        c.id === classroomId ? { ...c, isActive: !c.isActive } : c
      ),
    }));
  };

  const addTeacher = (
    fullName: string,
    assignedGradeIds: string[],
    assignedClassroomIds: string[],
    credentials?: { email: string; password: string },
  ) => {
    if (!isAuthorizedAdmin) return;
    if (!fullName.trim()) return;
    if (repository.mode === 'supabase') {
      if (!credentials) throw new Error('กรุณากรอกอีเมลและตั้งรหัสผ่านให้บัญชีครู');
      return repository.createTeacherAccount({ fullName: fullName.trim(), ...credentials }).then(async () => {
        const loaded = await repository.loadDatabaseAsync();
        setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
      });
    }
    const validGrades = assignedGradeIds.filter((id) =>
      db.grades.some((g) => g.id === id && g.schoolId === db.school.id)
    );
    const validClassrooms = assignedClassroomIds.filter((id) =>
      db.classrooms.some(
        (c) =>
          c.id === id &&
          c.schoolId === db.school.id &&
          validGrades.includes(c.gradeId)
      )
    );
    const profileId = crypto.randomUUID();
    setDb((prev) => ({
      ...prev,
      users: [
        ...prev.users,
        { id: profileId, schoolId: db.school.id, role: 'teacher', fullName: fullName.trim() },
      ],
      teachers: [
        ...prev.teachers,
        {
          id: crypto.randomUUID(),
          profileId,
          schoolId: db.school.id,
          fullName: fullName.trim(),
          assignedGradeIds: validGrades,
          assignedClassroomIds: validClassrooms,
        },
      ],
    }));
  };

  const updateTeacherAssignments = (
    teacherId: string,
    academicYearId: string,
    assignedGradeIds: string[],
    assignedClassroomIds: string[]
  ) => {
    if (!isAuthorizedAdmin) return;
    if (!db.teachers.some((t) => t.id === teacherId)) return;
    const validGrades = assignedGradeIds.filter((id) =>
      db.grades.some(
        (g) => g.id === id && g.schoolId === db.school.id && g.academicYearId === academicYearId
      )
    );
    const validClassrooms = assignedClassroomIds.filter((id) =>
      db.classrooms.some(
        (c) =>
          c.id === id &&
          c.schoolId === db.school.id &&
          c.academicYearId === academicYearId &&
          validGrades.includes(c.gradeId)
      )
    );
    const activeYearId = db.academicYears.find((y) => y.isActive)?.id ?? academicYearId;
    setDb((prev) => ({
      ...prev,
      teachers: prev.teachers.map((t) => {
        if (t.id !== teacherId) return t;
        const nextByYear = {
          ...(t.assignmentsByYear ?? {}),
          [academicYearId]: {
            academicYearId,
            assignedGradeIds: validGrades,
            assignedClassroomIds: validClassrooms,
          },
        };
        return {
          ...t,
          assignmentsByYear: nextByYear,
          assignedGradeIds: academicYearId === activeYearId ? validGrades : t.assignedGradeIds,
          assignedClassroomIds:
            academicYearId === activeYearId ? validClassrooms : t.assignedClassroomIds,
        };
      }),
    }));
  };

  const deleteTeacher = async (teacherId: string): Promise<void> => {
    if (!isAuthorizedAdmin) throw new Error('เฉพาะผู้ดูแลระบบเท่านั้นที่ลบบัญชีครูได้');
    if (!db.teachers.some((t) => t.id === teacherId)) throw new Error('ไม่พบบัญชีครูนี้แล้ว');
    if (repository.mode === 'supabase') {
      await repository.deleteTeacherAccount(teacherId);
      const loaded = await repository.loadDatabaseAsync();
      setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
      return;
    }
    setDb((prev) => {
      const teacher = prev.teachers.find((t) => t.id === teacherId);
      if (!teacher) return prev;
      return {
        ...prev,
        teachers: prev.teachers.filter((t) => t.id !== teacherId),
        users: prev.users.filter((u) => u.id !== teacher.profileId),
      };
    });
  };

  const deleteStudent = async (studentId: string): Promise<void> => {
    if (!isAuthorizedAdmin) throw new Error('เฉพาะผู้ดูแลระบบเท่านั้นที่ลบบัญชีนักเรียนได้');
    if (!db.students.some((s) => s.id === studentId)) throw new Error('ไม่พบบัญชีนักเรียนนี้แล้ว');
    if (repository.mode === 'supabase') {
      await repository.deleteStudentAccount(studentId);
      const loaded = await repository.loadDatabaseAsync();
      setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
      return;
    }
    setDb((prev) => {
      const student = prev.students.find((s) => s.id === studentId);
      if (!student) return prev;
      return {
        ...prev,
        students: prev.students.filter((s) => s.id !== studentId),
        studentEnrollments: prev.studentEnrollments.filter((e) => e.studentId !== studentId),
        quizAttempts: prev.quizAttempts.filter((a) => a.studentId !== studentId),
        scores: prev.scores.filter((sc) => sc.studentId !== studentId),
        users: prev.users.filter((u) => u.id !== student.profileId),
      };
    });
  };

  const resetTeacherPassword = async (teacherId: string, newPassword: string): Promise<void> => {
    if (!isAuthorizedAdmin) throw new Error('เฉพาะผู้ดูแลระบบเท่านั้นที่ตั้งรหัสผ่านครูใหม่ได้');
    if (!db.teachers.some((t) => t.id === teacherId)) throw new Error('ไม่พบบัญชีครูนี้แล้ว');
    if (newPassword.length < 12) throw new Error('รหัสผ่านใหม่ต้องอย่างน้อย 12 ตัวอักษร');
    if (repository.mode === 'supabase') {
      await repository.resetTeacherPassword(teacherId, newPassword);
    }
    // Local/demo modes have no teacher passwords; nothing else to persist.
  };

  const resetStudentPin = async (
    studentId: string,
    newPin?: string
  ): Promise<{ temporaryPin?: string; expiresAt?: string }> => {
    if (!isAuthorizedAdmin) throw new Error('เฉพาะผู้ดูแลระบบเท่านั้นที่ตั้ง PIN นักเรียนใหม่ได้');
    if (newPin && !/^\d{4,6}$/.test(newPin)) throw new Error('PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก');
    if (!db.students.some((s) => s.id === studentId)) throw new Error('ไม่พบบัญชีนักเรียนนี้แล้ว');
    if (repository.mode === 'supabase') {
      const result = await repository.resetStudentPin(studentId, newPin);
      const loaded = await repository.loadDatabaseAsync();
      setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
      return result;
    }
    const tempPin = newPin ?? String(Math.floor(100000 + Math.random() * 900000));
    const pinHash = hashPin(tempPin);
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    setDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === studentId ? { ...s, pinHash, mustChangePin: true, tempPinExpiresAt: expiresAt } : s
      ),
    }));
    return { temporaryPin: tempPin, expiresAt };
  };

  const requestStudentPinReset = async (classroomId: string, studentCode: string): Promise<string> => {
    return repository.requestPinReset(db.school.code, classroomId, studentCode);
  };

  const changeOwnStudentPin = async (currentPin: string, newPin: string): Promise<void> => {
    if (!currentStudent) throw new Error('ไม่พบบัญชีนักเรียน');
    if (!/^\d{4,6}$/.test(newPin)) throw new Error('PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก');
    if (currentPin.trim() === newPin.trim()) throw new Error('กรุณาตั้ง PIN ใหม่ที่แตกต่างจาก PIN ชั่วคราวเดิม');
    if (repository.mode === 'supabase') {
      await repository.changeOwnPin(currentPin, newPin);
      const loaded = await repository.loadDatabaseAsync();
      setDb({ ...loaded, users: sanitizeSingleAdminUsers(loaded.users, loaded.school.id) });
      return;
    }
    if (hashPin(currentPin) !== currentStudent.pinHash) {
      throw new Error('PIN ปัจจุบันหรือ PIN ชั่วคราวไม่ถูกต้อง');
    }
    const nowIso = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === currentStudent.id
          ? { ...s, pinHash: hashPin(newPin), mustChangePin: false, tempPinExpiresAt: undefined, pinChangedAt: nowIso }
          : s
      ),
    }));
  };

  const listPinResetRequests = async (): Promise<PinResetRequestItem[]> => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'teacher')) return [];
    return repository.listPinResetRequests();
  };

  const approvePinResetRequest = async (
    requestId: string
  ): Promise<{ temporaryPin: string; expiresAt: string; studentCode: string }> => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'teacher')) {
      throw new Error('เฉพาะครูประจำห้องหรือผู้ดูแลระบบเท่านั้น');
    }
    return repository.approvePinResetRequest(requestId);
  };

  const rejectPinResetRequest = async (requestId: string, note?: string): Promise<void> => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'teacher')) {
      throw new Error('เฉพาะครูประจำห้องหรือผู้ดูแลระบบเท่านั้น');
    }
    await repository.rejectPinResetRequest(requestId, note);
  };

  const acceptPdpaNotice = async (version = '1.0'): Promise<void> => {
    if (!currentUser) return;
    const consentedAt =
      repository.mode === 'supabase'
        ? await repository.acceptPdpaNotice(version)
        : new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id
          ? { ...u, pdpaConsentedAt: consentedAt, pdpaPolicyVersion: version }
          : u
      ),
    }));
  };

  const transferOrUpdateStudent = (
    studentId: string,
    updates: { classroomId?: string; status?: StudentStatus; academicYearId?: string }
  ) => {
    if (!isAuthorizedAdmin) return;
    setDb((prev) => {
      const targetRoom = updates.classroomId
        ? prev.classrooms.find((c) => c.id === updates.classroomId)
        : undefined;
      const targetYearId = targetRoom?.academicYearId ?? updates.academicYearId;

      const updatedEnrollments = [...prev.studentEnrollments];
      if (targetRoom) {
        const enrIdx = updatedEnrollments.findIndex(
          (e) => e.studentId === studentId && e.academicYearId === targetRoom.academicYearId
        );
        if (enrIdx >= 0) {
          updatedEnrollments[enrIdx] = {
            ...updatedEnrollments[enrIdx],
            gradeId: targetRoom.gradeId,
            classroomId: targetRoom.id,
            status: updates.status ?? updatedEnrollments[enrIdx].status,
          };
        } else {
          updatedEnrollments.push({
            id: crypto.randomUUID(),
            studentId,
            schoolId: prev.school.id,
            academicYearId: targetRoom.academicYearId,
            gradeId: targetRoom.gradeId,
            classroomId: targetRoom.id,
            status: updates.status ?? 'active',
            enrolledAt: new Date().toISOString(),
          });
        }
      } else if (updates.status && targetYearId) {
        const enrIdx = updatedEnrollments.findIndex(
          (e) => e.studentId === studentId && e.academicYearId === targetYearId
        );
        if (enrIdx >= 0) {
          updatedEnrollments[enrIdx] = {
            ...updatedEnrollments[enrIdx],
            status: updates.status,
          };
        }
      }

      return {
        ...prev,
        studentEnrollments: updatedEnrollments,
        students: prev.students.map((s) =>
          s.id === studentId
            ? {
                ...s,
                classroomId: targetRoom ? targetRoom.id : s.classroomId,
                gradeId: targetRoom ? targetRoom.gradeId : s.gradeId,
                academicYearId: targetRoom ? targetRoom.academicYearId : s.academicYearId,
                status: updates.status ?? s.status,
              }
            : s
        ),
      };
    });
  };

  const applyRestoredDatabase = (restoredDb: AppDatabase): ActionResult => {
    if (!isAuthorizedAdmin) {
      return { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถ Restore ข้อมูลได้' };
    }
    if (restoredDb.school.id !== db.school.id) {
      return { ok: false, error: 'School ID ไม่ตรงกับสิทธิ์ผู้ดูแลระบบ' };
    }
    const restoredAdmins = restoredDb.users.filter(
      (u) => u.role === 'admin' && u.schoolId === db.school.id
    );
    if (restoredAdmins.length > 1) {
      return { ok: false, error: 'ไม่อนุญาตให้มีบัญชีผู้ดูแลระบบมากกว่า 1 บัญชี' };
    }
    if (
      restoredAdmins.length === 1 &&
      authoritativeAdmin &&
      restoredAdmins[0].id !== authoritativeAdmin.id
    ) {
      return { ok: false, error: 'ไม่อนุญาตให้เปลี่ยนหรือแทนที่บัญชีผู้ดูแลระบบหลัก' };
    }
    const safeUsers =
      restoredAdmins.length === 0 && authoritativeAdmin
        ? [...restoredDb.users, authoritativeAdmin]
        : sanitizeSingleAdminUsers(restoredDb.users, db.school.id);

    setDb({
      ...restoredDb,
      users: safeUsers,
    });
    return { ok: true };
  };

  const gradeWrittenAnswer = async (
    attemptId: string,
    questionId: string,
    earnedPoints: number,
    feedback: string
  ): Promise<void> => {
    if (repository.mode === 'supabase') {
      await repository.gradeWrittenAnswer(attemptId, questionId, earnedPoints, feedback);
      const refreshed = await repository.loadDatabaseAsync();
      setDb(refreshed);
      return;
    }

    const nowIso = new Date().toISOString();
    setDb((prev) => {
      const target = prev.quizAttempts.find((a) => a.id === attemptId);
      if (!target) return prev;
      const lesson = prev.lessons.find((l) => l.id === target.lessonId);
      const ex = lesson?.exercises.find((e) => e.id === questionId);
      if (!lesson || !ex) return prev;

      const clampedPts = Math.max(0, Math.min(ex.points, Math.round(earnedPoints)));
      const updatedAnswers: StudentAnswerRecord[] = (target.gradedAnswers ?? []).map((ans) =>
        ans.questionId === questionId
          ? {
              ...ans,
              earnedPoints: clampedPts,
              isCorrect: clampedPts >= ex.points,
              gradingStatus: 'teacher_graded',
              teacherFeedback: feedback,
              gradedAt: nowIso,
              gradedByProfileId: currentUser?.id ?? null,
            }
          : ans
      );

      const newScore = updatedAnswers.reduce((s, a) => s + a.earnedPoints, 0);
      const pendingReviewCount = updatedAnswers.filter((a) => a.gradingStatus === 'pending_review').length;
      const correctCount = updatedAnswers.filter((a) => a.gradingStatus !== 'pending_review' && a.isCorrect).length;
      const wrongCount = updatedAnswers.filter(
        (a) => a.gradingStatus !== 'pending_review' && !a.isCorrect && a.rawAnswer.trim() !== ''
      ).length;
      const percentage = target.maxScore > 0 ? Math.round((newScore * 100) / target.maxScore) : 0;

      const updatedAttempt: QuizAttempt = {
        ...target,
        gradedAnswers: updatedAnswers,
        score: newScore,
        percentage,
        correctCount,
        wrongCount,
        pendingReviewCount,
      };
      const updatedAttempts = prev.quizAttempts.map((a) => (a.id === attemptId ? updatedAttempt : a));

      const bestForLesson = Math.max(
        0,
        ...updatedAttempts
          .filter((a) => a.studentId === target.studentId && a.lessonId === target.lessonId && a.status === 'submitted')
          .map((a) => a.score)
      );
      const updatedScores = prev.scores.map((sc) =>
        sc.studentId === target.studentId && sc.lessonId === target.lessonId
          ? { ...sc, bestScore: bestForLesson }
          : sc
      );
      const newTotalScore = updatedScores
        .filter((sc) => sc.studentId === target.studentId && sc.academicYearId === target.academicYearId)
        .reduce((sum, sc) => sum + sc.bestScore, 0);

      return {
        ...prev,
        quizAttempts: updatedAttempts,
        scores: updatedScores,
        students: prev.students.map((stu) =>
          stu.id === target.studentId ? { ...stu, totalScore: newTotalScore } : stu
        ),
      };
    });
  };

  const addMissingStandardGrades = (academicYearId: string): { added: number } => {
    let added = 0;
    setDb((prev) => {
      const missing = getMissingStandardGrades(prev.grades, academicYearId);
      if (missing.length === 0) return prev;
      added = missing.length;
      const newGrades = missing.map((preset) => ({
        id: crypto.randomUUID(),
        schoolId: prev.school.id,
        academicYearId,
        name: preset.name,
        category: preset.category,
        orderIndex: preset.orderIndex,
        isActive: true,
      }));
      return { ...prev, grades: [...prev.grades, ...newGrades] };
    });
    return { added };
  };

  const importStudentsBatchLocal = (
    rows: Array<{
      classroomId: string;
      studentCode: string;
      firstName: string;
      lastName: string;
      nickname?: string;
      pin: string;
    }>
  ): { imported: number; skipped: number } => {
    let imported = 0;
    let skipped = 0;
    setDb((prev) => {
      const existingCodes = new Set(prev.students.map((s) => s.studentCode.trim().toLowerCase()));
      const newUsers = [...prev.users];
      const newStudents = [...prev.students];
      const newEnrollments = [...prev.studentEnrollments];
      const nowIso = new Date().toISOString();

      for (const row of rows) {
        const codeKey = row.studentCode.trim().toLowerCase();
        const room = prev.classrooms.find((c) => c.id === row.classroomId);
        if (!room || existingCodes.has(codeKey)) {
          skipped += 1;
          continue;
        }
        existingCodes.add(codeKey);
        const profileId = crypto.randomUUID();
        const studentId = crypto.randomUUID();
        newUsers.push({
          id: profileId,
          schoolId: prev.school.id,
          role: 'student',
          fullName: `${row.firstName.trim()} ${row.lastName.trim()}`.trim(),
        });
        newStudents.push({
          id: studentId,
          profileId,
          schoolId: prev.school.id,
          academicYearId: room.academicYearId,
          gradeId: room.gradeId,
          classroomId: room.id,
          studentCode: row.studentCode.trim(),
          firstName: row.firstName.trim(),
          lastName: row.lastName.trim(),
          nickname: row.nickname?.trim() || undefined,
          status: 'active',
          pinHash: hashPin(row.pin),
          totalScore: 0,
          mustChangePin: true,
        });
        newEnrollments.push({
          id: crypto.randomUUID(),
          studentId,
          schoolId: prev.school.id,
          academicYearId: room.academicYearId,
          gradeId: room.gradeId,
          classroomId: room.id,
          status: 'active',
          enrolledAt: nowIso,
        });
        imported += 1;
      }

      return { ...prev, users: newUsers, students: newStudents, studentEnrollments: newEnrollments };
    });
    return { imported, skipped };
  };

  const resetDemoData = () => {
    if (repository.mode === 'supabase') return;
    if (!isAuthorizedAdmin) return;
    const fresh = repository.resetToSeed();
    setDb(fresh);
    setCurrentProfileId(null);
  };

  const clearSaveError = () => setSaveError(null);

  return {
    repositoryMode: repository.mode,
    repositoryModeLabel: repository.modeLabel,
    serverClockOffsetMs: repository.getServerClockOffsetMs(),
    isPhase1SecurityReady: repository.isPhase1SecurityReady(),
    isRepositoryReady,
    repositoryError,
    saveError,
    clearSaveError,
    db,
    currentUser,
    isAuthorizedAdmin,
    currentStudent,
    currentTeacher,
    loginAsProfile,
    authenticateStudent,
    authenticateStaff,
    registerStudentRemote,
    registerAndLoginStudent,
    logout,
    getVisibleLessonsForStudent,
    startOrResumeQuizAttempt,
    updateQuizDraft,
    submitQuizAttempt,
    addLesson,
    updateLessonStatus,
    updateLessonExplanationPolicy,
    updateLessonRetakePolicy,
    updateLessonSchedule,
    addExerciseToLesson,
    updateExerciseInLesson,
    deleteExerciseFromLesson,
    schoolCurrentAcademicYearId,
    selectedAcademicYearId,
    selectAcademicYear,
    updateSchoolName,
    addAcademicYear,
    setActiveAcademicYear,
    toggleArchiveAcademicYear,
    getAcademicYearImpact,
    deleteAcademicYearSafely,
    addGrade,
    toggleGradeActive,
    addClassroom,
    updateClassroom,
    toggleClassroomActive,
    addTeacher,
    updateTeacherAssignments,
    deleteTeacher,
    deleteStudent,
    resetTeacherPassword,
    resetStudentPin,
    requestStudentPinReset,
    changeOwnStudentPin,
    listPinResetRequests,
    approvePinResetRequest,
    rejectPinResetRequest,
    acceptPdpaNotice,
    gradeWrittenAnswer,
    addMissingStandardGrades,
    importStudentsBatchLocal,
    transferOrUpdateStudent,
    applyRestoredDatabase,
    resetDemoData,
  };
}
