import React from 'react';
import { resolveStudentExperience } from '../services/experienceResolver';
import { ActionResult } from '../store/useAppStore';
import { AppDatabase, Lesson, QuizAttempt, StudentRecord, UserProfile } from '../types';
import { KindergartenStudentView } from './student/KindergartenStudentView';
import { PrimaryStudentView } from './student/PrimaryStudentView';
import { SecondaryStudentView } from './student/SecondaryStudentView';

interface StudentViewProps {
  db: AppDatabase;
  student: StudentRecord;
  profile: UserProfile;
  modeLabel: string;
  visibleLessons: Lesson[];
  serverClockOffsetMs?: number;
  onStartOrResumeQuiz: (studentId: string, lessonId: string) => ActionResult<QuizAttempt> | Promise<ActionResult<QuizAttempt>>;
  onUpdateQuizDraft: (
    attemptId: string,
    updates: { questionIndex?: number; answer?: { questionId: string; value: string } }
  ) => void;
  onSubmitQuiz: (attemptId: string) => QuizAttempt | null | Promise<QuizAttempt | null>;
  onLogout: () => void;
}

/**
 * Automatically selects the Student Learning Experience from the student's enrolled grade
 * via the central Experience Resolver ("One Platform, Three Learning Experiences").
 */
export const StudentView: React.FC<StudentViewProps> = (props) => {
  const { learningExperience } = resolveStudentExperience(props.student, props.db.grades);

  if (learningExperience === 'kindergarten') {
    return <KindergartenStudentView {...props} />;
  }
  if (learningExperience === 'primary') {
    return <PrimaryStudentView {...props} />;
  }
  return <SecondaryStudentView {...props} />;
};
