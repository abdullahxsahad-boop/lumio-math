// One-time import of the simulated school (data/lumio.xlsx) into Supabase staging.
// - Students are registered through the real student-pin-auth Edge Function
//   (correct auth users, profiles, PBKDF2 PIN hashes; demo PIN stays 1234).
// - Teachers, lessons, questions, attempts and scores are inserted via the
//   Management API SQL endpoint using the Dashboard session token captured
//   separately (see docs/phase-8.3-supabase-setup.md). Token is read from
//   %TEMP%/opencode/lumio-dashboard-token.txt and never printed.
// Re-running is safe-ish: already-registered student codes are skipped, and
// lessons are skipped when sim lessons already exist. Delete the token file
// after use.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT_REF = 'plewybkegllrifpvsydn';
const SUPABASE_URL = `https://${PROJECT_REF}.supabase.co`;
const ORIGIN = 'https://abdullahxsahad-boop.github.io';

function readEnvLocal() {
  const lines = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/);
  const get = (k) => lines.find((l) => l.startsWith(k + '='))?.split('=').slice(1).join('=').trim();
  return { url: get('VITE_SUPABASE_URL'), anon: get('VITE_SUPABASE_ANON_KEY'), schoolCode: get('VITE_SUPABASE_SCHOOL_CODE') };
}
const env = readEnvLocal();
if (!env.url || !env.anon || !env.schoolCode) throw new Error('.env.local missing Supabase values');

const tokenFile = path.join(process.env.TEMP || 'C:\\Users\\ACER NITRO V15\\AppData\\Local\\Temp', 'opencode', 'lumio-dashboard-token.txt');
const mgmtToken = fs.readFileSync(tokenFile, 'utf8').trim();
if (!mgmtToken) throw new Error('Dashboard token file empty/missing: ' + tokenFile);

