import { useEffect, useState } from 'react';
import { Plus, Search, Copy, Trash2, Edit3, Database } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { Modal } from '../../components/common/Modal';
import { QuestionEditorCard } from '../../components/test/QuestionEditorCard';
import { bankRecordToEditable, createBlankQuestion } from '../../lib/testService';
import type { Difficulty, EditableQuestion, QuestionBankRecord } from '../../types/database';

export function QuestionBankPage() {
  const { user, teacherSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<QuestionBankRecord[]>([]);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formSubject, setFormSubject] = useState('');
  const [formDifficulty, setFormDifficulty] = useState<Difficulty>('medium');
  const [formQuestion, setFormQuestion] = useState<EditableQuestion>(() => createBlankQuestion(1));
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<QuestionBankRecord | null>(null);

  const loadBank = async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('question_bank')
      .select('*')
      .eq('teacher_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      showToast('Failed to load question bank', error.message, 'error');
    } else {
      setItems((data as QuestionBankRecord[]) ?? []);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadBank();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormSubject('');
    setFormDifficulty('medium');
    setFormQuestion(createBlankQuestion(teacherSettings?.default_marks_per_question ?? 1));
    setEditorOpen(true);
  };

  const openEditModal = (rec: QuestionBankRecord) => {
    setEditingId(rec.id);
    setFormSubject(rec.subject);
    setFormDifficulty(rec.difficulty);
    setFormQuestion(bankRecordToEditable(rec));
    setEditorOpen(true);
  };

  const handleSave = async () => {
    if (!user) return;
    if (!formSubject.trim() || !formQuestion.question_text.trim()) {
      showToast('Missing fields', 'Subject and question text are required.', 'error');
      return;
    }

    setSaving(true);
    const payload = {
      teacher_id: user.id,
      subject: formSubject.trim(),
      topic: formQuestion.topic.trim(),
      difficulty: formDifficulty,
      question_text: formQuestion.question_text.trim(),
      question_type: formQuestion.question_type,
      options: formQuestion.options,
      correct_answer: formQuestion.question_type === 'short_answer' ? null : formQuestion.correct_answer || null,
      expected_answer: formQuestion.question_type === 'short_answer' ? formQuestion.expected_answer.trim() : null,
      marking_guidelines:
        formQuestion.question_type === 'short_answer' ? formQuestion.marking_guidelines.trim() : null,
      explanation: formQuestion.explanation.trim() || null,
      marks: formQuestion.marks,
      image_path: formQuestion.image_path,
    };

    const { error } = editingId
      ? await supabase.from('question_bank').update(payload).eq('id', editingId)
      : await supabase.from('question_bank').insert(payload);

    setSaving(false);

    if (error) {
      showToast('Save failed', error.message, 'error');
      return;
    }

    showToast(editingId ? 'Question updated' : 'Question saved', 'Question Bank updated.', 'success');
    setEditorOpen(false);
    loadBank();
  };

  const handleDuplicate = async (rec: QuestionBankRecord) => {
    if (!user) return;
    const { error } = await supabase.from('question_bank').insert({
      teacher_id: user.id,
      subject: rec.subject,
      topic: rec.topic,
      difficulty: rec.difficulty,
      question_text: `${rec.question_text} (Copy)`,
      question_type: rec.question_type,
      options: rec.options,
      correct_answer: rec.correct_answer,
      expected_answer: rec.expected_answer,
      marking_guidelines: rec.marking_guidelines,
      explanation: rec.explanation,
      marks: rec.marks,
      image_path: rec.image_path,
    });
    if (error) {
      showToast('Duplicate failed', error.message, 'error');
    } else {
      showToast('Question duplicated', 'A copy was added to your Question Bank.', 'success');
      loadBank();
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('question_bank').delete().eq('id', deleteTarget.id);
    if (error) {
      showToast('Delete failed', error.message, 'error');
    } else {
      showToast('Question deleted', 'Removed from Question Bank.', 'success');
      setItems((prev) => prev.filter((x) => x.id !== deleteTarget.id));
    }
    setDeleteTarget(null);
  };

  const subjects = Array.from(new Set(items.map((i) => i.subject))).sort();
  const filtered = items.filter((item) => {
    const matchesSearch =
      item.question_text.toLowerCase().includes(search.toLowerCase()) ||
      item.topic.toLowerCase().includes(search.toLowerCase());
    const matchesSubject = subjectFilter === 'all' || item.subject === subjectFilter;
    const matchesDiff = difficultyFilter === 'all' || item.difficulty === difficultyFilter;
    return matchesSearch && matchesSubject && matchesDiff;
  });

  if (loading) return <LoadingSpinner label="Loading Question Bank..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Reusable Question Bank</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Standalone question repository — editing here never modifies already published tests.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" /> New Bank Question
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search question text or topic..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={difficultyFilter}
          onChange={(e) => setDifficultyFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Database}
          title="No questions found"
          description="Save reusable questions from any test or create one directly to build your personal bank."
          action={
            <button
              type="button"
              onClick={openCreateModal}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Add First Question
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((q) => (
            <div
              key={q.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    {q.subject}
                  </span>
                  {q.topic && <span className="text-xs text-slate-400">• {q.topic}</span>}
                  <StatusBadge status={q.difficulty} />
                  <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 uppercase">
                    {q.question_type.replace('_', ' ')}
                  </span>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {q.marks} marks
                  </span>
                </div>
                <p className="text-sm text-slate-900 dark:text-slate-100 line-clamp-2">{q.question_text}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditModal(q)}
                  className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Edit"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicate(q)}
                  className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Duplicate"
                >
                  <Copy className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(q)}
                  className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  title="Delete"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create/Edit Bank Question Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? 'Edit Question Bank Item' : 'New Question Bank Item'}
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Subject *
              </label>
              <input
                type="text"
                value={formSubject}
                onChange={(e) => setFormSubject(e.target.value)}
                placeholder="e.g. Physics"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Difficulty
              </label>
              <select
                value={formDifficulty}
                onChange={(e) => setFormDifficulty(e.target.value as Difficulty)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>

          <QuestionEditorCard
            question={formQuestion}
            index={0}
            totalCount={1}
            onChange={setFormQuestion}
            onDelete={() => {}}
            onMoveUp={() => {}}
            onMoveDown={() => {}}
          />

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save to Bank'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Bank Question"
        message="Delete this question from your Question Bank? Already published tests will not be affected."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
