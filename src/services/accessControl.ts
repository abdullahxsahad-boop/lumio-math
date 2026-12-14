import {
  AcademicYear,
  Classroom,
  Exercise,
  GradeLevel,
  Lesson,
  StudentRecord,
  TeacherRecord,
  UserProfile,
} from '../types';
import { isValidNumericFormat, normalizeNumericInput } from '../utils/mathChecker';
import { getTeacherAssignmentForYear } from './gradeClassroomService';

export function validateExercisePayload(
  exercise: Omit<Exercise, 'id' | 'lessonId'>
): AccessValidationResult {
  if (!exercise.questionText.trim()) {
    return { allowed: false, reason: 'กรุณากรอกข้อความคำถาม' };
  }
  if (!Number.isFinite(exercise.points) || exercise.points <= 0) {
    return { allowed: false, reason: 'คะแนนของคำถามต้องมากกว่า 0' };
  }
  if (exercise.type === 'multiple_choice') {
    const opts = (exercise.options ?? []).map((o) => o.trim()).filter(Boolean);
    if (opts.length < 2) {
      return { allowed: false, reason: 'คำถามปรนัยต้องมีตัวเลือกอย่างน้อย 2 ตัวเลือก' };
    }
    if (!opts.includes(exercise.correctAnswer.trim())) {
      return { allowed: false, reason: 'เฉลยที่ถูกต้องต้องตรงกับหนึ่งในตัวเลือก' };
    }
  } else {
    const normalized = normalizeNumericInput(exercise.correctAnswer);
    if (!isValidNumericFormat(normalized)) {
      return { allowed: false, reason: 'เฉลยของคำถามแบบกรอกตัวเลขต้องเป็นตัวเลขที่ถูกต้อง' };
    }
    if (exercise.tolerance !== undefined && (!Number.isFinite(exercise.tolerance) || exercise.tolerance < 0)) {
      return { allowed: false, reason: 'ค่าคลาดเคลื่อน (+/-) ต้องไม่ติดลบ' };
    }
  }
  return { allowed: true };
}

export function canManageLessonExercises(params: {
  actorProfile: UserProfile;
  teacher?: TeacherRecord | null;
  lesson: Lesson;
  academicYears: AcademicYear[];
}): AccessValidationResult {
  const { actorProfile, teacher, lesson, academicYears } = params;
  if (actorProfile.role === 'student') {
    return { allowed: false, reason: 'นักเรียนไม่มีสิทธิ์จัดการคำถาม' };
  }
  const year = academicYears.find((y) => y.id === lesson.academicYearId);
  if (year?.status === 'archived') {
    return { allowed: false, reason: 'ปีการศึกษานี้ถูก Archive แล้ว ไม่สามารถแก้ไขคำถามได้' };
  }
  if (actorProfile.role === 'teacher') {
    if (!teacher) {
      return { allowed: false, reason: 'ไม่พบข้อมูลสิทธิ์ครูผู้สอน' };
    }
    const assign = getTeacherAssignmentForYear(teacher, lesson.academicYearId);
    if (!assign.assignedGradeIds.includes(lesson.gradeId)) {
      return { allowed: false, reason: 'ไม่มีสิทธิ์จัดการคำถามในบทเรียนนอกระดับชั้นหรือปีการศึกษาที่รับผิดชอบ' };
    }
  }
  return { allowed: true };
}

export interface AccessValidationResult {
  allowed: boolean;
  reason?: string;
}

/**
 * ตรวจสอบสิทธิ์การเข้าถึงบทเรียนของนักเรียน (บังคับใช้ทั้งระดับ Service และ UI)
 */
export function canStudentAccessLesson(
  student: StudentRecord,
  lesson: Lesson
): AccessValidationResult {
  if (student.status !== 'active') {
    return { allowed: false, reason: 'บัญชีนักเรียนไม่ได้อยู่ในสถานะใช้งาน' };
  }
  if (lesson.status !== 'published') {
    return { allowed: false, reason: 'บทเรียนนี้ยังไม่เผยแพร่' };
  }
  if (lesson.schoolId !== student.schoolId) {
    return { allowed: false, reason: 'ไม่สามารถเข้าถึงบทเรียนข้ามโรงเรียนได้' };
  }
  if (lesson.academicYearId !== student.academicYearId) {
    return { allowed: false, reason: 'บทเรียนนี้ไม่อยู่ในปีการศึกษาปัจจุบันของคุณ' };
  }
  if (lesson.gradeId !== student.gradeId) {
    return { allowed: false, reason: 'บทเรียนนี้จำกัดไว้สำหรับระดับชั้นอื่น' };
  }
  if (lesson.publishToAllClassroomsInGrade) {
    return { allowed: true };
  }
  if (lesson.targetClassroomIds.includes(student.classroomId)) {
    return { allowed: true };
  }
  return { allowed: false, reason: 'บทเรียนนี้ไม่ได้เผยแพร่สำหรับห้องเรียนของคุณ' };
}

