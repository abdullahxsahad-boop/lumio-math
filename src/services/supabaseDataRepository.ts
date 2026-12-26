import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppDatabase, UserRole } from '../types';
import { supabase } from './supabaseClient';

type Row = Record<string, any>;

const SUPABASE_PAGE_SIZE = 1000;

export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = SUPABASE_PAGE_SIZE
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    all.push(...page);
    if (page.length < pageSize) break;
  }
  return all;
}

export function createSerialQueue() {
  let tail: Promise<void> = Promise.resolve();
  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      const run = tail.then(task);
      tail = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
    get idle(): Promise<void> {
      return tail;
    },
  };
}

async function rows(client: SupabaseClient, table: string, columns = '*'): Promise<Row[]> {
  try {
    return await fetchAllPages<Row>((from, to) =>
      (client as any).from(table).select(columns).range(from, to)
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`โหลดข้อมูล ${table} ไม่สำเร็จ: ${message}`);
  }
}

async function writeRows(client: SupabaseClient, table: string, values: Row[], onConflict: string) {
  if (!values.length) return;
  const { error } = await (client as any).from(table).upsert(values, { onConflict });
  if (error) throw new Error(`บันทึกข้อมูล ${table} ไม่สำเร็จ: ${error.message}`);
}

async function deleteRemovedRows(client: SupabaseClient, table: string, previous: Row[], next: Row[], keyColumns: string[]) {
  const keyOf = (row: Row) => keyColumns.map((column) => String(row[column])).join('|');
  const nextKeys = new Set(next.map(keyOf));
  for (const row of previous.filter((candidate) => !nextKeys.has(keyOf(candidate)))) {
    let query = (client as any).from(table).delete();
    for (const column of keyColumns) query = query.eq(column, row[column]);
    const { error } = await query;
    if (error) throw new Error(`ลบข้อมูล ${table} ไม่สำเร็จ: ${error.message}`);
  }
}

function requireClient(): SupabaseClient {
  if (!supabase) throw new Error('ยังไม่ได้กำหนดค่า Supabase URL และ anon key');
  return supabase;
}

export class SupabaseDataRepository {
  readonly mode = 'supabase' as const;
  readonly modeLabel = 'Supabase';
  private client = requireClient();
  private lastPersistedDatabase: AppDatabase | null = null;
  private quizDraftQueue = createSerialQueue();
  private saveQueue = createSerialQueue();

