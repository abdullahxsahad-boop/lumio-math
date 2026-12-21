// Simulate a full school in the local Excel database:
// 130 students from Kindergarten (อ.1) to Secondary 6 (ม.6), 1 classroom per level.
// WARNING: this REPLACES the whole database in data/lumio.xlsx with simulated
// data. Back up data/lumio.xlsx first if it holds anything real.
// Prerequisite: the Excel server is running (npm run excel-server).
// Usage: node server/simulateData.mjs   (API base override: LUMIO_API_BASE=http://127.0.0.1:5173)
const BASE = process.env.LUMIO_API_BASE || 'http://127.0.0.1:3001';

// Same demo hash as src/utils/pinHash.ts so simulated students can log in
// with PIN 1234 in local/demo mode.
function hashPin(pin) {
  const salted = `lumio_salt_v1:${pin.trim()}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `h_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}
const DEMO_PIN_HASH = hashPin('1234');

const LEVELS = [
  { name: 'อ.1', code: 'K1', category: 'kindergarten', count: 7 },
  { name: 'อ.2', code: 'K2', category: 'kindergarten', count: 8 },
  { name: 'อ.3', code: 'K3', category: 'kindergarten', count: 8 },
  { name: 'ป.1', code: 'P1', category: 'primary', count: 10 },
  { name: 'ป.2', code: 'P2', category: 'primary', count: 10 },
  { name: 'ป.3', code: 'P3', category: 'primary', count: 11 },
  { name: 'ป.4', code: 'P4', category: 'primary', count: 11 },
  { name: 'ป.5', code: 'P5', category: 'primary', count: 12 },
  { name: 'ป.6', code: 'P6', category: 'primary', count: 12 },
  { name: 'ม.1', code: 'M1', category: 'secondary', count: 9 },
  { name: 'ม.2', code: 'M2', category: 'secondary', count: 9 },
  { name: 'ม.3', code: 'M3', category: 'secondary', count: 8 },
  { name: 'ม.4', code: 'M4', category: 'secondary', count: 5 },
  { name: 'ม.5', code: 'M5', category: 'secondary', count: 5 },
  { name: 'ม.6', code: 'M6', category: 'secondary', count: 5 },
];
const TOTAL = LEVELS.reduce((s, l) => s + l.count, 0);
if (TOTAL !== 130) throw new Error(`LEVELS total ${TOTAL} != 130`);

const BOYS = ['ภูมิใจ', 'ธนกร', 'ภาคิน', 'ณัฐกฤต', 'ธีรภัทร', 'กิตติ', 'พงศกร', 'อนุชา', 'ชินวัฒน์', 'วรากร', 'ศุภชัย', 'ธนวัฒน์', 'ปกรณ์', 'รชตะ', 'อิทธิกร'];
const GIRLS = ['กานดา', 'ใบบัว', 'มินตรา', 'ณิชา', 'พิมพ์ชนก', 'ชญาดา', 'พรทิพย์', 'สุวนันท์', 'อริสรา', 'ภัทรานิษฐ์', 'ชนิกานต์', 'ณัฐริกา', 'ศิริลักษณ์', 'วรรณวิสา', 'กมลชนก'];
const LASTS = ['ใจดี', 'สุขใจ', 'รักเรียน', 'เก่งคณิต', 'ใจใส', 'สุขสันต์', 'มั่นคง', 'เจริญสุข', 'วงศ์สุวรรณ', 'ทองสุข', 'พูนสุข', 'ศรีสุข', 'บุญมี', 'รุ่งเรือง', 'ชัยชนะ'];
const FIRSTS = BOYS.flatMap((b, i) => [b, GIRLS[i]]); // alternate gender by index

const res = await fetch(`${BASE}/api/data`);
if (!res.ok) throw new Error(`GET /api/data -> ${res.status} (is excel-server running?)`);
const { db: current } = await res.json();
if (!current) throw new Error('Excel database is empty — open the app once first so it seeds, then re-run.');

const school = current.school;
const yearId = school.currentAcademicYearId || current.academicYears.find((y) => y.isActive)?.id || current.academicYears[0]?.id;
const schoolId = school.id;

