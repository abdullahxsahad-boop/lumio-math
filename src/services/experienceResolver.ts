import {
  EducationLevel,
  GradeLevel,
  LearningExperience,
  Lesson,
  StudentRecord,
} from '../types';

export interface ResolvedStudentExperience {
  educationLevel: EducationLevel;
  learningExperience: LearningExperience;
  gradeName: string;
}

const EDUCATION_LEVEL_TO_EXPERIENCE: Record<EducationLevel, LearningExperience> = {
  kindergarten: 'kindergarten',
  primary: 'primary',
  secondary: 'secondary',
};

/**
 * Central Experience Resolver:
 * Determines the student's education_level & learning_experience strictly from their enrolled grade.
 * Includes safe fallback to 'primary' if grade metadata is incomplete.
 */
export function resolveStudentExperience(
  student: StudentRecord,
  grades: GradeLevel[]
): ResolvedStudentExperience {
  const enrolledGrade = grades.find((g) => g.id === student.gradeId);
  const educationLevel: EducationLevel = enrolledGrade?.category ?? 'primary';
  const learningExperience: LearningExperience =
    EDUCATION_LEVEL_TO_EXPERIENCE[educationLevel] ?? 'primary';

  return {
    educationLevel,
    learningExperience,
    gradeName: enrolledGrade?.name ?? 'ทั่วไป',
  };
}

/**
 * Strip sensitive answer/explanation fields based on the lesson's explanationPolicy
 * so hidden answers are never passed to the student UI.
 */
export function getVisibleExplanationForStudent(lesson: Lesson): {
  showCorrectAnswer: boolean;
  showExplanationText: boolean;
} {
  if (lesson.explanationPolicy === 'hidden') {
    return { showCorrectAnswer: false, showExplanationText: false };
  }
  if (lesson.explanationPolicy === 'answer_only') {
    return { showCorrectAnswer: true, showExplanationText: false };
  }
  return { showCorrectAnswer: true, showExplanationText: true };
}