  async loadDatabase(): Promise<AppDatabase> {
    const { data: authData } = await this.client.auth.getUser();
    if (!authData.user) {
      const schoolCode = import.meta.env.VITE_SUPABASE_SCHOOL_CODE?.trim();
      if (!schoolCode) throw new Error('Supabase mode ต้องกำหนด VITE_SUPABASE_SCHOOL_CODE เพื่อแสดงหน้าเข้าสู่ระบบ');
      const { data, error } = await this.client.functions.invoke('student-pin-auth', { body: { action: 'directory', schoolCode } });
      if (error || !data?.school) throw new Error('โหลดรายชื่อสำหรับเข้าสู่ระบบไม่สำเร็จ ตรวจสอบการ deploy student-pin-auth และ school code');
      return {
        school: { id: data.school.id, name: data.school.name, code: data.school.code, currentAcademicYearId: data.school.current_academic_year_id ?? undefined },
        academicYears: (data.academicYears ?? []).map((year: Row) => ({ id: year.id, schoolId: year.school_id, yearLabel: year.year_label, isActive: year.is_active, status: year.status ?? 'active' })),
        grades: (data.grades ?? []).map((grade: Row) => ({ id: grade.id, schoolId: grade.school_id, academicYearId: grade.academic_year_id ?? data.school.current_academic_year_id, name: grade.name, category: grade.category, orderIndex: grade.order_index, isActive: grade.is_active })),
        classrooms: (data.classrooms ?? []).map((room: Row) => ({ id: room.id, schoolId: room.school_id, academicYearId: room.academic_year_id, gradeId: room.grade_id, roomNumber: room.room_number, roomName: room.room_name, joinCode: '', isActive: room.is_active })),
        users: [],
        students: [],
        studentEnrollments: [], teachers: [], lessons: [], quizAttempts: [], scores: [],
      };
    }
    const [schools, years, grades, classrooms, profiles, students, enrollments, teachers, teacherGrades, teacherRooms, rawLessons, rawLessonRooms, rawQuestions, attempts, answers, scores] = await Promise.all([
      rows(this.client, 'schools'), rows(this.client, 'academic_years'), rows(this.client, 'grades'),
      rows(this.client, 'classrooms'), rows(this.client, 'profiles'), rows(this.client, 'students', 'id,profile_id,school_id,academic_year_id,grade_id,classroom_id,student_code,first_name,last_name,nickname,status,total_score'),
      rows(this.client, 'student_enrollments'), rows(this.client, 'teachers'), rows(this.client, 'teacher_grades'),
      rows(this.client, 'teacher_classrooms'), rows(this.client, 'lessons'), rows(this.client, 'lesson_classrooms'),
      rows(this.client, 'questions'), rows(this.client, 'quiz_attempts'), rows(this.client, 'student_answers'), rows(this.client, 'scores'),
    ]);
    let lessons = rawLessons;
    let lessonRooms = rawLessonRooms;
    let questions = rawQuestions;
    const activeProfile = profiles.find((profile) => profile.auth_user_id === authData.user?.id);
    if (activeProfile?.role === 'student') {
      const [visibleLessons, visibleQuestions] = await Promise.all([
        (this.client as any).rpc('get_student_visible_lessons'),
        (this.client as any).rpc('get_student_visible_questions'),
      ]);
      if (visibleLessons.error || visibleQuestions.error) throw new Error('โหลดบทเรียน/โจทย์นักเรียนไม่สำเร็จ ตรวจสอบ migration student_quiz_rpcs');
      lessons = (visibleLessons.data ?? []).map((lesson: Row) => lesson);
      questions = (visibleQuestions.data ?? []).map((question: Row) => ({ ...question, correct_answer: '', explanation: '' }));
      lessonRooms = lessons.flatMap((lesson: Row) => (lesson.target_classroom_ids ?? []).map((classroomId: string) => ({ lesson_id: lesson.id, classroom_id: classroomId })));
    }
    const school = schools[0];
    if (!school) throw new Error('ไม่พบโรงเรียนใน Supabase กรุณาสร้างโรงเรียนและบัญชีผู้ดูแลก่อน');

    const lessonById = new Map<string, Row>();
    const appLessons = lessons.map((lesson) => {
      const childQuestions = questions.filter((question) => question.lesson_id === lesson.id).sort((a, b) => a.order_index - b.order_index);
      const policy = lesson.explanation_policy ?? (lesson.show_explanations ? 'answer_and_explanation' : 'hidden');
      lessonById.set(lesson.id, lesson);
      return {
        id: lesson.id, schoolId: lesson.school_id, academicYearId: lesson.academic_year_id,
        gradeId: lesson.grade_id, gradeLabel: lesson.grade_label, subject: lesson.subject,
        chapterNumber: lesson.chapter_number, title: lesson.title, description: lesson.description,
        estimatedMinutes: lesson.estimated_minutes, blocks: lesson.content_blocks ?? [],
        exercises: childQuestions.map((q) => ({ id: q.id, lessonId: q.lesson_id, questionText: q.question_text, type: q.question_type, options: q.options ?? undefined, correctAnswer: q.correct_answer, tolerance: q.tolerance ?? undefined, points: q.points, explanation: q.explanation })),
        publishToAllClassroomsInGrade: lesson.publish_all_in_grade,
        targetClassroomIds: lessonRooms.filter((link) => link.lesson_id === lesson.id).map((link) => link.classroom_id),
        createdByProfileId: lesson.created_by_profile_id ?? '', status: lesson.status,
        explanationPolicy: policy, allowRetake: lesson.allow_retake ?? false, showExplanations: policy !== 'hidden',
        createdAt: lesson.created_at, updatedAt: lesson.updated_at,
      };
    });
    const appTeachers = teachers.map((teacher) => {
      const gradesForTeacher = teacherGrades.filter((link) => link.teacher_id === teacher.id);
      const roomsForTeacher = teacherRooms.filter((link) => link.teacher_id === teacher.id);
      const yearsById = new Map<string, { academicYearId: string; assignedGradeIds: string[]; assignedClassroomIds: string[] }>();
      for (const link of gradesForTeacher) {
        const yearId = link.academic_year_id ?? '';
        const assignment: { academicYearId: string; assignedGradeIds: string[]; assignedClassroomIds: string[] } = yearsById.get(yearId) ?? { academicYearId: yearId, assignedGradeIds: [], assignedClassroomIds: [] };
        assignment.assignedGradeIds.push(link.grade_id); yearsById.set(yearId, assignment);
      }
      for (const link of roomsForTeacher) {
        const room = classrooms.find((candidate) => candidate.id === link.classroom_id);
        const yearId = link.academic_year_id ?? room?.academic_year_id ?? '';
        const assignment: { academicYearId: string; assignedGradeIds: string[]; assignedClassroomIds: string[] } = yearsById.get(yearId) ?? { academicYearId: yearId, assignedGradeIds: [], assignedClassroomIds: [] };
        assignment.assignedClassroomIds.push(link.classroom_id); yearsById.set(yearId, assignment);
      }
      const assignmentsByYear = Object.fromEntries(yearsById);
      const currentAssignment = years.find((year) => year.id === school.current_academic_year_id)
        ? assignmentsByYear[school.current_academic_year_id] : undefined;
      return { id: teacher.id, profileId: teacher.profile_id, schoolId: teacher.school_id, fullName: teacher.full_name,
        assignedGradeIds: currentAssignment?.assignedGradeIds ?? [], assignedClassroomIds: currentAssignment?.assignedClassroomIds ?? [], assignmentsByYear };
    });
    const appAttempts = attempts.map((attempt) => {
      const gradedAnswers = answers.filter((answer) => answer.attempt_id === attempt.id).map((answer) => ({
        questionId: answer.question_id, rawAnswer: answer.raw_answer, normalizedAnswer: answer.normalized_answer,
        isCorrect: answer.is_correct, earnedPoints: answer.earned_points,
      }));
      return { id: attempt.id, studentId: attempt.student_id, lessonId: attempt.lesson_id,
        academicYearId: attempt.academic_year_id ?? lessonById.get(attempt.lesson_id)?.academic_year_id ?? '',
        status: attempt.status, startedAt: attempt.started_at, submittedAt: attempt.submitted_at ?? undefined,
        currentQuestionIndex: attempt.current_question_index, draftAnswers: attempt.draft_answers ?? {},
        gradedAnswers: gradedAnswers.length ? gradedAnswers : undefined, score: attempt.score, maxScore: attempt.max_score,
        percentage: attempt.percentage, correctCount: attempt.correct_count, wrongCount: attempt.wrong_count,
        unansweredCount: attempt.unanswered_count };
    });
    const appProfiles = profiles.map((profile) => ({ id: profile.id, schoolId: profile.school_id, role: profile.role as UserRole, fullName: profile.full_name }));

    const database = {
      school: { id: school.id, name: school.name, code: school.code, currentAcademicYearId: school.current_academic_year_id ?? undefined },
      academicYears: years.map((year) => ({ id: year.id, schoolId: year.school_id, yearLabel: year.year_label, isActive: year.is_active, status: year.status ?? 'active' })),
      grades: grades.map((grade) => ({ id: grade.id, schoolId: grade.school_id, academicYearId: grade.academic_year_id ?? school.current_academic_year_id, name: grade.name, category: grade.category, orderIndex: grade.order_index, isActive: grade.is_active })),
      classrooms: classrooms.map((room) => ({ id: room.id, schoolId: room.school_id, academicYearId: room.academic_year_id, gradeId: room.grade_id, roomNumber: room.room_number, roomName: room.room_name, joinCode: room.join_code, isActive: room.is_active })),
      users: appProfiles,
      students: students.map((student) => ({ id: student.id, profileId: student.profile_id, schoolId: student.school_id, academicYearId: student.academic_year_id, gradeId: student.grade_id, classroomId: student.classroom_id, studentCode: student.student_code, firstName: student.first_name, lastName: student.last_name, nickname: student.nickname ?? undefined, status: student.status, pinHash: '', totalScore: student.total_score })),
      studentEnrollments: enrollments.map((item) => ({ id: item.id, studentId: item.student_id, schoolId: item.school_id, academicYearId: item.academic_year_id, gradeId: item.grade_id, classroomId: item.classroom_id, status: item.status, enrolledAt: item.enrolled_at })),
      teachers: appTeachers,
      lessons: appLessons,
      quizAttempts: appAttempts,
      scores: scores.map((score) => ({ studentId: score.student_id, lessonId: score.lesson_id,
        academicYearId: score.academic_year_id ?? lessonById.get(score.lesson_id)?.academic_year_id ?? '',
        bestScore: score.best_score, maxScore: score.max_score, attemptsCount: score.attempts_count, lastSubmittedAt: score.last_submitted_at })),
    } as AppDatabase;
    this.lastPersistedDatabase = database;
    return database;
  }