// Grades: reuse current-year grade ids by name/level when present.
const grades = LEVELS.map((lv, idx) => {
  const existing = (current.grades || []).find((g) => g.academicYearId === yearId && g.name === lv.name);
  return {
    id: existing?.id || `grd-sim-${lv.code.toLowerCase()}`,
    schoolId, academicYearId: yearId, name: lv.name, category: lv.category,
    orderIndex: idx + 1, isActive: true,
  };
});
const gradeByName = Object.fromEntries(grades.map((g) => [g.name, g]));

// Classrooms: 1 per level, reuse the existing room for the grade when present.
const classrooms = LEVELS.map((lv) => {
  const grade = gradeByName[lv.name];
  const existing = (current.classrooms || []).find((c) => c.gradeId === grade.id && c.academicYearId === yearId);
  return {
    id: existing?.id || `cls-sim-${lv.code.toLowerCase()}-1`,
    schoolId, academicYearId: yearId, gradeId: grade.id,
    roomNumber: 1, roomName: `${lv.name}/1`,
    joinCode: existing?.joinCode || `SIM-${lv.code}A`, isActive: true,
  };
});
const roomByGrade = Object.fromEntries(classrooms.map((c) => [c.gradeId, c]));

// Teachers: one per category, reusing existing teacher profiles where possible.
const existingTeacherUsers = (current.users || []).filter((u) => u.role === 'teacher');
const categories = ['kindergarten', 'primary', 'secondary'];
const teacherProfileByCat = {};
const teachers = categories.map((cat, i) => {
  const profile = existingTeacherUsers[i] || {
    id: `prof-sim-tch-${cat}`, schoolId, role: 'teacher',
    fullName: cat === 'kindergarten' ? 'ครูอนุบาล (จำลอง)' : cat === 'primary' ? 'ครูประถม (จำลอง)' : 'ครูมัธยม (จำลอง)',
  };
  teacherProfileByCat[cat] = profile;
  const gradeIds = grades.filter((g) => g.category === cat).map((g) => g.id);
  const roomIds = classrooms.filter((c) => gradeIds.includes(c.gradeId)).map((c) => c.id);
  const existingRow = (current.teachers || []).find((t) => t.profileId === profile.id);
  return {
    id: existingRow?.id || `tch-sim-${cat}`,
    profileId: profile.id, schoolId, fullName: profile.fullName,
    assignedGradeIds: gradeIds, assignedClassroomIds: roomIds,
    assignmentsByYear: { [yearId]: { academicYearId: yearId, assignedGradeIds: gradeIds, assignedClassroomIds: roomIds } },
  };
});
const adminUser = (current.users || []).find((u) => u.role === 'admin')
  || { id: 'prof-adm-1', schoolId, role: 'admin', fullName: 'ผู้ดูแลระบบโรงเรียน' };

// Lessons: clone up to 2 templates per category for every level.
const catByCurrentGrade = Object.fromEntries((current.grades || []).map((g) => [g.id, g.category]));
const templatesByCat = Object.fromEntries(categories.map((cat) => [
  cat,
  (current.lessons || []).filter((l) => catByCurrentGrade[l.gradeId] === cat),
]));
for (const [cat, list] of Object.entries(templatesByCat)) {
  if (!list.length && current.lessons?.length) templatesByCat[cat] = current.lessons;
}
const lessons = [];
const firstLessonByGrade = {};
for (const lv of LEVELS) {
  const grade = gradeByName[lv.name];
  const templates = (templatesByCat[lv.category] || []).slice(0, 2);
  templates.forEach((tpl, n) => {
    const id = `sim-les-${lv.code.toLowerCase()}-${n + 1}`;
    const cloned = structuredClone(tpl);
    cloned.id = id;
    cloned.schoolId = schoolId;
    cloned.academicYearId = yearId;
    cloned.gradeId = grade.id;
    cloned.gradeLabel = lv.name;
    cloned.publishToAllClassroomsInGrade = true;
    cloned.targetClassroomIds = [];
    cloned.status = 'published';
    cloned.createdByProfileId = teacherProfileByCat[lv.category].id;
    cloned.exercises = (tpl.exercises || []).map((ex) => ({
      ...ex, id: `${ex.id}-${lv.code.toLowerCase()}`, lessonId: id,
    }));
    if (!cloned.explanationPolicy) cloned.explanationPolicy = tpl.showExplanations === false ? 'hidden' : 'answer_and_explanation';
    cloned.showExplanations = cloned.explanationPolicy !== 'hidden';
    lessons.push(cloned);
    if (!firstLessonByGrade[grade.id]) firstLessonByGrade[grade.id] = cloned;
  });
}

