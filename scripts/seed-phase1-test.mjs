/**
 * Phase 1 Test Fixture Script — FOR DEDICATED TEST/STAGING SUPABASE PROJECTS ONLY!
 * NEVER run this against a production school database.
 *
 * Usage (Windows PowerShell):
 *   $env:SUPABASE_URL = "https://<TEST-PROJECT>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "<SERVICE_ROLE_KEY_OF_TEST_PROJECT>"
 *   # Optional (if omitted, a random strong password is generated & printed once):
 *   # $env:TEST_STAFF_PASSWORD = "..."
 *   node scripts/seed-phase1-test.mjs --confirm-test-project
 *
 * Cleanup (removes ONLY rows created by this script using fixed SCH-A-P1TEST / SCH-B-P1TEST codes):
 *   node scripts/seed-phase1-test.mjs --cleanup --confirm-test-project
 *
 * What it creates:
 *   - School A ("SCH-A-P1TEST") with academic year 2568, ป.1, ROOM-A1 (ป.1/1), ROOM-A2 (ป.1/2)
 *   - School B ("SCH-B-P1TEST") with academic year 2568, ป.1, ROOM-B1 (ป.1/1)
 *   - Staff (real Supabase Auth users):
 *       ADMIN-A, TEACHER-A1 (ROOM-A1), TEACHER-A2 (ROOM-A2)
 *       ADMIN-B, TEACHER-B1 (ROOM-B1)
 *   - Students (real Supabase Auth users + enrollments):
 *       STU-A1 (67001, ROOM-A1, strong PIN 4829) — no submission yet (ready for start->draft->submit test)
 *       STU-A2 (67002, ROOM-A1, strong PIN 7531) — HAS submitted attempt, student_answers, scores
 *       STU-A2R (67101, ROOM-A2, strong PIN 9042) — HAS submitted attempt, student_answers, scores
 *       STU-A_LEGACY1234 (67004, ROOM-A1, legacy hash h_640068304c88c912 of '1234')
 *       STU-A_PBKDF2_1234 (67005, ROOM-A1, salted PBKDF2 hash of '1234')
 *       STU-B1 (68001, ROOM-B1, strong PIN 6184) — HAS submitted attempt, student_answers, scores
 *   - Published quizzes: QUIZ-A1 (ROOM-A1 & ROOM-A2), QUIZ-B1 (ROOM-B1) with real questions/answers
 *   - Pending pin_reset_requests row for STU-A1 (for cross-room / cross-school admin rejection test)
 */

import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const args = new Set(process.argv.slice(2));
const isCleanup = args.has('--cleanup');
const confirmed = args.has('--confirm-test-project');

if (!confirmed) {
  console.error('ABORTED: This script is for TEST/STAGING projects only. Re-run with --confirm-test-project.');
  process.exit(1);
}

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!supabaseUrl || !serviceRoleKey) {
  console.error('ABORTED: Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables first.');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SCHOOL_A_CODE = 'SCH-A-P1TEST';
const SCHOOL_B_CODE = 'SCH-B-P1TEST';
const LEGACY_1234_HASH = 'h_640068304c88c912';

function randomStrongPassword() {
  return `Lumio!${crypto.randomBytes(9).toString('base64url')}9a`;
}

async function hashPinPbkdf2(pin) {
  const salt = crypto.randomBytes(16);
  const derived = await new Promise((resolve, reject) => {
    crypto.pbkdf2(pin, salt, 210000, 32, 'sha256', (err, buf) => {
      if (err) reject(err);
      else resolve(buf);
    });
  });
  return `pbkdf2$210000$${salt.toString('hex')}$${derived.toString('hex')}`;
}

async function createAuthUser(email, password, appMetadata = {}) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: appMetadata,
  });
  if (error || !data.user) {
    throw new Error(`createUser(${email}) failed: ${error?.message ?? 'no user'}`);
  }
  return data.user.id;
}

