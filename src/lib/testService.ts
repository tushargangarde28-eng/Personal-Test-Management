import { supabase } from './supabase';
import type {
  Difficulty,
  EditableQuestion,
  QuestionBankRecord,
  TestRecord,
  TestStatus,
} from '../types/database';
import { computeTotalMarks } from './grading';

export interface SaveTestPayload {
  testId?: string;
  teacherId: string;
  title: string;
  subject: string;
  topic: string;
  description: string;
  difficulty: Difficulty;
  duration_minutes: number;
  instructions: string;
  status: TestStatus;
  source_type: 'manual' | 'ocr' | 'duplicated';
  available_from: string | null;
  deadline: string | null;
  questions: EditableQuestion[];
}

export function createBlankQuestion(defaultMarks = 1): EditableQuestion {
  return {
    tempId: crypto.randomUUID(),
    question_text: '',
    question_type: 'mcq',
    options: [
      { id: 'A', text: '' },
      { id: 'B', text: '' },
      { id: 'C', text: '' },
      { id: 'D', text: '' },
    ],
    marks: defaultMarks,
    topic: '',
    image_path: null,
    ocr_confidence: null,
    needs_review: false,
    correct_answer: '',
    expected_answer: '',
    marking_guidelines: '',
    explanation: '',
  };
}

export async function saveTestWithQuestions(payload: SaveTestPayload): Promise<string> {
  const totalMarks = computeTotalMarks(payload.questions);
  let testId = payload.testId;

  if (testId) {
    const { error: updErr } = await supabase
      .from('tests')
      .update({
        title: payload.title.trim(),
        subject: payload.subject.trim(),
        topic: payload.topic.trim(),
        description: payload.description.trim(),
        difficulty: payload.difficulty,
        duration_minutes: payload.duration_minutes,
        total_marks: totalMarks,
        instructions: payload.instructions.trim(),
        status: payload.status,
        available_from: payload.available_from,
        deadline: payload.deadline,
      })
      .eq('id', testId);

    if (updErr) throw new Error(updErr.message);

    // Replace existing questions cleanly (safe for drafts/unattempted tests; cascades to answer_keys)
    const { error: delErr } = await supabase.from('questions').delete().eq('test_id', testId);
    if (delErr) throw new Error(delErr.message);
  } else {
    const { data: created, error: insErr } = await supabase
      .from('tests')
      .insert({
        teacher_id: payload.teacherId,
        title: payload.title.trim(),
        subject: payload.subject.trim(),
        topic: payload.topic.trim(),
        description: payload.description.trim(),
        difficulty: payload.difficulty,
        duration_minutes: payload.duration_minutes,
        total_marks: totalMarks,
        instructions: payload.instructions.trim(),
        status: payload.status,
        source_type: payload.source_type,
        available_from: payload.available_from,
        deadline: payload.deadline,
      })
      .select('id')
      .single();

    if (insErr || !created) throw new Error(insErr?.message ?? 'Failed to create test');
    testId = created.id;
  }

  for (let i = 0; i < payload.questions.length; i++) {
    const q = payload.questions[i];
    const cleanOptions =
      q.question_type === 'mcq'
        ? q.options.filter((o) => o.text.trim().length > 0)
        : q.question_type === 'true_false'
        ? [
            { id: 'true', text: 'True' },
            { id: 'false', text: 'False' },
          ]
        : [];

    const { data: qRow, error: qErr } = await supabase
      .from('questions')
      .insert({
        test_id: testId,
        question_text: q.question_text.trim(),
        question_type: q.question_type,
        options: cleanOptions,
        marks: q.marks,
        topic: q.topic.trim(),
        image_path: q.image_path,
        ocr_confidence: q.ocr_confidence,
        needs_review: q.needs_review,
        display_order: i + 1,
      })
      .select('id')
      .single();

    if (qErr || !qRow) throw new Error(qErr?.message ?? `Failed to save question ${i + 1}`);

    const { error: akErr } = await supabase.from('answer_keys').insert({
      question_id: qRow.id,
      correct_answer: q.question_type === 'short_answer' ? null : q.correct_answer || null,
      expected_answer: q.question_type === 'short_answer' ? q.expected_answer.trim() : null,
      marking_guidelines: q.question_type === 'short_answer' ? q.marking_guidelines.trim() : null,
      explanation: q.explanation.trim() || null,
    });

    if (akErr) throw new Error(akErr.message);
  }

  return testId!;
}

export async function loadTestForEditing(testId: string): Promise<{
  test: TestRecord;
  questions: EditableQuestion[];
}> {
  const { data: test, error: testErr } = await supabase
    .from('tests')
    .select('*')
    .eq('id', testId)
    .single();

  if (testErr || !test) throw new Error(testErr?.message ?? 'Test not found');

  const { data: qRows, error: qErr } = await supabase
    .from('questions')
    .select('*, answer_keys(*)')
    .eq('test_id', testId)
    .order('display_order', { ascending: true });

  if (qErr) throw new Error(qErr.message);

  const questions: EditableQuestion[] = (qRows ?? []).map((row: Record<string, unknown>) => {
    const akRaw = row.answer_keys as Record<string, unknown> | Record<string, unknown>[] | null;
    const ak = Array.isArray(akRaw) ? akRaw[0] : akRaw;
    return {
      tempId: row.id as string,
      id: row.id as string,
      question_text: (row.question_text as string) ?? '',
      question_type: row.question_type as EditableQuestion['question_type'],
      options: (row.options as EditableQuestion['options']) ?? [],
      marks: Number(row.marks) || 1,
      topic: (row.topic as string) ?? '',
      image_path: (row.image_path as string | null) ?? null,
      ocr_confidence: (row.ocr_confidence as number | null) ?? null,
      needs_review: Boolean(row.needs_review),
      correct_answer: (ak?.correct_answer as string) ?? '',
      expected_answer: (ak?.expected_answer as string) ?? '',
      marking_guidelines: (ak?.marking_guidelines as string) ?? '',
      explanation: (ak?.explanation as string) ?? '',
    };
  });

  return { test: test as TestRecord, questions };
}

export async function saveQuestionToBank(
  teacherId: string,
  subject: string,
  difficulty: Difficulty,
  q: EditableQuestion
) {
  const { error } = await supabase.from('question_bank').insert({
    teacher_id: teacherId,
    subject: subject.trim() || 'General',
    topic: q.topic.trim(),
    difficulty,
    question_text: q.question_text.trim(),
    question_type: q.question_type,
    options: q.options,
    correct_answer: q.question_type === 'short_answer' ? null : q.correct_answer || null,
    expected_answer: q.question_type === 'short_answer' ? q.expected_answer.trim() : null,
    marking_guidelines: q.question_type === 'short_answer' ? q.marking_guidelines.trim() : null,
    explanation: q.explanation.trim() || null,
    marks: q.marks,
    image_path: q.image_path,
  });

  if (error) throw new Error(error.message);
}

export function bankRecordToEditable(rec: QuestionBankRecord): EditableQuestion {
  return {
    tempId: crypto.randomUUID(),
    question_text: rec.question_text,
    question_type: rec.question_type,
    options: rec.options ?? [],
    marks: Number(rec.marks) || 1,
    topic: rec.topic ?? '',
    image_path: rec.image_path,
    ocr_confidence: null,
    needs_review: false,
    correct_answer: rec.correct_answer ?? '',
    expected_answer: rec.expected_answer ?? '',
    marking_guidelines: rec.marking_guidelines ?? '',
    explanation: rec.explanation ?? '',
  };
}