// Students + enrollments + sample scores/attempts.
const users = [adminUser, ...teachers.map((t) => {
  const u = (current.users || []).find((x) => x.id === t.profileId);
  return u || { id: t.profileId, schoolId, role: 'teacher', fullName: t.fullName };
})];
const students = [];
const studentEnrollments = [];
const quizAttempts = [];
const scores = [];
let n = 0;
for (const lv of LEVELS) {
  const grade = gradeByName[lv.name];
  const room = roomByGrade[grade.id];
  for (let k = 0; k < lv.count; k++) {
    n += 1;
    const isBoy = n % 2 === 1;
    const firstName = FIRSTS[(n - 1) % FIRSTS.length];
    const lastName = LASTS[Math.floor((n - 1) / FIRSTS.length) % LASTS.length];
    const profileId = `prof-sim-stu-${n}`;
    const studentId = `stu-sim-${n}`;
    users.push({
      id: profileId, schoolId, role: 'student',
      fullName: `${isBoy ? 'ด.ช.' : 'ด.ญ.'} ${firstName} ${lastName}`,
    });

    // ~1 in 3 students has one submitted attempt on their level's first lesson.
    let totalScore = 0;
    const lesson = firstLessonByGrade[grade.id];
    if (lesson && n % 3 === 0) {
      const gradedAnswers = lesson.exercises.map((ex, idx) => {
        const correct = (n + idx) % 4 !== 0;
        return {
          questionId: ex.id,
          rawAnswer: correct ? ex.correctAnswer : '—',
          normalizedAnswer: correct ? ex.correctAnswer : '—',
          isCorrect: correct,
          earnedPoints: correct ? ex.points : 0,
          correctAnswer: ex.correctAnswer,
          explanation: ex.explanation,
        };
      });
      const maxScore = lesson.exercises.reduce((s, e) => s + e.points, 0);
      const score = gradedAnswers.reduce((s, a) => s + a.earnedPoints, 0);
      const correctCount = gradedAnswers.filter((a) => a.isCorrect).length;
      quizAttempts.push({
        id: `att-sim-${n}`, studentId, lessonId: lesson.id, academicYearId: yearId,
        status: 'submitted',
        startedAt: '2026-06-01T08:00:00.000Z', submittedAt: '2026-06-01T08:20:00.000Z',
        currentQuestionIndex: 0,
        draftAnswers: Object.fromEntries(gradedAnswers.map((a) => [a.questionId, a.rawAnswer])),
        gradedAnswers, score, maxScore,
        percentage: maxScore > 0 ? Math.round((score * 100) / maxScore) : 0,
        correctCount, wrongCount: gradedAnswers.length - correctCount, unansweredCount: 0,
      });
      scores.push({
        studentId, lessonId: lesson.id, academicYearId: yearId,
        bestScore: score, maxScore, attemptsCount: 1, lastSubmittedAt: '2026-06-01T08:20:00.000Z',
      });
      totalScore = score;
    }

    students.push({
      id: studentId, profileId, schoolId, academicYearId: yearId,
      gradeId: grade.id, classroomId: room.id,
      studentCode: String(69000 + n),
      firstName, lastName, nickname: firstName,
      status: 'active', pinHash: DEMO_PIN_HASH, totalScore,
    });
    studentEnrollments.push({
      id: `enr-sim-${n}`, studentId, schoolId, academicYearId: yearId,
      gradeId: grade.id, classroomId: room.id, status: 'active',
      enrolledAt: '2026-05-15T08:00:00.000Z',
    });
  }
}

const simulated = {
  ...current,
  school,
  academicYears: current.academicYears,
  grades, classrooms, users, students, studentEnrollments, teachers, lessons,
  quizAttempts, scores,
};

const put = await fetch(`${BASE}/api/data`, {
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ db: simulated }),
});
if (!put.ok) throw new Error(`PUT /api/data -> ${put.status} ${await put.text()}`);

console.log(`Simulated ${students.length} students across ${LEVELS.length} levels (${yearId}):`);
for (const lv of LEVELS) console.log(`  ${lv.name}/1  ${lv.count} students  joinCode=${roomByGrade[gradeByName[lv.name].id].joinCode}`);
console.log(`Teachers: ${teachers.length} | Lessons: ${lessons.length} | Attempts: ${quizAttempts.length} | Scores: ${scores.length}`);
console.log('Demo PIN for every simulated student: 1234');