async function cleanup() {
  const { data: schools } = await admin
    .from('schools')
    .select('id,code')
    .in('code', [SCHOOL_A_CODE, SCHOOL_B_CODE]);

  if (!schools?.length) {
    console.log('No Phase 1 test fixture schools found. Nothing to clean up.');
    return;
  }

  for (const school of schools) {
    const { data: profiles } = await admin
      .from('profiles')
      .select('id,auth_user_id')
      .eq('school_id', school.id);

    const authUserIds = (profiles ?? []).map((p) => p.auth_user_id).filter(Boolean);

    // Clear restrict FKs before deleting school
    await admin.from('schools').update({ current_academic_year_id: null }).eq('id', school.id);
    await admin.from('pin_reset_audit_logs').delete().eq('school_id', school.id);
    await admin.from('pin_reset_requests').delete().eq('school_id', school.id);
    await admin.from('lessons').delete().eq('school_id', school.id);
    await admin.from('students').delete().eq('school_id', school.id);
    await admin.from('teachers').delete().eq('school_id', school.id);
    await admin.from('profiles').delete().eq('school_id', school.id);
    await admin.from('classrooms').delete().eq('school_id', school.id);
    await admin.from('grades').delete().eq('school_id', school.id);
    await admin.from('academic_years').delete().eq('school_id', school.id);
    await admin.from('schools').delete().eq('id', school.id);

    for (const authId of authUserIds) {
      await admin.auth.admin.deleteUser(authId);
    }
    console.log(`Cleaned up test school ${school.code} (${authUserIds.length} auth users removed).`);
  }
}

