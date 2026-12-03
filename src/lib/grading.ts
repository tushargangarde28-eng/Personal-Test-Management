import type { AssignmentRecord, EditableQuestion } from '../types/database';

/**
 * Computes percentage with 2-decimal precision: (obtained / total) * 100
 */
export function calculatePercentage(obtainedMarks: number, totalMarks: number): number {
  if (!Number.isFinite(obtainedMarks) || !Number.isFinite(totalMarks) || totalMarks <= 0) {
    return 0;
  }
  const clampedObtained = Math.max(0, Math.min(obtainedMarks, totalMarks));
  return Math.round((clampedObtained / totalMarks) * 10000) / 100;
}

export function computeTotalMarks(questions: Pick<EditableQuestion, 'marks'>[]): number {
  const sum = questions.reduce((acc, q) => acc + (Number(q.marks) || 0), 0);
  return Math.round(sum * 100) / 100;
}

export function validateQuestionSet(questions: EditableQuestion[]): string[] {
  const errors: string[] = [];
  if (questions.length === 0) {
    errors.push('Add at least one question before saving or publishing.');
    return errors;
  }

  questions.forEach((q, idx) => {
    const label = `Question ${idx + 1}`;
    if (!q.question_text.trim()) {
      errors.push(`${label}: Question text is required.`);
    }
    if (!Number.isFinite(q.marks) || q.marks <= 0) {
      errors.push(`${label}: Marks must be greater than 0.`);
    }
    if (q.question_type === 'mcq') {
      const nonEmptyOpts = q.options.filter((o) => o.text.trim().length > 0);
      if (nonEmptyOpts.length < 2) {
        errors.push(`${label}: MCQ must have at least 2 non-empty options.`);
      }
      if (!q.correct_answer || !nonEmptyOpts.some((o) => o.id === q.correct_answer)) {
        errors.push(`${label}: Select a valid correct option.`);
      }
    } else if (q.question_type === 'true_false') {
      if (q.correct_answer !== 'true' && q.correct_answer !== 'false') {
        errors.push(`${label}: Select True or False as the correct answer.`);
      }
    }
  });

  return errors;
}

/**
 * Computes effective display status for an assignment given current time.
 */
export function resolveAssignmentDisplayStatus(
  assignment: Pick<AssignmentRecord, 'status' | 'available_from' | 'deadline'>,
  nowMs: number = Date.now()
): AssignmentRecord['status'] {
  if (
    assignment.status === 'submitted' ||
    assignment.status === 'needs_evaluation' ||
    assignment.status === 'evaluated' ||
    assignment.status === 'in_progress'
  ) {
    return assignment.status;
  }

  const startMs = new Date(assignment.available_from).getTime();
  const endMs = new Date(assignment.deadline).getTime();

  if (nowMs > endMs) return 'expired';
  if (nowMs < startMs) return 'scheduled';
  return 'available';
}
