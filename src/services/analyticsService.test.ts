import { describe, expect, it } from 'vitest';
import { AppDatabase } from '../types';
import { buildClassroomAnalytics } from './analyticsService';

describe('buildClassroomAnalytics', () => {
  it('identifies weak topics, top missed questions, and student summaries', () => {
    const mockDb = {
      school: { id: 's1', name: 'Test', code: 'T1' },
      academicYears: [],
      grades: [],
      classrooms: [
        { id: 'r1', schoolId: 's1', academicYearId: 'y1', gradeId: 'g1', roomNumber: 1, roomName: 'ป.1/1', joinCode: 'A', isActive: true },
      ],
      users: [],
      students: [
        { id: 'st1', profileId: 'p1', schoolId: 's1', academicYearId: 'y1', gradeId: 'g1', classroomId: 'r1', studentCode: '001', firstName: 'A', lastName: 'B', status: 'active', pinHash: '', totalScore: 10 },
      ],
      studentEnrollments: [],
      teachers: [],
      lessons: [
        {
          id: 'l1', schoolId: 's1', academicYearId: 'y1', gradeId: 'g1', gradeLabel: 'ป.1', subject: 'คณิต',
          chapterNumber: 1, title: 'การบวก', description: '', estimatedMinutes: 10, blocks: [],
          exercises: [
            { id: 'q1', lessonId: 'l1', questionText: '1+1?', type: 'numeric', correctAnswer: '2', points: 10, explanation: '' },
            { id: 'q2', lessonId: 'l1', questionText: '9+9?', type: 'numeric', correctAnswer: '18', points: 10, explanation: '' },
          ],
          publishToAllClassroomsInGrade: true, targetClassroomIds: [], createdByProfileId: '',
          status: 'published', explanationPolicy: 'answer_and_explanation', showExplanations: true,
          createdAt: '', updatedAt: '',
        },
      ],
      quizAttempts: [
        {
          id: 'a1', studentId: 'st1', lessonId: 'l1', academicYearId: 'y1', status: 'submitted',
          startedAt: '', currentQuestionIndex: 0, draftAnswers: {},
          gradedAnswers: [
            { questionId: 'q1', rawAnswer: '2', normalizedAnswer: '2', isCorrect: true, earnedPoints: 10, gradingStatus: 'auto_graded' },
            { questionId: 'q2', rawAnswer: '17', normalizedAnswer: '17', isCorrect: false, earnedPoints: 0, gradingStatus: 'auto_graded' },
          ],
          score: 10, maxScore: 20, percentage: 50, correctCount: 1, wrongCount: 1, unansweredCount: 0,
        },
      ],
      scores: [],
    } satisfies AppDatabase;

    const report = buildClassroomAnalytics({
      db: mockDb,
      lessons: mockDb.lessons,
      students: mockDb.students,
    });

    expect(report.overallAvgPercent).toBe(50);
    expect(report.weakTopics[0]).toMatchObject({ title: 'การบวก', avgPercent: 50, passRate: 0 });
    expect(report.topMissedQuestions[0]).toMatchObject({ questionId: 'q2', missRate: 100 });
    expect(report.studentRows[0]).toMatchObject({
      studentCode: '001',
      avgPercent: 50,
      weakestTopic: 'การบวก (50%)',
    });
  });
});