async function createSchoolFixture({
  code,
  name,
  joinPrefix,
  staffPassword,
  suffix,
  includeSecondRoom,
}) {
  const schoolId = crypto.randomUUID();
  const yearId = crypto.randomUUID();
  const gradeId = crypto.randomUUID();
  const room1Id = crypto.randomUUID();
  const room2Id = includeSecondRoom ? crypto.randomUUID() : null;

  await mustInsert('schools', { id: schoolId, name, code });
  await mustInsert('academic_years', { id: yearId, school_id: schoolId, year_label: '2568', is_active: true });
  await admin.from('schools').update({ current_academic_year_id: yearId }).eq('id', schoolId);

  await mustInsert('grades', {
    id: gradeId,
    school_id: schoolId,
    academic_year_id: yearId,
    name: 'ป.1',
    category: 'primary',
    order_index: 4,
    is_active: true,
  });

  await mustInsert('classrooms', {
    id: room1Id,
    school_id: schoolId,
    academic_year_id: yearId,
    grade_id: gradeId,
    room_number: 1,
    room_name: 'ป.1/1',
    join_code: `${joinPrefix}-R1`,
    is_active: true,
  });

  if (room2Id) {
    await mustInsert('classrooms', {
      id: room2Id,
      school_id: schoolId,
      academic_year_id: yearId,
      grade_id: gradeId,
      room_number: 2,
      room_name: 'ป.1/2',
      join_code: `${joinPrefix}-R2`,
      is_active: true,
    });
  }

  // Admin
  const adminEmail = `admin.${suffix}@p1test.lumio.local`;
  const adminAuthId = await createAuthUser(adminEmail, staffPassword);
  const adminProfileId = crypto.randomUUID();
  await mustInsert('profiles', {
    id: adminProfileId,
    auth_user_id: adminAuthId,
    school_id: schoolId,
    role: 'admin',
    full_name: `ผู้ดูแลระบบ ${name}`,
  });

  // Teacher Room 1
  const t1Email = `teacher1.${suffix}@p1test.lumio.local`;
  const t1AuthId = await createAuthUser(t1Email, staffPassword);
  const t1ProfileId = crypto.randomUUID();
  const t1Id = crypto.randomUUID();
  await mustInsert('profiles', {
    id: t1ProfileId,
    auth_user_id: t1AuthId,
    school_id: schoolId,
    role: 'teacher',
    full_name: `ครูห้อง 1 (${suffix.toUpperCase()})`,
  });
  await mustInsert('teachers', { id: t1Id, profile_id: t1ProfileId, school_id: schoolId, full_name: `ครูห้อง 1 (${suffix.toUpperCase()})` });
  await mustInsert('teacher_grades', { teacher_id: t1Id, grade_id: gradeId, academic_year_id: yearId });
  await mustInsert('teacher_classrooms', { teacher_id: t1Id, classroom_id: room1Id, academic_year_id: yearId });

  // Optional Teacher Room 2
  let t2Info = null;
  if (room2Id) {
    const t2Email = `teacher2.${suffix}@p1test.lumio.local`;
    const t2AuthId = await createAuthUser(t2Email, staffPassword);
    const t2ProfileId = crypto.randomUUID();
    const t2Id = crypto.randomUUID();
    await mustInsert('profiles', {
      id: t2ProfileId,
      auth_user_id: t2AuthId,
      school_id: schoolId,
      role: 'teacher',
      full_name: `ครูห้อง 2 (${suffix.toUpperCase()})`,
    });
    await mustInsert('teachers', { id: t2Id, profile_id: t2ProfileId, school_id: schoolId, full_name: `ครูห้อง 2 (${suffix.toUpperCase()})` });
    await mustInsert('teacher_grades', { teacher_id: t2Id, grade_id: gradeId, academic_year_id: yearId });
    await mustInsert('teacher_classrooms', { teacher_id: t2Id, classroom_id: room2Id, academic_year_id: yearId });
    t2Info = { email: t2Email, authUserId: t2AuthId, profileId: t2ProfileId, teacherId: t2Id };
  }

  // Published Quiz with 2 questions
  const lessonId = crypto.randomUUID();
  const q1Id = crypto.randomUUID();
  const q2Id = crypto.randomUUID();
  await mustInsert('lessons', {
    id: lessonId,
    school_id: schoolId,
    academic_year_id: yearId,
    grade_id: gradeId,
    grade_label: 'ป.1',
    subject: 'คณิตศาสตร์',
    chapter_number: 1,
    title: `แบบทดสอบทดสอบสิทธิ์ (${suffix.toUpperCase()})`,
    description: 'แบบทดสอบสมมติสำหรับตรวจ Phase 1 RLS และ flow ส่งงาน',
    estimated_minutes: 10,
    content_blocks: [{ id: crypto.randomUUID(), type: 'text', content: 'โจทย์ทดสอบระบบ' }],
    publish_all_in_grade: true,
    created_by_profile_id: t1ProfileId,
    status: 'published',
    show_explanations: true,
    explanation_policy: 'answer_and_explanation',
    kind: 'quiz',
    late_policy: 'allow_late',
  });
  await mustInsert('questions', [
    {
      id: q1Id,
      lesson_id: lessonId,
      question_text: '2 + 3 เท่ากับเท่าไร?',
      question_type: 'multiple_choice',
      options: ['4', '5', '6', '7'],
      correct_answer: '5',
      points: 10,
      explanation: '2 + 3 = 5',
      order_index: 1,
    },
    {
      id: q2Id,
      lesson_id: lessonId,
      question_text: '9 - 4 เท่ากับเท่าไร?',
      question_type: 'numeric',
      correct_answer: '5',
      tolerance: 0,
      points: 10,
      explanation: '9 - 4 = 5',
      order_index: 2,
    },
  ]);

  return {
    schoolId,
    yearId,
    gradeId,
    room1Id,
    room2Id,
    lessonId,
    q1Id,
    q2Id,
    admin: { email: adminEmail, authUserId: adminAuthId, profileId: adminProfileId },
    teacher1: { email: t1Email, authUserId: t1AuthId, profileId: t1ProfileId, teacherId: t1Id },
    teacher2: t2Info,
  };
}

