export type UserRole = 'student' | 'teacher' | 'admin';

export type QuestionType = 'multiple_choice' | 'numeric' | 'matching' | 'written';

export interface MatchingPair {
  left: string;
  right: string;
}

export type AnswerGradingStatus = 'auto_graded' | 'pending_review' | 'teacher_graded';

export type StudentStatus = 'active' | 'suspended' | 'transferred';

export type LessonStatus = 'draft' | 'published' | 'archived';

export type LessonKind = 'lesson' | 'quiz';

export type LatePolicy = 'allow_late' | 'block_after_due';

export type SubmittedReason = 'manual' | 'time_expired';

export type ExplanationPolicy = 'answer_and_explanation' | 'answer_only' | 'hidden';

export type EducationLevel = GradeCategory;
export type LearningExperience = 'kindergarten' | 'primary' | 'secondary';

export interface School {
  id: string;
  name: string;
  code: string;
  currentAcademicYearId?: string;
}

export type AcademicYearStatus = 'active' | 'archived';

export interface AcademicYear {
  id: string;
  schoolId: string;
  yearLabel: string; // เช่น "2569"
  isActive: boolean;
  status: AcademicYearStatus;
}

export type GradeCategory = 'kindergarten' | 'primary' | 'secondary';

export interface GradeLevel {
  id: string;
  schoolId: string;
  academicYearId: string;
  name: string; // เช่น "อ.1", "ป.5", "ม.1"
  category: GradeCategory;
  orderIndex: number;
  isActive: boolean;
}

export interface Classroom {
  id: string;
  schoolId: string;
  academicYearId: string;
  gradeId: string;
  roomNumber: number; // เช่น 1, 2
  roomName: string;   // เช่น "ป.5/1", "ป.5/2"
  joinCode: string;
  isActive: boolean;
}

export interface UserProfile {
  id: string;
  schoolId: string;
  role: UserRole;
  fullName: string;
  pdpaConsentedAt?: string;
  pdpaPolicyVersion?: string;
}

export interface StudentRecord {
  id: string;
  profileId: string;
  schoolId: string;
  academicYearId: string;
  gradeId: string;
  classroomId: string;
  studentCode: string;
  firstName: string;
  lastName: string;
  nickname?: string;
  status: StudentStatus;
  pinHash: string;
  totalScore: number;
  mustChangePin?: boolean;
  tempPinExpiresAt?: string;
  pinChangedAt?: string;
}

export interface PinResetRequestItem {
  id: string;
  schoolId: string;
  academicYearId: string;
  classroomId: string;
  studentId: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  requestedAt: string;
  resolvedAt?: string;
  resolvedByProfileId?: string;
  resolutionNote?: string;
  studentCode?: string;
  studentName?: string;
  roomName?: string;
}

export interface StudentEnrollment {
  id: string;
  studentId: string;
  schoolId: string;
  academicYearId: string;
  gradeId: string;
  classroomId: string;
  status: StudentStatus;
  enrolledAt: string;
}

export interface TeacherAssignment {
  academicYearId: string;
  assignedGradeIds: string[];
  assignedClassroomIds: string[];
}

export interface TeacherRecord {
  id: string;
  profileId: string;
  schoolId: string;
  fullName: string;
  assignedGradeIds: string[];
  assignedClassroomIds: string[];
  assignmentsByYear?: Record<string, TeacherAssignment>;
}

export interface LessonBlock {
  type: 'heading' | 'text' | 'example' | 'formula';
  title?: string;
  content: string;
}

export interface Exercise {
  id: string;
  lessonId: string;
  questionText: string;
  type: QuestionType;
  options?: string[];
  correctAnswer: string;
  tolerance?: number;
  points: number;
  explanation: string;
  imagePath?: string;
  imageUrl?: string;
  matchingPairs?: MatchingPair[];
  rubricHint?: string;
}

export interface Lesson {
  id: string;
  schoolId: string;
  academicYearId: string;
  gradeId: string;
  gradeLabel: string;
  subject: string;
  chapterNumber: number;
  title: string;
  description: string;
  estimatedMinutes: number;
  blocks: LessonBlock[];
  exercises: Exercise[];
  publishToAllClassroomsInGrade: boolean;
  targetClassroomIds: string[];
  createdByProfileId: string;
  status: LessonStatus;
  explanationPolicy: ExplanationPolicy;
  allowRetake?: boolean;
  maxAttempts?: number;
  showExplanations: boolean; // derived compatibility flag
  kind?: LessonKind;
  opensAt?: string;
  durationDays?: number;
  durationHours?: number;
  durationMinutes?: number;
  dueAt?: string;
  latePolicy?: LatePolicy;
  timeLimitMinutes?: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudentAnswerRecord {
  questionId: string;
  rawAnswer: string;
  normalizedAnswer: string;
  isCorrect: boolean;
  earnedPoints: number;
  correctAnswer?: string | null;
  explanation?: string | null;
  gradingStatus?: AnswerGradingStatus;
  teacherFeedback?: string | null;
  gradedAt?: string | null;
  gradedByProfileId?: string | null;
}

export interface QuizAttempt {
  id: string;
  studentId: string;
  lessonId: string;
  academicYearId: string;
  status: 'in_progress' | 'submitted';
  startedAt: string;
  submittedAt?: string;
  expiresAt?: string;
  isLate?: boolean;
  lateBySeconds?: number;
  submittedReason?: SubmittedReason;
  currentQuestionIndex: number;
  draftAnswers: Record<string, string>;
  gradedAnswers?: StudentAnswerRecord[];
  score: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  pendingReviewCount?: number;
}

export interface LessonScoreSummary {
  studentId: string;
  lessonId: string;
  academicYearId: string;
  bestScore: number;
  maxScore: number;
  attemptsCount: number;
  lastSubmittedAt: string;
}

export interface AppDatabase {
  school: School;
  academicYears: AcademicYear[];
  grades: GradeLevel[];
  classrooms: Classroom[];
  users: UserProfile[];
  students: StudentRecord[];
  studentEnrollments: StudentEnrollment[];
  teachers: TeacherRecord[];
  lessons: Lesson[];
  quizAttempts: QuizAttempt[];
  scores: LessonScoreSummary[];
}
