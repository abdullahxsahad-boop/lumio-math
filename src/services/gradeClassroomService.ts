import {
  Classroom,
  GradeCategory,
  GradeLevel,
  StudentEnrollment,
  StudentRecord,
  TeacherAssignment,
  TeacherRecord,
} from '../types';

const CATEGORY_SEARCH_ALIASES: Record<GradeCategory, string[]> = {
  kindergarten: ['อนุบาล', 'อ.', 'kindergarten'],
  primary: ['ประถม', 'ประถมศึกษา', 'ประถมศึกษาปีที่', 'ป.', 'primary'],
  secondary: ['มัธยม', 'มัธยมศึกษา', 'มัธยมศึกษาปีที่', 'ม.', 'secondary'],
};

const CATEGORY_SHORT_PREFIX: Record<GradeCategory, string> = {
  kindergarten: 'อ',
  primary: 'ป',
  secondary: 'ม',
};

/**
 * Normalize a grade/classroom search string so many typing styles match:
 * "ป6", "ป.6", "ป 6", "ประถมศึกษาปีที่ 6", "ประถม6", "ป.6/1", "ป6ห้อง1" → "ป6"/"ป6/1"
 */
export function normalizeGradeSearch(value: string): string {
  return value
    .toLowerCase()
    .replaceAll('ประถมศึกษาปีที่', 'ป')
    .replaceAll('ประถมศึกษา', 'ป')
    .replaceAll('ประถม', 'ป')
    .replaceAll('มัธยมศึกษาปีที่', 'ม')
    .replaceAll('มัธยมศึกษา', 'ม')
    .replaceAll('มัธยม', 'ม')
    .replaceAll('อนุบาล', 'อ')
    .replaceAll('ห้อง', '')
    .replace(/[\s._-]+/g, '');
}

/**
 * ค้นหาระดับชั้นและห้องเรียนในปึการศึกษาปัจจุบัน (รองรับ "ป6", "ป.6", "ประถมศึกษาปีที่ 6", "6", "ป.6/1", "MATH-P6A")
 * คืนผลว่างเมื่อ query ว่าง — หน้า UI ควรแสดงผลลัพธ์หลังผู้ใช้พิมพ์เท่านั้น
 */
export function searchGradesAndClassrooms(params: {
  grades: GradeLevel[];
  classrooms: Classroom[];
  academicYearId: string;
  query: string;
}): { matchedGrades: GradeLevel[]; matchedClassrooms: Classroom[] } {
  const { grades, classrooms, academicYearId, query } = params;
  const activeGrades = grades
    .filter((g) => g.isActive && g.academicYearId === academicYearId)
    .slice()
    .sort((a, b) => a.orderIndex - b.orderIndex || a.name.localeCompare(b.name, 'th'));

  const activeClassrooms = classrooms.filter(
    (c) => c.isActive && c.academicYearId === academicYearId
  );

  const q = normalizeGradeSearch(query);
  if (!q) {
    return { matchedGrades: [], matchedClassrooms: [] };
  }

  const matchedGrades = activeGrades.filter((g) => {
    const numMatch = g.name.match(/(\d+)/)?.[1] ?? '';
    const short = CATEGORY_SHORT_PREFIX[g.category];
    const aliases = CATEGORY_SEARCH_ALIASES[g.category] ?? [];
    const candidates = [
      normalizeGradeSearch(g.name),
      normalizeGradeSearch(`${short}${numMatch}`),
      normalizeGradeSearch(g.category),
      ...aliases.map((a) => normalizeGradeSearch(`${a}${numMatch}`)),
      ...aliases.map((a) => normalizeGradeSearch(a)),
    ];

    return (
      (numMatch !== '' && q === numMatch) ||
      candidates.some((cand) => cand !== '' && (cand.includes(q) || (cand.length >= 2 && q.includes(cand))))
    );
  });

  const gradeById = new Map(activeGrades.map((g) => [g.id, g]));
  const matchedClassrooms = activeClassrooms.filter((c) => {
    const grade = gradeById.get(c.gradeId);
    const gradeNum = grade?.name.match(/(\d+)/)?.[1] ?? '';
    const short = grade ? CATEGORY_SHORT_PREFIX[grade.category] : '';
    const candidates = [
      normalizeGradeSearch(c.roomName),
      normalizeGradeSearch(c.joinCode),
      grade ? normalizeGradeSearch(`${short}${gradeNum}/${c.roomNumber}`) : '',
      grade ? normalizeGradeSearch(`${short}${gradeNum}${c.roomNumber}`) : '',
      grade ? normalizeGradeSearch(grade.name) : '',
    ];
    return candidates.some((cand) => cand !== '' && cand.includes(q));
  });

  return { matchedGrades, matchedClassrooms };
}