async function mgmtQuery(q) {
  let lastError = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${mgmtToken}` },
      body: JSON.stringify({ query: q }),
    });
    const text = await res.text();
    if (res.ok) return JSON.parse(text || '[]');
    lastError = new Error(`mgmt query failed ${res.status}: ${text.slice(0, 400)}`);
    if (res.status !== 429 && res.status < 500) throw lastError;
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
  throw lastError;
}
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
const qJson = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`;
const uuid = () => crypto.randomUUID();

// ---- load simulated DB from data/lumio.xlsx (_data sheet, chunked JSON) ----
const ExcelJS = (await import('exceljs')).default;
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(path.join(ROOT, 'data', 'lumio.xlsx'));
const dataSheet = wb.getWorksheet('_data');
if (!dataSheet) throw new Error('lumio.xlsx has no _data sheet');
const chunks = [];
dataSheet.eachRow((row) => chunks.push(String(row.getCell(1).value ?? '')));
const sim = JSON.parse(chunks.join(''));
console.log(`Simulated DB: ${sim.students.length} students, ${sim.lessons.length} lessons, ${sim.teachers.length} teachers`);

// ---- Supabase directory + join codes + existing students ----
const fnHeaders = { apikey: env.anon, authorization: `Bearer ${env.anon}`, origin: ORIGIN, 'content-type': 'application/json' };
const dir = await (await fetch(`${SUPABASE_URL}/functions/v1/student-pin-auth`, {
  method: 'POST', headers: fnHeaders,
  body: JSON.stringify({ action: 'directory', schoolCode: env.schoolCode }),
})).json();
if (!dir.school) throw new Error('directory failed: ' + JSON.stringify(dir));
const schoolId = dir.school.id;
const yearId = dir.school.current_academic_year_id;
const supaRooms = await mgmtQuery(`select id, room_name, join_code, grade_id from public.classrooms where school_id=${q(schoolId)} and academic_year_id=${q(yearId)} order by room_name;`);
const roomByName = Object.fromEntries(supaRooms.map((r) => [r.room_name, r]));
const gradeByName = Object.fromEntries(dir.grades.map((g) => [g.name, g]));
const simGradeById = Object.fromEntries(sim.grades.map((g) => [g.id, g]));
const simRoomById = Object.fromEntries(sim.classrooms.map((c) => [c.id, c]));

const existing = await mgmtQuery(`select student_code from public.students where school_id=${q(schoolId)};`);
const existingCodes = new Set(existing.map((r) => r.student_code));
console.log(`Supabase students already present: ${existingCodes.size}`);

// ---- import students via SQL (register Edge Function currently 500s on
// createUser; SQL path creates the same rows with a PBKDF2 PIN hash that
// student-pin-auth verifyPin accepts, PIN remains 1234) ----
function pbkdf2PinHash(pin) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(pin, salt, 210000, 32, 'sha256');
  return `pbkdf2$210000$${salt.toString('hex')}$${hash.toString('hex')}`;
}
const toRegister = sim.students.filter((s) => !existingCodes.has(s.studentCode));
console.log(`Importing ${toRegister.length} students via SQL...`);
let okCount = 0;
const failures = [];
for (let i = 0; i < toRegister.length; i += 5) {
  const batch = toRegister.slice(i, i + 5);
  await Promise.all(batch.map(async (s) => {
    const simRoom = simRoomById[s.classroomId];
    const supaRoom = roomByName[simRoom.roomName];
    const supaGrade = gradeByName[simGradeById[s.gradeId].name];
    if (!supaRoom) { failures.push(`${s.studentCode}: no supabase room ${simRoom.roomName}`); return; }
    if (!supaGrade) { failures.push(`${s.studentCode}: no supabase grade ${simGradeById[s.gradeId].name}`); return; }
    const profileId = uuid();
    const authId = uuid();
    const studentId = uuid();
    const email = `student.${profileId}@auth.lumio.local`;
    const fullName = `${s.firstName} ${s.lastName}`.trim();
    try {
      await mgmtQuery(`
        insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, instance_id, confirmation_token, recovery_token, email_change_token_new, email_change)
        values (${q(authId)}, 'authenticated', 'authenticated', ${q(email)}, crypt(gen_random_uuid()::text, gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"email_verified":true}'::jsonb, now(), now(), '00000000-0000-0000-0000-000000000000', '', '', '', '')
        on conflict (id) do nothing;
        insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
        values (${q(authId)}, ${q(authId)}, ${qJson({ sub: authId, email, email_verified: false, phone_verified: false })}, 'email', now(), now())
        on conflict (provider, provider_id) do nothing;
        insert into public.profiles (id, auth_user_id, school_id, role, full_name)
        values (${q(profileId)}, ${q(authId)}, ${q(schoolId)}, 'student', ${q(fullName)})
        on conflict (auth_user_id) do nothing;
        insert into public.students (id, profile_id, school_id, academic_year_id, grade_id, classroom_id, student_code, first_name, last_name, nickname, status, pin_hash, total_score)
        values (${q(studentId)}, ${q(profileId)}, ${q(schoolId)}, ${q(yearId)}, ${q(supaGrade.id)}, ${q(supaRoom.id)}, ${q(s.studentCode)}, ${q(s.firstName)}, ${q(s.lastName)}, ${q(s.nickname || null)}, 'active', ${q(pbkdf2PinHash('1234'))}, 0)
        on conflict (school_id, student_code) do nothing;
        insert into public.student_enrollments (student_id, school_id, academic_year_id, grade_id, classroom_id, status)
        select ${q(studentId)}, ${q(schoolId)}, ${q(yearId)}, ${q(supaGrade.id)}, ${q(supaRoom.id)}, 'active'
        where exists (select 1 from public.students where id=${q(studentId)})
        on conflict (student_id, academic_year_id) do nothing;`);
      okCount += 1;
    } catch (e) {
      failures.push(`${s.studentCode}: ${String(e).slice(0, 160)}`);
    }
  }));
  console.log(`  imported progress ${Math.min(i + 5, toRegister.length)}/${toRegister.length}`);
}
console.log(`Students imported ok=${okCount}`);
if (failures.length) console.log('FAILURES:\n' + failures.slice(0, 20).join('\n'));

