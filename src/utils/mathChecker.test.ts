import { describe, expect, it } from 'vitest';
import { Exercise } from '../types';
import { evaluateAnswer } from './mathChecker';

const baseEx: Omit<Exercise, 'type' | 'correctAnswer'> = {
  id: 'q1',
  lessonId: 'l1',
  questionText: 'test',
  points: 10,
  explanation: '',
};

describe('evaluateAnswer', () => {
  it('grades numeric answers with Thai digits and tolerance', () => {
    const ex: Exercise = { ...baseEx, type: 'numeric', correctAnswer: '12.5', tolerance: 0.1 };
    expect(evaluateAnswer(ex, '๑๒.๕')).toMatchObject({ isCorrect: true, earnedPoints: 10, gradingStatus: 'auto_graded' });
    expect(evaluateAnswer(ex, '12.55')).toMatchObject({ isCorrect: true, earnedPoints: 10 });
    expect(evaluateAnswer(ex, '13')).toMatchObject({ isCorrect: false, earnedPoints: 0 });
  });

  it('grades multiple-choice answers', () => {
    const ex: Exercise = { ...baseEx, type: 'multiple_choice', options: ['ก', 'ข'], correctAnswer: 'ข' };
    expect(evaluateAnswer(ex, 'ข')).toMatchObject({ isCorrect: true, earnedPoints: 10 });
    expect(evaluateAnswer(ex, 'ก')).toMatchObject({ isCorrect: false, earnedPoints: 0 });
  });

  it('grades matching pairs regardless of key order', () => {
    const ex: Exercise = {
      ...baseEx,
      type: 'matching',
      matchingPairs: [
        { left: '2+2', right: '4' },
        { left: '3+3', right: '6' },
      ],
      correctAnswer: '',
    };
    expect(evaluateAnswer(ex, JSON.stringify({ '3+3': '6', '2+2': '4' }))).toMatchObject({
      isCorrect: true,
      earnedPoints: 10,
      gradingStatus: 'auto_graded',
    });
    expect(evaluateAnswer(ex, JSON.stringify({ '2+2': '6', '3+3': '4' }))).toMatchObject({
      isCorrect: false,
      earnedPoints: 0,
    });
  });

  it('marks non-empty written answers as pending_review with 0 auto points', () => {
    const ex: Exercise = { ...baseEx, type: 'written', correctAnswer: '' };
    expect(evaluateAnswer(ex, 'แสดงวิธีทำ: 2x = 6 ดังนั้น x = 3')).toMatchObject({
      isCorrect: false,
      isValidInput: true,
      earnedPoints: 0,
      gradingStatus: 'pending_review',
    });
    expect(evaluateAnswer(ex, '   ')).toMatchObject({
      isCorrect: false,
      isValidInput: false,
      earnedPoints: 0,
      gradingStatus: 'auto_graded',
    });
  });
});