  async saveDatabase(db: AppDatabase, actorRole: 'teacher' | 'admin'): Promise<void> {
    return this.saveQueue.enqueue(async () => {
      await this.saveDatabaseSerial(db, actorRole);
    });
  }

  private async saveDatabaseSerial(db: AppDatabase, actorRole: 'teacher' | 'admin'): Promise<void> {
    const changed = (key: keyof AppDatabase) => !this.lastPersistedDatabase || JSON.stringify(db[key]) !== JSON.stringify(this.lastPersistedDatabase[key]);
    const previous = this.lastPersistedDatabase;
    const teacherRows = db.teachers.map((teacher) => ({ id: teacher.id, profile_id: teacher.profileId, school_id: teacher.schoolId, full_name: teacher.fullName }));
    const teacherGradeRows = db.teachers.flatMap((teacher) => Object.values(teacher.assignmentsByYear ?? {}).flatMap((assignment) => assignment.assignedGradeIds.map((gradeId) => ({ teacher_id: teacher.id, grade_id: gradeId, academic_year_id: assignment.academicYearId }))));
    const teacherRoomRows = db.teachers.flatMap((teacher) => Object.values(teacher.assignmentsByYear ?? {}).flatMap((assignment) => assignment.assignedClassroomIds.map((classroomId) => ({ teacher_id: teacher.id, classroom_id: classroomId, academic_year_id: assignment.academicYearId }))));
    const questionRows = db.lessons.flatMap((lesson) => lesson.exercises.map((exercise, order) => ({ id: exercise.id, lesson_id: lesson.id, question_text: exercise.questionText, question_type: exercise.type, options: exercise.options ?? null, correct_answer: exercise.correctAnswer, tolerance: exercise.tolerance ?? null, points: exercise.points, explanation: exercise.explanation, order_index: order + 1 })));
    const lessonRoomRows = db.lessons.flatMap((lesson) => lesson.targetClassroomIds.map((classroomId) => ({ lesson_id: lesson.id, classroom_id: classroomId })));

    if (actorRole === 'admin' && changed('school')) await writeRows(this.client, 'schools', [{ id: db.school.id, name: db.school.name, code: db.school.code, current_academic_year_id: db.school.currentAcademicYearId ?? null }], 'id');
    if (actorRole === 'admin') {
    if (changed('academicYears')) {
      const values = db.academicYears.map((year) => ({ id: year.id, school_id: year.schoolId, year_label: year.yearLabel, is_active: year.isActive, status: year.status }));
      await writeRows(this.client, 'academic_years', values, 'id');
      if (previous) await deleteRemovedRows(this.client, 'academic_years', previous.academicYears.map((year) => ({ id: year.id })), values, ['id']);
    }
    if (changed('grades')) {
      const values = db.grades.map((grade) => ({ id: grade.id, school_id: grade.schoolId, academic_year_id: grade.academicYearId, name: grade.name, category: grade.category, order_index: grade.orderIndex, is_active: grade.isActive }));
      await writeRows(this.client, 'grades', values, 'id');
      if (previous) await deleteRemovedRows(this.client, 'grades', previous.grades.map((grade) => ({ id: grade.id })), values, ['id']);
    }
    if (changed('classrooms')) {
      const values = db.classrooms.map((room) => ({ id: room.id, school_id: room.schoolId, academic_year_id: room.academicYearId, grade_id: room.gradeId, room_number: room.roomNumber, room_name: room.roomName, join_code: room.joinCode, is_active: room.isActive }));
      await writeRows(this.client, 'classrooms', values, 'id');
      if (previous) await deleteRemovedRows(this.client, 'classrooms', previous.classrooms.map((room) => ({ id: room.id })), values, ['id']);
    }
    if (changed('teachers')) await writeRows(this.client, 'teachers', teacherRows, 'id');
    if (changed('teachers')) {
      await writeRows(this.client, 'teacher_grades', teacherGradeRows, 'teacher_id,grade_id,academic_year_id');
      await writeRows(this.client, 'teacher_classrooms', teacherRoomRows, 'teacher_id,classroom_id,academic_year_id');
      if (previous) {
        const oldGrades = previous.teachers.flatMap((teacher) => Object.values(teacher.assignmentsByYear ?? {}).flatMap((assignment) => assignment.assignedGradeIds.map((gradeId) => ({ teacher_id: teacher.id, grade_id: gradeId, academic_year_id: assignment.academicYearId }))));
        const oldRooms = previous.teachers.flatMap((teacher) => Object.values(teacher.assignmentsByYear ?? {}).flatMap((assignment) => assignment.assignedClassroomIds.map((classroomId) => ({ teacher_id: teacher.id, classroom_id: classroomId, academic_year_id: assignment.academicYearId }))));
        await deleteRemovedRows(this.client, 'teacher_grades', oldGrades, teacherGradeRows, ['teacher_id', 'grade_id', 'academic_year_id']);
        await deleteRemovedRows(this.client, 'teacher_classrooms', oldRooms, teacherRoomRows, ['teacher_id', 'classroom_id', 'academic_year_id']);
      }
    }
    if (changed('students')) await writeRows(this.client, 'students', db.students.map((student) => ({ id: student.id, profile_id: student.profileId, school_id: student.schoolId, academic_year_id: student.academicYearId, grade_id: student.gradeId, classroom_id: student.classroomId, student_code: student.studentCode, first_name: student.firstName, last_name: student.lastName, nickname: student.nickname ?? null, status: student.status, total_score: student.totalScore })), 'id');
    if (changed('studentEnrollments')) {
      const values = db.studentEnrollments.map((item) => ({ id: item.id, student_id: item.studentId, school_id: item.schoolId, academic_year_id: item.academicYearId, grade_id: item.gradeId, classroom_id: item.classroomId, status: item.status, enrolled_at: item.enrolledAt }));
      await writeRows(this.client, 'student_enrollments', values, 'id');
      if (previous) await deleteRemovedRows(this.client, 'student_enrollments', previous.studentEnrollments.map((item) => ({ id: item.id })), values, ['id']);
    }
    }
    if (changed('lessons')) {
      const lessonRows = db.lessons.map((lesson) => ({ id: lesson.id, school_id: lesson.schoolId, academic_year_id: lesson.academicYearId, grade_id: lesson.gradeId, grade_label: lesson.gradeLabel, subject: lesson.subject, chapter_number: lesson.chapterNumber, title: lesson.title, description: lesson.description, estimated_minutes: lesson.estimatedMinutes, content_blocks: lesson.blocks, publish_all_in_grade: lesson.publishToAllClassroomsInGrade, created_by_profile_id: lesson.createdByProfileId || null, status: lesson.status, show_explanations: lesson.showExplanations, explanation_policy: lesson.explanationPolicy, allow_retake: lesson.allowRetake ?? false, created_at: lesson.createdAt, updated_at: lesson.updatedAt }));
      await writeRows(this.client, 'lessons', lessonRows, 'id');
      await writeRows(this.client, 'questions', questionRows, 'id');
      await writeRows(this.client, 'lesson_classrooms', lessonRoomRows, 'lesson_id,classroom_id');
      if (previous) {
        const oldQuestions = previous.lessons.flatMap((lesson) => lesson.exercises.map((exercise) => ({ id: exercise.id })));
        const oldLessonRooms = previous.lessons.flatMap((lesson) => lesson.targetClassroomIds.map((classroomId) => ({ lesson_id: lesson.id, classroom_id: classroomId })));
        await deleteRemovedRows(this.client, 'questions', oldQuestions, questionRows, ['id']);
        await deleteRemovedRows(this.client, 'lesson_classrooms', oldLessonRooms, lessonRoomRows, ['lesson_id', 'classroom_id']);
        await deleteRemovedRows(this.client, 'lessons', previous.lessons.map((lesson) => ({ id: lesson.id })), lessonRows, ['id']);
      }
    }
    this.lastPersistedDatabase = db;
  }