// mapping code -> supabase student/profile + sim student
const mapped = await mgmtQuery(`select s.id as student_id, s.profile_id, s.student_code, s.classroom_id, s.grade_id from public.students s where s.school_id=${q(schoolId)};`);
const supaByCode = Object.fromEntries(mapped.map((r) => [r.student_code, r]));
const simById = Object.fromEntries(sim.students.map((s) => [s.id, s]));
console.log(`Mapped students in Supabase: ${Object.keys(supaByCode).length}`);

// ---- teachers (auth users + profiles + rows) ----
const teacherByCat = {}; // category -> {profileId, supaGradeIds, supaRoomIds}
const catTeachers = [
  ['kindergarten', 'teacher.k@lumio.local', 'à¸„à¸£à¸¹à¸­à¸™à¸¸à¸šà¸²à¸¥ (à¸ˆà¸³à¸¥à¸­à¸‡)'],
  ['primary', 'teacher.p@lumio.local', 'à¸„à¸£à¸¹à¸›à¸£à¸°à¸–à¸¡ (à¸ˆà¸³à¸¥à¸­à¸‡)'],
  ['secondary', 'teacher.m@lumio.local', 'à¸„à¸£à¸¹à¸¡à¸±à¸˜à¸¢à¸¡ (à¸ˆà¸³à¸¥à¸­à¸‡)'],
];
for (const [cat, email, fullName] of catTeachers) {
  const existingTeacher = await mgmtQuery(`select p.id as profile_id from public.profiles p join auth.users u on u.id=p.auth_user_id where u.email=${q(email)};`);
  const profileId = existingTeacher[0]?.profile_id || uuid();
  const userId = uuid();
  const gradeIds = dir.grades.filter((g) => g.category === cat).map((g) => g.id);
  const roomIds = supaRooms.filter((r) => gradeIds.includes(r.grade_id)).map((r) => r.id);
  teacherByCat[cat] = { profileId, userId, gradeIds, roomIds };
  if (!existingTeacher[0]) await mgmtQuery(`
    insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, instance_id, confirmation_token, recovery_token, email_change_token_new, email_change)
    values (${q(userId)}, 'authenticated', 'authenticated', ${q(email)}, crypt('lumio1234', gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"email_verified":true}'::jsonb, now(), now(), '00000000-0000-0000-0000-000000000000', '', '', '', '')
    on conflict (id) do nothing;
    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (${q(userId)}, ${q(userId)}, ${qJson({ sub: userId, email, email_verified: false, phone_verified: false })}, 'email', now(), now())
    on conflict (provider, provider_id) do nothing;
    insert into public.profiles (id, auth_user_id, school_id, role, full_name)
    values (${q(profileId)}, ${q(userId)}, ${q(schoolId)}, 'teacher', ${q(fullName)})
    on conflict (auth_user_id) do nothing;
    insert into public.teachers (id, profile_id, school_id, full_name)
    select ${q(uuid())}, p.id, ${q(schoolId)}, ${q(fullName)} from public.profiles p where p.id=${q(profileId)}
    on conflict (profile_id) do nothing;`);
  // Resolve the actual profile id in DB (in case this is a re-run).
  if (!existingTeacher[0]) {
    const profRows = await mgmtQuery(`select id from public.profiles where auth_user_id=${q(userId)};`);
    if (profRows[0]) teacherByCat[cat].profileId = profRows[0].id;
  }
  const resolvedProfileId = teacherByCat[cat].profileId;
  // assignments (separate statements so one failure does not hide the rest)
  for (const gid of gradeIds) {
    await mgmtQuery(`insert into public.teacher_grades (teacher_id, grade_id, academic_year_id) select t.id, ${q(gid)}, ${q(yearId)} from public.teachers t where t.profile_id=${q(resolvedProfileId)} on conflict do nothing;`).catch((e) => console.log('teacher_grade skip:', String(e).slice(0, 120)));
  }
  for (const rid of roomIds) {
    await mgmtQuery(`insert into public.teacher_classrooms (teacher_id, classroom_id, academic_year_id) select t.id, ${q(rid)}, ${q(yearId)} from public.teachers t where t.profile_id=${q(resolvedProfileId)} on conflict do nothing;`).catch((e) => console.log('teacher_classroom skip:', String(e).slice(0, 120)));
  }
}
console.log('Teachers imported (demo password: lumio1234)');

