import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Plus,
  Eye,
  Save,
  Send,
  Database,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import {
  bankRecordToEditable,
  createBlankQuestion,
  loadTestForEditing,
  saveQuestionToBank,
  saveTestWithQuestions,
} from '../../lib/testService';
import { computeTotalMarks, validateQuestionSet } from '../../lib/grading';
import { istInputToUTC, toISTInputValue } from '../../lib/date';
import { QuestionEditorCard } from '../../components/test/QuestionEditorCard';
import { TestPreviewModal } from '../../components/test/TestPreviewModal';
import { Modal } from '../../components/common/Modal';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import type { Difficulty, EditableQuestion, QuestionBankRecord, TestStatus } from '../../types/database';

export function CreateTestPage() {
  const { testId } = useParams<{ testId?: string }>();
  const navigate = useNavigate();
  const { user, teacherSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(Boolean(testId));
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [bankItems, setBankItems] = useState<QuestionBankRecord[]>([]);
  const [bankSearch, setBankSearch] = useState('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [durationMinutes, setDurationMinutes] = useState(
    teacherSettings?.default_duration_minutes ?? 60
  );
  const [instructions, setInstructions] = useState(
    teacherSettings?.default_instructions ??
      'Read each question carefully. Answers are saved automatically.'
  );
  const [availableFrom, setAvailableFrom] = useState('');
  const [deadline, setDeadline] = useState('');
  const [sourceType, setSourceType] = useState<'manual' | 'ocr' | 'duplicated'>('manual');
  const [questions, setQuestions] = useState<EditableQuestion[]>([
    createBlankQuestion(teacherSettings?.default_marks_per_question ?? 1),
  ]);

  useEffect(() => {
    if (!testId) return;
    let active = true;
    setLoading(true);
    loadTestForEditing(testId)
      .then(({ test, questions: loadedQ }) => {
        if (!active) return;
        setTitle(test.title);
        setSubject(test.subject);
        setTopic(test.topic);
        setDescription(test.description);
        setDifficulty(test.difficulty);
        setDurationMinutes(test.duration_minutes);
        setInstructions(test.instructions);
        setSourceType(test.source_type);
        setAvailableFrom(test.available_from ? toISTInputValue(test.available_from) : '');
        setDeadline(test.deadline ? toISTInputValue(test.deadline) : '');
        setQuestions(
          loadedQ.length > 0
            ? loadedQ
            : [createBlankQuestion(teacherSettings?.default_marks_per_question ?? 1)]
        );
      })
      .catch((err) => {
        showToast('Failed to load test', err.message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [testId, showToast, teacherSettings?.default_marks_per_question]);

  const openQuestionBank = async () => {
    setBankOpen(true);
    if (!user) return;
    const { data } = await supabase
      .from('question_bank')
      .select('*')
      .eq('teacher_id', user.id)
      .order('created_at', { ascending: false });
    setBankItems((data as QuestionBankRecord[]) ?? []);
  };

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      createBlankQuestion(teacherSettings?.default_marks_per_question ?? 1),
    ]);
  };

  const updateQuestion = (idx: number, updated: EditableQuestion) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? updated : q)));
  };

  const deleteQuestion = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const handleSaveToBank = async (q: EditableQuestion) => {
    if (!user) return;
    if (!q.question_text.trim()) {
      showToast('Empty question', 'Enter question text before saving to Question Bank.', 'error');
      return;
    }
    try {
      await saveQuestionToBank(user.id, subject || 'General', difficulty, q);
      showToast('Saved to Question Bank', 'You can reuse this question in future tests.', 'success');
    } catch (err) {
      showToast('Failed to save to bank', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const handleSave = async (targetStatus: TestStatus, redirectToAssign = false) => {
    if (!user) return;
    const errs: string[] = [];
    if (!title.trim()) errs.push('Test title is required.');
    if (!subject.trim()) errs.push('Subject is required.');
    if (durationMinutes <= 0) errs.push('Duration must be greater than 0 minutes.');
    if (availableFrom && deadline && new Date(istInputToUTC(deadline)) <= new Date(istInputToUTC(availableFrom))) {
      errs.push('Submission deadline must be after the available start time.');
    }

    if (targetStatus === 'published') {
      errs.push(...validateQuestionSet(questions));
      const unreviewed = questions.filter((q) => q.needs_review).length;
      if (unreviewed > 0) {
        errs.push(`${unreviewed} OCR-extracted question(s) are still marked "Needs Review". Verify them before publishing.`);
      }
    } else if (questions.length === 0) {
      errs.push('Add at least one question.');
    }

    if (errs.length > 0) {
      setValidationErrors(errs);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setValidationErrors([]);
    setSaving(true);
    try {
      const savedId = await saveTestWithQuestions({
        testId,
        teacherId: user.id,
        title,
        subject,
        topic,
        description,
        difficulty,
        duration_minutes: durationMinutes,
        instructions,
        status: targetStatus,
        source_type: sourceType,
        available_from: availableFrom ? istInputToUTC(availableFrom) : null,
        deadline: deadline ? istInputToUTC(deadline) : null,
        questions,
      });

      showToast(
        targetStatus === 'published' ? 'Test published' : 'Draft saved',
        `"${title}" saved successfully.`,
        'success'
      );

      if (redirectToAssign) {
        navigate(`/teacher/assignments?testId=${savedId}`);
      } else {
        navigate('/teacher/tests');
      }
    } catch (err) {
      showToast('Save failed', err instanceof Error ? err.message : 'Could not save test', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading test editor..." />;

  const totalMarks = computeTotalMarks(questions);
  const filteredBank = bankItems.filter(
    (b) =>
      b.question_text.toLowerCase().includes(bankSearch.toLowerCase()) ||
      b.subject.toLowerCase().includes(bankSearch.toLowerCase()) ||
      b.topic.toLowerCase().includes(bankSearch.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/teacher/tests')}
            className="rounded-xl border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {testId ? 'Edit Examination' : 'Create New Test'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total Questions: {questions.length} • Total Marks: {totalMarks}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Eye className="h-4 w-4" /> Preview
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('draft')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('published')}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" /> Publish Test
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('published', true)}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Publish & Assign
          </button>
        </div>
      </div>

      {validationErrors.length > 0 && (
        <div className="rounded-2xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 space-y-1">
          <p className="font-semibold flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4" /> Please fix the following issues:
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Test Metadata Form */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Test Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Test Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Class 10 Mathematics Mid-Term"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subject *</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Mathematics"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Topic</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Quadratic Equations"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Duration (Minutes) *</label>
            <input
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 30))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Calculated Total Marks</label>
            <input
              type="text"
              readOnly
              value={`${totalMarks} marks`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Default Available Start (IST)
            </label>
            <input
              type="datetime-local"
              value={availableFrom}
              onChange={(e) => setAvailableFrom(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Default Submission Deadline (IST)
            </label>
            <input
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of test scope..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Examination Instructions
          </label>
          <textarea
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Instructions shown to students before starting the test..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
      </section>

      {/* Questions Section */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Questions ({questions.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openQuestionBank}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60"
            >
              <Database className="h-4 w-4" /> Import from Question Bank
            </button>
            <button
              type="button"
              onClick={addQuestion}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Add Question
            </button>
          </div>
        </div>

        {questions.map((q, idx) => (
          <QuestionEditorCard
            key={q.tempId}
            question={q}
            index={idx}
            totalCount={questions.length}
            onChange={(upd) => updateQuestion(idx, upd)}
            onDelete={() => deleteQuestion(idx)}
            onMoveUp={() => moveQuestion(idx, -1)}
            onMoveDown={() => moveQuestion(idx, 1)}
            onSaveToBank={handleSaveToBank}
          />
        ))}
      </div>

      {/* Preview Modal */}
      <TestPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={title}
        subject={subject}
        topic={topic}
        durationMinutes={durationMinutes}
        instructions={instructions}
        questions={questions}
      />

      {/* Import from Question Bank Modal */}
      <Modal
        open={bankOpen}
        onClose={() => setBankOpen(false)}
        title="Import from Reusable Question Bank"
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4">
          <input
            type="text"
            value={bankSearch}
            onChange={(e) => setBankSearch(e.target.value)}
            placeholder="Search by question text, subject, or topic..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
          />

          {filteredBank.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
              No matching questions in your Question Bank.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto">
              {filteredBank.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {item.subject} {item.topic ? `• ${item.topic}` : ''} • {item.question_type.toUpperCase()} •{' '}
                      {item.marks} marks
                    </p>
                    <p className="text-sm text-slate-800 dark:text-slate-200 mt-1 line-clamp-2">
                      {item.question_text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuestions((prev) => [...prev, bankRecordToEditable(item)]);
                      showToast('Question imported', 'Added to current test.', 'success');
                    }}
                    className="shrink-0 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Add
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