  async saveQuizDraft(attempt: AppDatabase['quizAttempts'][number]): Promise<void> {
    return this.quizDraftQueue.enqueue(async () => {
      const { error } = await (this.client as any).rpc('save_student_quiz_draft', {
        p_attempt_id: attempt.id,
        p_lesson_id: attempt.lessonId,
        p_current_question_index: attempt.currentQuestionIndex,
        p_draft_answers: attempt.draftAnswers,
      });
      if (error) throw new Error(`บันทึกคำตอบชั่วคราวไม่สำเร็จ: ${error.message}`);
    });
  }

  async startQuizAttempt(lessonId: string): Promise<AppDatabase['quizAttempts'][number]> {
    const { data, error } = await (this.client as any).rpc('start_student_quiz_attempt', {
      p_attempt_id: crypto.randomUUID(),
      p_lesson_id: lessonId,
    });
    if (error || !data) throw new Error(`เริ่มแบบทดสอบไม่สำเร็จ${error?.message ? `: ${error.message}` : ''}`);
    const attempt = {
      id: data.id,
      studentId: data.student_id,
      lessonId: data.lesson_id,
      academicYearId: data.academic_year_id,
      status: data.status,
      startedAt: data.started_at,
      submittedAt: data.submitted_at ?? undefined,
      currentQuestionIndex: data.current_question_index,
      draftAnswers: data.draft_answers ?? {},
      score: data.score,
      maxScore: data.max_score,
      percentage: data.percentage,
      correctCount: data.correct_count,
      wrongCount: data.wrong_count,
      unansweredCount: data.unanswered_count,
    };
    // One-submitted-attempt policy: start returns the existing submitted attempt
    // for review instead of a fresh retake — attach its graded answers so the
    // student views can render the result summary.
    if (attempt.status === 'submitted') {
      const { data: review, error: reviewError } = await (this.client as any).rpc('get_student_quiz_review', { p_attempt_id: attempt.id });
      if (reviewError) throw new Error(`โหลดผลตรวจคำตอบไม่สำเร็จ: ${reviewError.message}`);
      return {
        ...attempt,
        gradedAnswers: (review ?? []).map((answer: Row) => ({
          questionId: answer.question_id,
          rawAnswer: answer.raw_answer ?? '',
          normalizedAnswer: answer.raw_answer ?? '',
          isCorrect: answer.is_correct ?? false,
          earnedPoints: answer.earned_points ?? 0,
          correctAnswer: answer.correct_answer,
          explanation: answer.explanation,
        })),
      };
    }
    return attempt;
  }

