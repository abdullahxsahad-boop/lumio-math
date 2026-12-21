import { describe, expect, it } from 'vitest';
import { classroomJoinCodeMatches } from '../../supabase/functions/_shared/classroomJoinCode';

describe('classroomJoinCodeMatches', () => {
  it('accepts a matching code regardless of surrounding whitespace or case', () => {
    expect(classroomJoinCodeMatches(' math-p5a ', 'MATH-P5A')).toBe(true);
  });

  it('rejects empty, missing, non-string, and mismatched codes', () => {
    expect(classroomJoinCodeMatches('', 'MATH-P5A')).toBe(false);
    expect(classroomJoinCodeMatches(undefined, 'MATH-P5A')).toBe(false);
    expect(classroomJoinCodeMatches('1234', 1234)).toBe(false);
    expect(classroomJoinCodeMatches('OTHER', 'MATH-P5A')).toBe(false);
  });
});