async function createStudentFixture({
  schoolId,
  yearId,
  gradeId,
  classroomId,
  studentCode,
  firstName,
  lastName,
  pinHash,
  withSubmission,
}) {
  const profileId = crypto.randomUUID();
  const studentId = crypto.randomUUID();
  const authEmail = `student.${profileId}@auth.lumio.local`;
  const authUserId = await createAuthUser(authEmail, randomStrongPassword(), { lumio_pv: 1 });

  await mustInsert('profiles', {
    id: profileId,
    auth_user_id: authUserId,
    school_id: schoolId,
    role: 'student',
    full_name: `${firstName} ${lastName}`,
  });
  await mustInsert('students', {
    id: studentId,
    profile_id: profileId,
    school_id: schoolId,
    academic_year_id: yearId,
    grade_id: gradeId,
    classroom_id: classroomId,
    student_code: studentCode,
    first_name: firstName,
    last_name: lastName,
    status: 'active',
    pin_hash: pinHash,
    total_score: withSubmission ? 20 : 0,
    must_change_pin: false,
    pin_version: 1,
  });
  await mustInsert('student_enrollments', {
    student_id: studentId,
    school_id: schoolId,
    academic_year_id: yearId,
    grade_id: gradeId,
    classroom_id: classroomId,
    status: 'active',
  });

  let attemptId = null;
  if (withSubmission) {
    attemptId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    await mustInsert('quiz_attempts', {
      id: attemptId,
      student_id: studentId,
      lesson_id: withSubmission.lessonId,
      academic_year_id: yearId,
      status: 'submitted',
      started_at: nowIso,
      submitted_at: nowIso,
      current_question_index: 1,
      draft_answers: { [withSubmission.q1Id]: '5', [withSubmission.q2Id]: '5' },
      score: 20,
      max_score: 20,
      percentage: 100,
      correct_count: 2,
      wrong_count: 0,
      unanswered_count: 0,
    });
    await mustInsert('student_answers', [
      {
        attempt_id: attemptId,
        question_id: withSubmission.q1Id,
        raw_answer: '5',
        normalized_answer: '5',
        is_correct: true,
        earned_points: 10,
      },
      {
        attempt_id: attemptId,
        question_id: withSubmission.q2Id,
        raw_answer: '5',
        normalized_answer: '5',
        is_correct: true,
        earned_points: 10,
      },
    ]);
    await mustInsert('scores', {
      student_id: studentId,
      lesson_id: withSubmission.lessonId,
      academic_year_id: yearId,
      best_score: 20,
      max_score: 20,
      attempts_count: 1,
      last_submitted_at: nowIso,
    });
  }

  return { studentId, profileId, authUserId, studentCode, attemptId };
}

async function mustInsert(table, payload) {
  const { error } = await admin.from(table).insert(payload);
  if (error) throw new Error(`insert(${table}) failed: ${error.message}`);
}

