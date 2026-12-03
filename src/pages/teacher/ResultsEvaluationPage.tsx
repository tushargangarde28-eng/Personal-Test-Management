import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Eye,
  Send,
  FileDown,
  CheckCircle2,
  XCircle,
  Save,
  Lock,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { formatDateTimeIST, formatDurationSeconds } from '../../lib/date';
import { exportAttemptPdfReport } from '../../lib/reports/pdfReports';
import type {
  AssignmentRecord,
  AttemptRecord,
  AttemptReviewPayload,
  Profile,
  TestRecord,
} from '../../types/database';

type RichAttempt = AttemptRecord & {
  assignments: AssignmentRecord & { tests: TestRecord; student: Profile };
};

export function ResultsEvaluationPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState<RichAttempt[]>([]);
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = useState('all');

  const [activeReview, setActiveReview] = useState<AttemptReviewPayload | null>(null);
  const [draftScores, setDraftScores] = useState<Record<string, { marks: string; feedback: string }>>({});
  const [savingItem, setSavingItem] = useState<string | null>(null);

  const loadAttempts = async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('attempts')
      .select('*, assignments!inner(*, tests!inner(*), student:profiles!assignments_student_id_fkey(*))')
      .eq('assignments.tests.teacher_id', user.id)
      .neq('status', 'in_progress')
      .order('submitted_at', { ascending: false });

    if (error) {
      showToast('Failed to load submissions', error.message, 'error');
      setLoading(false);
      return;
    }

    const list = (data as RichAttempt[]) ?? [];
    setAttempts(list);

    // Count un-evaluated short answer questions per attempt
    if (list.length > 0) {
      const { data: pendingRows } = await supabase
        .from('attempt_answers')
        .select('attempt_id, questions!inner(question_type)')
        .in(
          'attempt_id',
          list.map((a) => a.id)
        )
        .eq('questions.question_type', 'short_answer')
        .is('evaluated_at', null);

      const counts: Record<string, number> = {};
      for (const r of pendingRows ?? []) {
        const aid = (r as { attempt_id: string }).attempt_id;
        counts[aid] = (counts[aid] ?? 0) + 1;
      }
      setPendingCounts(counts);
    }

    setLoading(false);
  };

  useEffect(() => {
    loadAttempts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const openEvaluation = async (attemptId: string) => {
    const { data, error } = await supabase.rpc('get_student_attempt_review', {
      p_attempt_id: attemptId,
    });
    if (error || !data) {
      showToast('Could not load submission', error?.message ?? 'Error', 'error');
      return;
    }
    const payload = data as AttemptReviewPayload;
    setActiveReview(payload);
    const initial: Record<string, { marks: string; feedback: string }> = {};
    for (const item of payload.items) {
      if (item.attempt_answer_id) {
        initial[item.attempt_answer_id] = {
          marks: String(item.awarded_marks ?? 0),
          feedback: item.teacher_feedback ?? '',
        };
      }
    }
    setDraftScores(initial);
  };

  const handleSaveManualGrade = async (attemptAnswerId: string, maxMarks: number) => {
    const draft = draftScores[attemptAnswerId];
    if (!draft) return;
    const numericMarks = Number(draft.marks);
    if (!Number.isFinite(numericMarks) || numericMarks < 0 || numericMarks > maxMarks) {
      showToast('Invalid marks', `Marks must be between 0 and ${maxMarks}.`, 'error');
      return;
    }

    setSavingItem(attemptAnswerId);
    const { error } = await supabase.rpc('evaluate_short_answer', {
      p_attempt_answer_id: attemptAnswerId,
      p_awarded_marks: numericMarks,
      p_feedback: draft.feedback,
    });
    setSavingItem(null);

    if (error) {
      showToast('Evaluation failed', error.message, 'error');
      return;
    }

    showToast('Evaluation saved', 'Marks and feedback recorded.', 'success');
    if (activeReview) {
      await openEvaluation(activeReview.attempt.id);
    }
    loadAttempts();
  };

  const handleToggleRelease = async (attemptId: string, release: boolean) => {
    const { error } = await supabase.rpc('release_attempt_result', {
      p_attempt_id: attemptId,
      p_release: release,
    });
    if (error) {
      showToast('Action failed', error.message, 'error');
      return;
    }
    showToast(
      release ? 'Result released' : 'Result hidden',
      release ? 'Student has been notified.' : 'Result visibility revoked.',
      'success'
    );
    if (activeReview && activeReview.attempt.id === attemptId) {
      await openEvaluation(attemptId);
    }
    loadAttempts();
  };

  if (loading) return <LoadingSpinner label="Loading submissions & results..." />;

  const filtered = attempts.filter((a) => statusFilter === 'all' || a.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Results & Manual Evaluation</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Review objective auto-grading, evaluate short-answer responses with partial marks, and release results.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
        >
          <option value="all">All Result Statuses</option>
          <option value="awaiting_evaluation">Awaiting Evaluation</option>
          <option value="partially_evaluated">Partially Evaluated</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No submissions to evaluate"
          description="Student exam submissions will appear here automatically once submitted."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3.5 font-medium">Student</th>
                  <th className="px-4 py-3.5 font-medium">Test</th>
                  <th className="px-4 py-3.5 font-medium">Submitted (IST)</th>
                  <th className="px-4 py-3.5 font-medium">Auto / Manual</th>
                  <th className="px-4 py-3.5 font-medium">Final Score</th>
                  <th className="px-4 py-3.5 font-medium">Pending Short Qs</th>
                  <th className="px-4 py-3.5 font-medium">Status</th>
                  <th className="px-4 py-3.5 font-medium">Release</th>
                  <th className="px-4 py-3.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((att) => {
                  const pendingShort = pendingCounts[att.id] ?? 0;
                  return (
                    <tr key={att.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3.5 font-semibold text-slate-900 dark:text-white">
                        {att.assignments.student.full_name}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                        {att.assignments.tests.title}
                      </td>
                      <td className="px-4 py-3.5 text-slate-500">{formatDateTimeIST(att.submitted_at)}</td>
                      <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">
                        {att.auto_marks} / {att.manual_marks}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-900 dark:text-white">
                        {att.obtained_marks}/{att.total_marks} ({att.percentage}%)
                      </td>
                      <td className="px-4 py-3.5">
                        {pendingShort > 0 ? (
                          <span className="rounded-full bg-purple-100 dark:bg-purple-950/70 px-2 py-0.5 font-semibold text-purple-700 dark:text-purple-300">
                            {pendingShort} pending
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={att.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        {att.result_released ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Released
                          </span>
                        ) : (
                          <span className="text-slate-400 inline-flex items-center gap-1">
                            <Lock className="h-3 w-3" /> Hidden
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEvaluation(att.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1.5 font-semibold text-white"
                        >
                          <Eye className="h-3.5 w-3.5" /> Evaluate
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleRelease(att.id, !att.result_released)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium ${
                            att.result_released
                              ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              : 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          }`}
                        >
                          <Send className="h-3 w-3" />
                          {att.result_released ? 'Unrelease' : 'Release'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Evaluation Modal */}
      <Modal
        open={Boolean(activeReview)}
        onClose={() => setActiveReview(null)}
        title={
          activeReview
            ? `Evaluate: ${activeReview.student.full_name} — ${activeReview.test.title}`
            : 'Evaluation'
        }
        maxWidthClass="max-w-4xl"
      >
        {activeReview && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 text-white p-4 text-xs">
              <div className="space-y-1">
                <p className="text-sm font-bold">
                  Score: {activeReview.attempt.obtained_marks} / {activeReview.attempt.total_marks} (
                  {activeReview.attempt.percentage}%)
                </p>
                <p className="text-slate-300">
                  Auto: {activeReview.attempt.auto_marks} • Manual: {activeReview.attempt.manual_marks} • Time:{' '}
                  {formatDurationSeconds(activeReview.attempt.time_taken_seconds)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportAttemptPdfReport(activeReview)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-2 font-semibold"
                >
                  <FileDown className="h-4 w-4" /> PDF Report
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleToggleRelease(activeReview.attempt.id, !activeReview.attempt.result_released)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-2 font-semibold"
                >
                  <Send className="h-4 w-4" />
                  {activeReview.attempt.result_released ? 'Hide Result' : 'Release Result'}
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {activeReview.items.map((item, idx) => {
                const draft = item.attempt_answer_id
                  ? draftScores[item.attempt_answer_id] ?? { marks: '0', feedback: '' }
                  : { marks: '0', feedback: '' };

                return (
                  <div
                    key={item.question_id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-[11px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                          Q{idx + 1} • {item.question_type.replace('_', ' ')}
                        </span>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                          {item.question_text}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.is_correct === true && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                        {item.is_correct === false && <XCircle className="h-4 w-4 text-rose-500" />}
                        <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-slate-200">
                          {item.awarded_marks} / {item.max_marks}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
                        <p className="font-semibold text-slate-500 mb-1">Student Response</p>
                        <p className="text-slate-900 dark:text-slate-100 whitespace-pre-line">
                          {item.student_answer || '(Unanswered)'}
                        </p>
                      </div>
                      <div className="rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 p-3">
                        <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                          {item.question_type === 'short_answer' ? 'Expected Answer' : 'Correct Answer'}
                        </p>
                        <p className="text-slate-900 dark:text-slate-100 whitespace-pre-line">
                          {item.question_type === 'short_answer'
                            ? item.expected_answer || '—'
                            : item.correct_answer || '—'}
                        </p>
                        {item.marking_guidelines && (
                          <p className="text-[11px] text-slate-500 mt-1.5">
                            Guidelines: {item.marking_guidelines}
                          </p>
                        )}
                      </div>
                    </div>

                    {item.question_type === 'short_answer' && item.attempt_answer_id && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Marks (Max {item.max_marks})
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={item.max_marks}
                            step={0.5}
                            value={draft.marks}
                            onChange={(e) =>
                              setDraftScores((prev) => ({
                                ...prev,
                                [item.attempt_answer_id!]: { ...draft, marks: e.target.value },
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Teacher Feedback
                          </label>
                          <input
                            type="text"
                            value={draft.feedback}
                            onChange={(e) =>
                              setDraftScores((prev) => ({
                                ...prev,
                                [item.attempt_answer_id!]: { ...draft, feedback: e.target.value },
                              }))
                            }
                            placeholder="Add constructive feedback..."
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={savingItem === item.attempt_answer_id}
                          onClick={() =>
                            handleSaveManualGrade(item.attempt_answer_id!, item.max_marks)
                          }
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingItem === item.attempt_answer_id ? 'Saving...' : 'Save Grade'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