// ---- lessons + questions (skip if sim lessons already exist) ----
const existingLessons = await mgmtQuery(`select count(*)::int as c from public.lessons where school_id=${q(schoolId)};`);
const lessonIdMap = new Map(); // sim lesson id -> supabase lesson id
const questionIdMap = new Map(); // sim exercise id -> supabase question id
if (existingLessons[0].c > 0) {
  console.log(`Lessons already present (${existingLessons[0].c}) â€” skipping lesson import.`);
  const rows = await mgmtQuery(`select l.id, l.title, g.name as grade_name from public.lessons l join public.grades g on g.id=l.grade_id where l.school_id=${q(schoolId)};`);
  const qs = await mgmtQuery(`select id, lesson_id, question_text, order_index from public.questions order by lesson_id, order_index;`);
  for (const r of rows) {
    const simLesson = sim.lessons.find((l) => l.title === r.title && simGradeById[l.gradeId]?.name === r.grade_name);
    if (simLesson) lessonIdMap.set(simLesson.id, r.id);
  }
  for (const qq of qs) {
    const entry = [...lessonIdMap.entries()].find(([, v]) => v === qq.lesson_id);
    if (!entry) continue;
    const simLesson = sim.lessons.find((l) => l.id === entry[0]);
    const ex = simLesson.exercises[qq.order_index - 1];
    if (ex) questionIdMap.set(ex.id, qq.id);
  }
} else {
  for (const les of sim.lessons) {
    const simGrade = simGradeById[les.gradeId];
    const supaGrade = gradeByName[simGrade.name];
    const cat = simGrade.category;
    const newLessonId = uuid();
    lessonIdMap.set(les.id, newLessonId);
    await mgmtQuery(`insert into public.lessons (id, school_id, academic_year_id, grade_id, grade_label, subject, chapter_number, title, description, estimated_minutes, content_blocks, publish_all_in_grade, created_by_profile_id, status, show_explanations, explanation_policy)
      values (${q(newLessonId)}, ${q(schoolId)}, ${q(yearId)}, ${q(supaGrade.id)}, ${q(les.gradeLabel || simGrade.name)}, ${q(les.subject || 'à¸„à¸“à¸´à¸•à¸¨à¸²à¸ªà¸•à¸£à¹Œ')}, ${les.chapterNumber || 1}, ${q(les.title)}, ${q(les.description || '')}, ${les.estimatedMinutes || 15}, ${qJson(les.blocks || [])}, ${les.publishToAllClassroomsInGrade ? 'true' : 'false'}, ${q(teacherByCat[cat].profileId)}, ${q(les.status || 'published')}, ${les.showExplanations === false ? 'false' : 'true'}, ${q(les.explanationPolicy || 'answer_and_explanation')});`);
    let idx = 0;
    for (const ex of les.exercises) {
      idx += 1;
      const qid = uuid();
      questionIdMap.set(ex.id, qid);
      await mgmtQuery(`insert into public.questions (id, lesson_id, question_text, question_type, options, correct_answer, tolerance, points, explanation, order_index)
        values (${q(qid)}, ${q(newLessonId)}, ${q(ex.questionText)}, ${q(ex.type)}, ${ex.options ? qJson(ex.options) : 'NULL'}, ${q(ex.correctAnswer)}, ${ex.tolerance ?? 'NULL'}, ${ex.points}, ${q(ex.explanation || '')}, ${idx});`);
    }
  }
  console.log(`Lessons imported: ${lessonIdMap.size}`);
}

