import { describe, it, expect } from 'vitest';
import {
  calculatePercentage,
  computeTotalMarks,
  resolveAssignmentDisplayStatus,
  validateQuestionSet,
} from '../lib/grading';
import type { EditableQuestion } from '../types/database';

describe('grading helpers', () => {
  it('calculates percentage with 2-decimal precision for partial marks', () => {
    expect(calculatePercentage(7.5, 10)).toBe(75);
    expect(calculatePercentage(2, 3)).toBe(66.67);
    expect(calculatePercentage(0, 0)).toBe(0);
    expect(calculatePercentage(15, 10)).toBe(100);
  });

  it('computes total marks across questions', () => {
    expect(computeTotalMarks([{ marks: 1.5 }, { marks: 2.5 }, { marks: 6 }])).toBe(10);
  });

  it('validates MCQ, True/False, and Short Answer question rules', () => {
    const validMcq: EditableQuestion = {
      tempId: '1',
      question_text: 'What is 2 + 2?',
      question_type: 'mcq',
      options: [
        { id: 'A', text: '3' },
        { id: 'B', text: '4' },
      ],
      marks: 1,
      topic: 'Math',
      image_path: null,
      ocr_confidence: null,
      needs_review: false,
      correct_answer: 'B',
      expected_answer: '',
      marking_guidelines: '',
      explanation: '',
    };
    expect(validateQuestionSet([validMcq])).toEqual([]);

    const invalidMcq: EditableQuestion = { ...validMcq, correct_answer: '' };
    expect(validateQuestionSet([invalidMcq]).length).toBeGreaterThan(0);

    const validShort: EditableQuestion = {
      ...validMcq,
      question_type: 'short_answer',
      options: [],
      correct_answer: '',
      expected_answer: 'Four',
    };
    expect(validateQuestionSet([validShort])).toEqual([]);
  });

  it('resolves assignment availability status accurately', () => {
    const now = new Date('2026-05-10T10:00:00Z').getTime();

    expect(
      resolveAssignmentDisplayStatus(
        {
          status: 'scheduled',
          available_from: '2026-05-11T10:00:00Z',
          deadline: '2026-05-12T10:00:00Z',
        },
        now
      )
    ).toBe('scheduled');

    expect(
      resolveAssignmentDisplayStatus(
        {
          status: 'scheduled',
          available_from: '2026-05-09T10:00:00Z',
          deadline: '2026-05-12T10:00:00Z',
        },
        now
      )
    ).toBe('available');

    expect(
      resolveAssignmentDisplayStatus(
        {
          status: 'available',
          available_from: '2026-05-01T10:00:00Z',
          deadline: '2026-05-09T10:00:00Z',
        },
        now
      )
    ).toBe('expired');

    expect(
      resolveAssignmentDisplayStatus(
        {
          status: 'evaluated',
          available_from: '2026-05-01T10:00:00Z',
          deadline: '2026-05-02T10:00:00Z',
        },
        now
      )
    ).toBe('evaluated');
  });
});