  async submitQuizAttempt(attemptId: string, draftAnswers: Record<string, string>): Promise<AppDatabase['quizAttempts'][number] | null> {
    await this.quizDraftQueue.idle;
    const { error } = await (this.client as any).rpc('submit_student_quiz_attempt_guarded', {
      p_attempt_id: attemptId,
      p_draft_answers: draftAnswers,
    });
    if (error) throw new Error(`ส่งคำตอบไม่สำเร็จ: ${error.message}`);
    const database = await this.loadDatabase();
    const submitted = database.quizAttempts.find((attempt) => attempt.id === attemptId) ?? null;
    if (!submitted) return null;
    const { data: review, error: reviewError } = await (this.client as any).rpc('get_student_quiz_review', { p_attempt_id: attemptId });
    if (reviewError) throw new Error(`โหลดผลตรวจคำตอบไม่สำเร็จ: ${reviewError.message}`);
    return {
      ...submitted,
      gradedAnswers: (review ?? []).map((answer: Row) => ({
        questionId: answer.question_id,
        rawAnswer: answer.raw_answer ?? '',
        normalizedAnswer: submitted.gradedAnswers?.find((graded) => graded.questionId === answer.question_id)?.normalizedAnswer ?? answer.raw_answer ?? '',
        isCorrect: answer.is_correct ?? false,
        earnedPoints: answer.earned_points ?? 0,
        correctAnswer: answer.correct_answer,
        explanation: answer.explanation,
      })),
    };
  }