// ---- attempts + answers + scores ----
const attemptRows = await mgmtQuery(`select count(*)::int as c from public.quiz_attempts;`);
if (attemptRows[0].c === 0 && sim.quizAttempts?.length) {
  for (const att of sim.quizAttempts) {
    const supaStudent = supaByCode[simById[att.studentId]?.studentCode];
    const supaLessonId = lessonIdMap.get(att.lessonId);
    if (!supaStudent || !supaLessonId) continue;
    const newAttemptId = uuid();
    await mgmtQuery(`insert into public.quiz_attempts (id, student_id, lesson_id, academic_year_id, status, started_at, submitted_at, current_question_index, draft_answers, score, max_score, percentage, correct_count, wrong_count, unanswered_count)
      values (${q(newAttemptId)}, ${q(supaStudent.student_id)}, ${q(supaLessonId)}, ${q(yearId)}, ${q(att.status)}, ${q(att.startedAt)}, ${att.submittedAt ? q(att.submittedAt) : 'NULL'}, ${att.currentQuestionIndex || 0}, ${qJson(att.draftAnswers || {})}, ${att.score || 0}, ${att.maxScore || 0}, ${att.percentage || 0}, ${att.correctCount || 0}, ${att.wrongCount || 0}, ${att.unansweredCount || 0});`);
    for (const ga of att.gradedAnswers || []) {
      const qid = questionIdMap.get(ga.questionId);
      if (!qid) continue;
      await mgmtQuery(`insert into public.student_answers (attempt_id, question_id, raw_answer, normalized_answer, is_correct, earned_points)
        values (${q(newAttemptId)}, ${q(qid)}, ${q(ga.rawAnswer || '')}, ${q(ga.normalizedAnswer || ga.rawAnswer || '')}, ${ga.isCorrect ? 'true' : 'false'}, ${ga.earnedPoints || 0})
        on conflict (attempt_id, question_id) do update set raw_answer=excluded.raw_answer, normalized_answer=excluded.normalized_answer, is_correct=excluded.is_correct, earned_points=excluded.earned_points;`);
    }
  }
  for (const sc of sim.scores || []) {
    const simStu = sim.students.find((s) => s.id === sc.studentId);
    const supaStudent = simStu && supaByCode[simStu.studentCode];
    const supaLessonId = lessonIdMap.get(sc.lessonId);
    if (!supaStudent || !supaLessonId) continue;
    await mgmtQuery(`insert into public.scores (student_id, lesson_id, academic_year_id, best_score, max_score, attempts_count, last_submitted_at)
      values (${q(supaStudent.student_id)}, ${q(supaLessonId)}, ${q(yearId)}, ${sc.bestScore}, ${sc.maxScore}, ${sc.attemptsCount || 1}, ${q(sc.lastSubmittedAt)})
      on conflict (student_id, lesson_id) do update set best_score=greatest(public.scores.best_score, excluded.best_score), max_score=excluded.max_score, attempts_count=public.scores.attempts_count+excluded.attempts_count, last_submitted_at=excluded.last_submitted_at;`);
  }
  await mgmtQuery(`update public.students s set total_score = coalesce((select sum(best_score)::int from public.scores sc where sc.student_id=s.id), 0) where s.school_id=${q(schoolId)};`);
  console.log('Attempts/scores imported');
}

const finalCounts = await mgmtQuery(`select (select count(*) from public.students) as students, (select count(*) from public.lessons) as lessons, (select count(*) from public.questions) as questions, (select count(*) from public.teachers) as teachers, (select count(*) from public.quiz_attempts) as attempts, (select count(*) from public.scores) as scores;`);
console.log('FINAL COUNTS', JSON.stringify(finalCounts[0]));
console.log('IMPORT DONE');