/**
 * ตรวจสอบสิทธิ์การสร้าง/แก้ไขบทเรียนและห้องเป้าหมายของครูหรือ Admin
 */
export function validateLessonWriteAccess(params: {
  actorProfile: UserProfile;
  teacher?: TeacherRecord | null;
  schoolId: string;
  gradeId: string;
  academicYearId: string;
  publishToAllClassroomsInGrade: boolean;
  targetClassroomIds: string[];
  allClassrooms: Classroom[];
  allGrades: GradeLevel[];
  allAcademicYears: AcademicYear[];
}): AccessValidationResult {
  const {
    actorProfile,
    teacher,
    schoolId,
    gradeId,
    academicYearId,
    publishToAllClassroomsInGrade,
    targetClassroomIds,
    allClassrooms,
    allGrades,
    allAcademicYears,
  } = params;

  if (actorProfile.role === 'student') {
    return { allowed: false, reason: 'นักเรียนไม่มีสิทธิ์สร้างหรือแก้ไขบทเรียน' };
  }

  if (actorProfile.role === 'teacher') {
    if (!teacher) {
      return { allowed: false, reason: 'ไม่พบข้อมูลสิทธิ์ครูผู้สอน' };
    }

    const grade = allGrades.find((g) => g.id === gradeId);
    if (!grade || grade.schoolId !== schoolId) {
      return { allowed: false, reason: 'ไม่พบระดับชั้นที่อยู่ภายในโรงเรียนของคุณ' };
    }
    if (grade.academicYearId !== academicYearId) {
      return { allowed: false, reason: 'ระดับชั้นที่เลือกไม่ได้อยู่ในปีการศึกษาเดียวกัน' };
    }
    if (!grade.isActive) {
      return { allowed: false, reason: 'ระดับชั้นนี้ถูกปิดใช้งานแล้ว จึงไม่สามารถสร้างบทเรียนได้' };
    }

    const academicYear = allAcademicYears.find((y) => y.id === academicYearId);
    if (!academicYear || academicYear.schoolId !== schoolId) {
      return { allowed: false, reason: 'ปีการศึกษาที่ส่งมาไม่อยู่ในโรงเรียนของคุณ' };
    }
    if (academicYear.status === 'archived') {
      return { allowed: false, reason: 'ปีการศึกษานี้ถูก Archive แล้ว ไม่สามารถเพิ่มหรือแก้ไขบทเรียนได้' };
    }

    const yearAssignment = getTeacherAssignmentForYear(teacher, academicYearId);

    if (publishToAllClassroomsInGrade) {
      const matchingRooms = allClassrooms.filter(
        (c) =>
          c.isActive &&
          c.schoolId === schoolId &&
          c.gradeId === gradeId &&
          c.academicYearId === academicYearId
      );
      if (matchingRooms.length === 0) {
        return { allowed: false, reason: 'ไม่พบห้องเรียนที่ใช้งานได้ในระดับชั้นและปีการศึกษานี้' };
      }
    }
    if (!yearAssignment.assignedGradeIds.includes(gradeId)) {
      return {
        allowed: false,
        reason: 'คุณไม่ได้รับมอบหมายให้สอนระดับชั้นนี้ในปีการศึกษาที่เลือก',
      };
    }
  }

  if (!publishToAllClassroomsInGrade) {
    if (targetClassroomIds.length === 0) {
      return {
        allowed: false,
        reason: 'กรุณาเลือกห้องเรียนเป้าหมายอย่างน้อย 1 ห้อง หรือเลือก "ทุกห้องในระดับชั้นนี้"',
      };
    }

    for (const clsId of targetClassroomIds) {
      const cls = allClassrooms.find((c) => c.id === clsId);
      if (!cls) {
        return { allowed: false, reason: 'พบห้องเรียนเป้าหมายที่ไม่ถูกต้องในระบบ' };
      }
      if (cls.gradeId !== gradeId || cls.academicYearId !== academicYearId) {
        return {
          allowed: false,
          reason: `ห้อง ${cls.roomName} ไม่ได้อยู่ในระดับชั้นหรือปีการศึกษาที่เลือก`,
        };
      }
      if (
        actorProfile.role === 'teacher' &&
        teacher &&
        !getTeacherAssignmentForYear(teacher, academicYearId).assignedClassroomIds.includes(cls.id)
      ) {
        return {
          allowed: false,
          reason: `คุณไม่ได้รับมอบหมายให้สอนห้อง ${cls.roomName} ในปีการศึกษานี้`,
        };
      }
    }
  }

  return { allowed: true };
}