/**
 * กรองรายชื่อนักเรียนในห้องเรียนที่เลือกตามคำค้นหา (รหัสนักเรียน, ชื่อ, นามสกุล, ชื่อ+นามสกุล)
 * ตรวจสอบความสัมพันธ์กับ student_enrollments และ Academic Year Context ปัจจุบัน
 */
export function filterClassroomStudents(params: {
  students: StudentRecord[];
  enrollments: StudentEnrollment[];
  academicYearId: string;
  classroom: Classroom | undefined;
  query: string;
}): StudentRecord[] {
  const { students, enrollments, academicYearId, classroom, query } = params;
  if (!classroom || !academicYearId) return [];
  if (classroom.academicYearId !== academicYearId) return [];

  const q = query.trim().toLowerCase();
  if (!q) return [];

  const enrolledStudentIds = new Set(
    enrollments
      .filter(
        (e) =>
          e.academicYearId === academicYearId &&
          e.classroomId === classroom.id &&
          e.status === 'active'
      )
      .map((e) => e.studentId)
  );

  return students.filter((s) => {
    if (s.status !== 'active') return false;
    if (!enrolledStudentIds.has(s.id)) return false;
    const fullName = `${s.firstName} ${s.lastName}`.toLowerCase();
    const formatted = `[${s.studentCode}] ${s.firstName} ${s.lastName}`.toLowerCase();
    return (
      s.studentCode.toLowerCase().includes(q) ||
      s.firstName.toLowerCase().includes(q) ||
      s.lastName.toLowerCase().includes(q) ||
      fullName.includes(q) ||
      formatted.includes(q)
    );
  });
}

/**
 * กรองระดับชั้นตามปีการศึกษาและประเภท (อนุบาล / ประถม / มัธยม) และเรียงลำดับตาม orderIndex
 */
export function filterGradesByCategory(
  grades: GradeLevel[],
  category: GradeCategory,
  academicYearId?: string
): GradeLevel[] {
  return grades
    .filter(
      (g) =>
        g.category === category &&
        (academicYearId ? g.academicYearId === academicYearId : true)
    )
    .slice()
    .sort((a, b) => a.orderIndex - b.orderIndex || a.name.localeCompare(b.name, 'th'));
}

/**
 * ดึงสิทธิ์การสอนของครูเฉพาะปีการศึกษาที่กำหนด (แยกแต่ละปีออกจากกัน)
 */
export function getTeacherAssignmentForYear(
  teacher: TeacherRecord,
  academicYearId: string
): TeacherAssignment {
  if (teacher.assignmentsByYear) {
    return (
      teacher.assignmentsByYear[academicYearId] ?? {
        academicYearId,
        assignedGradeIds: [],
        assignedClassroomIds: [],
      }
    );
  }
  return {
    academicYearId,
    assignedGradeIds: teacher.assignedGradeIds,
    assignedClassroomIds: teacher.assignedClassroomIds,
  };
}

/**
 * คำนวณ orderIndex เพื่อให้ระดับชั้นเรียงตามลำดับธรรมชาติ (อ.1-3, ป.1-6, ม.1-6)
 */
export function computeGradeOrderIndex(
  name: string,
  category: GradeCategory,
  fallbackCount: number
): number {
  const numMatch = name.match(/(\d+)/);
  const num = numMatch ? Number(numMatch[1]) : fallbackCount + 1;
  const base = category === 'kindergarten' ? 0 : category === 'primary' ? 10 : 20;
  return base + num;
}

/**
 * ตรวจสอบห้องเรียนซ้ำตามเงื่อนไข schoolId + academicYearId + gradeId + roomNumber
 */
export function findDuplicateClassroom(
  classrooms: Classroom[],
  params: {
    schoolId: string;
    academicYearId: string;
    gradeId: string;
    roomNumber: number;
    excludeClassroomId?: string;
  }
): Classroom | undefined {
  return classrooms.find(
    (c) =>
      c.id !== params.excludeClassroomId &&
      c.schoolId === params.schoolId &&
      c.academicYearId === params.academicYearId &&
      c.gradeId === params.gradeId &&
      c.roomNumber === params.roomNumber
  );
}

/**
 * ตรวจสอบรหัสเข้าห้องเรียนซ้ำ (Case-insensitive)
 */
export function findDuplicateJoinCode(
  classrooms: Classroom[],
  joinCode: string,
  excludeClassroomId?: string
): Classroom | undefined {
  const normalized = joinCode.trim().toUpperCase();
  if (!normalized) return undefined;
  return classrooms.find(
    (c) => c.id !== excludeClassroomId && c.joinCode.trim().toUpperCase() === normalized
  );
}