  async authenticateStaff(email: string, password: string, expectedRole: 'teacher' | 'admin'): Promise<string> {
    const { data, error } = await this.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error || !data.user) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    const { data: profile, error: profileError } = await (this.client as any).from('profiles')
      .select('id,role').eq('auth_user_id', data.user.id).single();
    if (profileError || profile?.role !== expectedRole) {
      await this.client.auth.signOut();
      throw new Error('บัญชีนี้ไม่มีสิทธิ์เข้าสู่ระบบในส่วนที่เลือก');
    }
    return profile.id as string;
  }

  async createTeacherAccount(input: { fullName: string; email: string; password: string }): Promise<void> {
    const { data, error } = await this.client.functions.invoke('staff-admin', { body: input });
    if (error || !data?.ok) throw new Error('สร้างบัญชีครูไม่สำเร็จ ตรวจสอบอีเมล รหัสผ่าน และการ deploy staff-admin');
  }

  async deleteTeacherAccount(teacherId: string): Promise<void> {
    const { data, error } = await this.client.functions.invoke('staff-admin', { body: { action: 'deleteTeacher', teacherId } });
    if (error || !data?.ok) throw new Error(data?.error === 'ACCOUNT_NOT_FOUND' ? 'ไม่พบบัญชีครูนี้แล้ว' : 'ลบบัญชีครูไม่สำเร็จ กรุณาลองใหม่');
  }

  async deleteStudentAccount(studentId: string): Promise<void> {
    const { data, error } = await this.client.functions.invoke('staff-admin', { body: { action: 'deleteStudent', studentId } });
    if (error || !data?.ok) throw new Error(data?.error === 'ACCOUNT_NOT_FOUND' ? 'ไม่พบบัญชีนักเรียนนี้แล้ว' : 'ลบบัญชีนักเรียนไม่สำเร็จ กรุณาลองใหม่');
  }

  async resetTeacherPassword(teacherId: string, newPassword: string): Promise<void> {
    const { data, error } = await this.client.functions.invoke('staff-admin', { body: { action: 'resetTeacherPassword', teacherId, newPassword } });
    if (error || !data?.ok) throw new Error(data?.error === 'ACCOUNT_NOT_FOUND' ? 'ไม่พบบัญชีครูนี้แล้ว' : 'รีเซ็ตรหัสผ่านครูไม่สำเร็จ กรุณาลองใหม่');
  }

  async resetStudentPin(studentId: string, newPin: string): Promise<void> {
    const { data, error } = await this.client.functions.invoke('staff-admin', { body: { action: 'resetStudentPin', studentId, newPin } });
    if (error || !data?.ok) throw new Error(data?.error === 'ACCOUNT_NOT_FOUND' ? 'ไม่พบบัญชีนักเรียนนี้แล้ว' : 'รีเซ็ต PIN นักเรียนไม่สำเร็จ กรุณาลองใหม่');
  }

  async authenticateStudent(schoolCode: string, classroomId: string, studentCode: string, pin: string): Promise<string> {
    const { data, error } = await this.client.functions.invoke('student-pin-auth', {
      body: { action: 'login', schoolCode, classroomId, studentCode, pin },
    });
    if (error || !data?.session) throw new Error(data?.error === 'RATE_LIMITED' ? 'กรอก PIN ผิดหลายครั้ง กรุณารอสักครู่' : 'รหัสนักเรียนหรือ PIN ไม่ถูกต้อง หรือไม่ตรงกับห้องที่เลือก');
    const { error: sessionError } = await this.client.auth.setSession(data.session);
    if (sessionError) throw new Error('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่');
    const { data: user } = await this.client.auth.getUser();
    if (!user.user) throw new Error('ไม่พบ session ผู้ใช้');
    const { data: profile, error: profileError } = await (this.client as any).from('profiles')
      .select('id,role,school_id').eq('auth_user_id', user.user.id).single();
    if (profileError || profile?.role !== 'student') {
      await this.client.auth.signOut();
      throw new Error('บัญชีนักเรียนไม่ถูกต้อง');
    }
    const { data: student, error: studentError } = await (this.client as any).from('students')
      .select('id,school_id,academic_year_id,classroom_id,status')
      .eq('profile_id', profile.id).maybeSingle();
    const { data: enrollment, error: enrollmentError } = student
      ? await (this.client as any).from('student_enrollments')
        .select('id')
        .eq('student_id', student.id)
        .eq('school_id', profile.school_id)
        .eq('academic_year_id', student.academic_year_id)
        .eq('classroom_id', classroomId)
        .eq('status', 'active')
        .maybeSingle()
      : { data: null, error: null };
    if (
      studentError || enrollmentError || !student || !enrollment ||
      student.school_id !== profile.school_id ||
      student.status !== 'active' ||
      student.classroom_id !== classroomId
    ) {
      await this.client.auth.signOut();
      throw new Error('รหัสนักเรียนหรือ PIN ไม่ถูกต้อง หรือไม่ตรงกับห้องที่เลือก');
    }
    return profile.id as string;
  }

  async registerStudent(input: { classroomId: string; joinCode: string; firstName: string; lastName: string; nickname?: string; studentCode: string; pin: string }): Promise<string> {
    const { data, error } = await this.client.functions.invoke('student-pin-auth', { body: { action: 'register', ...input } });
    let serverErrorCode: string | undefined = data?.error;
    if (!serverErrorCode && (error as any)?.context?.json) {
      try { serverErrorCode = (await (error as any).context.json())?.error; } catch { /* keep generic message */ }
    }
    if (error || !data?.session) throw new Error(
      serverErrorCode === 'STUDENT_ALREADY_REGISTERED'
        ? 'รหัสนักเรียนนี้ลงทะเบียนในระบบแล้ว กรุณาเข้าสู่ระบบด้วย PIN ของคุณที่แท็บ "มีชื่อในห้องแล้ว"'
        : serverErrorCode === 'RATE_LIMITED' ? 'มีการลงทะเบียนบ่อยเกินไป กรุณารอสักครู่' : 'ลงทะเบียนไม่สำเร็จ ตรวจสอบข้อมูลและลองใหม่',
    );
    const { error: sessionError } = await this.client.auth.setSession(data.session);
    if (sessionError) throw new Error('ลงทะเบียนแล้วแต่เข้าสู่ระบบไม่สำเร็จ กรุณาลองเข้าสู่ระบบ');
    const { data: user } = await this.client.auth.getUser();
    const { data: profile, error: profileError } = await (this.client as any).from('profiles').select('id').eq('auth_user_id', user.user?.id).single();
    if (profileError || !profile) throw new Error('ลงทะเบียนแล้วแต่โหลดบัญชีไม่สำเร็จ กรุณาเข้าสู่ระบบ');
    return profile.id as string;
  }

  async signOut(): Promise<void> {
    this.lastPersistedDatabase = null;
    const { error } = await this.client.auth.signOut();
    if (error) throw error;
  }

  async getSessionProfileId(): Promise<string | null> {
    const { data } = await this.client.auth.getUser();
    if (!data.user) return null;
    const { data: profile } = await (this.client as any).from('profiles').select('id').eq('auth_user_id', data.user.id).maybeSingle();
    return profile?.id ?? null;
  }
}
