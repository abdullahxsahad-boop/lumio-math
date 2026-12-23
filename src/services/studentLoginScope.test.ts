import { describe, expect, it } from 'vitest';
import { studentMatchesLoginScope, type StudentLoginScope } from '../../supabase/functions/_shared/studentLoginScope';

const validScope: StudentLoginScope = {
  schoolId: 'school-1',
  classroom: { id: 'room-p6', school_id: 'school-1', academic_year_id: 'year-2569', is_active: true },
  student: { school_id: 'school-1', academic_year_id: 'year-2569', classroom_id: 'room-p6', status: 'active' },
  enrollment: { school_id: 'school-1', academic_year_id: 'year-2569', classroom_id: 'room-p6', status: 'active' },
};

describe('studentMatchesLoginScope', () => {
  it('accepts an active student enrolled in the selected classroom and year', () => {
    expect(studentMatchesLoginScope(validScope)).toBe(true);
  });

  it('rejects a student whose PIN is valid but classroom differs from the selected classroom', () => {
    expect(studentMatchesLoginScope({
      ...validScope,
      student: { ...validScope.student!, classroom_id: 'room-p5' },
      enrollment: { ...validScope.enrollment!, classroom_id: 'room-p5' },
    })).toBe(false);
  });

  it('rejects inactive rooms, suspended students, and non-active enrollments', () => {
    expect(studentMatchesLoginScope({ ...validScope, classroom: { ...validScope.classroom!, is_active: false } })).toBe(false);
    expect(studentMatchesLoginScope({ ...validScope, student: { ...validScope.student!, status: 'suspended' } })).toBe(false);
    expect(studentMatchesLoginScope({ ...validScope, enrollment: { ...validScope.enrollment!, status: 'transferred' } })).toBe(false);
  });
});
