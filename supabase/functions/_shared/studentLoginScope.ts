export interface StudentLoginScope {
  schoolId: string;
  classroom: {
    id: string;
    school_id: string;
    academic_year_id: string;
    is_active: boolean;
  } | null;
  student: {
    school_id: string;
    academic_year_id: string;
    classroom_id: string;
    status: string;
  } | null;
  enrollment: {
    school_id: string;
    academic_year_id: string;
    classroom_id: string;
    status: string;
  } | null;
}

export function studentMatchesLoginScope(scope: StudentLoginScope): boolean {
  const { schoolId, classroom, student, enrollment } = scope;
  if (!classroom || !student || !enrollment) return false;

  return classroom.is_active &&
    classroom.school_id === schoolId &&
    student.school_id === schoolId &&
    student.academic_year_id === classroom.academic_year_id &&
    student.classroom_id === classroom.id &&
    student.status === 'active' &&
    enrollment.school_id === schoolId &&
    enrollment.academic_year_id === classroom.academic_year_id &&
    enrollment.classroom_id === classroom.id &&
    enrollment.status === 'active';
}