async function seed() {
  const { data: existing } = await admin
    .from('schools')
    .select('code')
    .in('code', [SCHOOL_A_CODE, SCHOOL_B_CODE]);
  if (existing?.length) {
    console.error(`ABORTED: Fixture schools already exist (${existing.map((s) => s.code).join(', ')}). Run with --cleanup first.`);
    process.exit(1);
  }

  const staffPassword = process.env.TEST_STAFF_PASSWORD?.trim() || randomStrongPassword();
  const schoolA = await createSchoolFixture({
    code: SCHOOL_A_CODE,
    name: 'โรงเรียนทดสอบ A',
    joinPrefix: 'P1A',
    staffPassword,
    suffix: 'scha',
    includeSecondRoom: true,
  });
  const schoolB = await createSchoolFixture({
    code: SCHOOL_B_CODE,
    name: 'โรงเรียนทดสอบ B',
    joinPrefix: 'P1B',
    staffPassword,
    suffix: 'schb',
    includeSecondRoom: false,
  });

  const [pin4829, pin7531, pin9042, pin6184, pbkdf2Pin1234] = await Promise.all([
    hashPinPbkdf2('4829'),
    hashPinPbkdf2('7531'),
    hashPinPbkdf2('9042'),
    hashPinPbkdf2('6184'),
    hashPinPbkdf2('1234'),
  ]);

  const stuA1 = await createStudentFixture({
    schoolId: schoolA.schoolId, yearId: schoolA.yearId, gradeId: schoolA.gradeId, classroomId: schoolA.room1Id,
    studentCode: '67001', firstName: 'นักเรียน', lastName: 'A1', pinHash: pin4829, withSubmission: null,
  });
  const stuA2 = await createStudentFixture({
    schoolId: schoolA.schoolId, yearId: schoolA.yearId, gradeId: schoolA.gradeId, classroomId: schoolA.room1Id,
    studentCode: '67002', firstName: 'นักเรียน', lastName: 'A2', pinHash: pin7531,
    withSubmission: { lessonId: schoolA.lessonId, q1Id: schoolA.q1Id, q2Id: schoolA.q2Id },
  });
  const stuA2R = await createStudentFixture({
    schoolId: schoolA.schoolId, yearId: schoolA.yearId, gradeId: schoolA.gradeId, classroomId: schoolA.room2Id,
    studentCode: '67101', firstName: 'นักเรียน', lastName: 'ห้องA2', pinHash: pin9042,
    withSubmission: { lessonId: schoolA.lessonId, q1Id: schoolA.q1Id, q2Id: schoolA.q2Id },
  });
  const stuLegacy1234 = await createStudentFixture({
    schoolId: schoolA.schoolId, yearId: schoolA.yearId, gradeId: schoolA.gradeId, classroomId: schoolA.room1Id,
    studentCode: '67004', firstName: 'นักเรียน', lastName: 'Legacy1234', pinHash: LEGACY_1234_HASH, withSubmission: null,
  });
  const stuPbkdf21234 = await createStudentFixture({
    schoolId: schoolA.schoolId, yearId: schoolA.yearId, gradeId: schoolA.gradeId, classroomId: schoolA.room1Id,
    studentCode: '67005', firstName: 'นักเรียน', lastName: 'Pbkdf21234', pinHash: pbkdf2Pin1234, withSubmission: null,
  });
  const stuB1 = await createStudentFixture({
    schoolId: schoolB.schoolId, yearId: schoolB.yearId, gradeId: schoolB.gradeId, classroomId: schoolB.room1Id,
    studentCode: '68001', firstName: 'นักเรียน', lastName: 'โรงเรียนB', pinHash: pin6184,
    withSubmission: { lessonId: schoolB.lessonId, q1Id: schoolB.q1Id, q2Id: schoolB.q2Id },
  });

  // Create one pending PIN reset request for STU-A1 so Teacher-A2 / Admin-B rejection can be tested immediately
  const pendingReqId = crypto.randomUUID();
  await mustInsert('pin_reset_requests', {
    id: pendingReqId,
    school_id: schoolA.schoolId,
    academic_year_id: schoolA.yearId,
    classroom_id: schoolA.room1Id,
    student_id: stuA1.studentId,
    status: 'pending',
  });

  console.log('\n=== PHASE 1 TEST FIXTURES CREATED (TEST PROJECT ONLY) ===');
  console.log(JSON.stringify({
    staffPassword,
    schoolA: {
      code: SCHOOL_A_CODE,
      schoolId: schoolA.schoolId,
      roomA1Id: schoolA.room1Id,
      roomA1JoinCode: 'P1A-R1',
      roomA2Id: schoolA.room2Id,
      roomA2JoinCode: 'P1A-R2',
      quizA1Id: schoolA.lessonId,
      adminA: schoolA.admin,
      teacherA1: schoolA.teacher1,
      teacherA2: schoolA.teacher2,
      students: {
        STU_A1: { ...stuA1, pin: '4829' },
        STU_A2: { ...stuA2, pin: '7531' },
        STU_A2R: { ...stuA2R, pin: '9042' },
        STU_A_LEGACY1234: { ...stuLegacy1234, pin: '1234 (legacy h_)' },
        STU_A_PBKDF2_1234: { ...stuPbkdf21234, pin: '1234 (pbkdf2)' },
      },
      pendingResetRequestIdForStuA1: pendingReqId,
    },
    schoolB: {
      code: SCHOOL_B_CODE,
      schoolId: schoolB.schoolId,
      roomB1Id: schoolB.room1Id,
      roomB1JoinCode: 'P1B-R1',
      quizB1Id: schoolB.lessonId,
      adminB: schoolB.admin,
      teacherB1: schoolB.teacher1,
      students: {
        STU_B1: { ...stuB1, pin: '6184' },
      },
    },
  }, null, 2));
}

try {
  if (isCleanup) await cleanup();
  else await seed();
} catch (err) {
  console.error('FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
}
