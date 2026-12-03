import { describe, it, expect } from 'vitest';
import { parseExtractedQuestions } from '../lib/ocr/questionParser';

describe('OCR question parser', () => {
  it('parses MCQs, inline options, True/False, and Short Answer questions without guessing answer keys', () => {
    const pages = [
      {
        pageNumber: 1,
        confidence: 88,
        method: 'ocr' as const,
        text: `
1. Which gas is most abundant in Earth's atmosphere? [2 marks]
A) Oxygen
B) Nitrogen
C) Carbon Dioxide
D) Argon

Q2. Water boils at 100 degrees Celsius at standard pressure. (True/False)

3. Explain Newton's Second Law of Motion. (3 marks)
`,
      },
    ];

    const parsed = parseExtractedQuestions(pages, 1);
    expect(parsed).toHaveLength(3);

    expect(parsed[0].question_type).toBe('mcq');
    expect(parsed[0].marks).toBe(2);
    expect(parsed[0].options.map((o) => o.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(parsed[0].correct_answer).toBe('');
    expect(parsed[0].needs_review).toBe(true);

    expect(parsed[1].question_type).toBe('true_false');
    expect(parsed[1].correct_answer).toBe('');
    expect(parsed[1].needs_review).toBe(true);

    expect(parsed[2].question_type).toBe('short_answer');
    expect(parsed[2].marks).toBe(3);
    expect(parsed[2].needs_review).toBe(true);
  });

  it('parses inline MCQ options on a single line', () => {
    const pages = [
      {
        pageNumber: 1,
        confidence: 95,
        method: 'pdf-text' as const,
        text: `1. What is 5 x 6?\n(A) 25  (B) 30  (C) 35  (D) 40`,
      },
    ];

    const parsed = parseExtractedQuestions(pages, 1);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].question_type).toBe('mcq');
    expect(parsed[0].options).toHaveLength(4);
    expect(parsed[0].options[1].text).toBe('30');
  });
});
