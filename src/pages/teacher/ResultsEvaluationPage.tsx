import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Search,
  ArrowLeft,
  Award,
  Clock,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { ResultScorecardView } from '../../components/results/ResultScorecardView';
import { ResultSummaryCard } from '../../components/results/ResultSummaryCard';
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
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [releaseFilter, setReleaseFilter] = useState('all');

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
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      release ? 'Student can now view their scorecard and has been notified.' : 'Result visibility revoked.',
      'success'
    );
    if (activeReview && activeReview.attempt.id === attemptId) {
      await openEvaluation(attemptId);
    }
    loadAttempts();
  };

  if (loading) return <LoadingSpinner label="Loading submissions & results..." />;

  // Full-width Scorecard & Evaluation Subview
  if (activeReview) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveReview(null)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> Back to All Results & Submissions
          </button>
          <span className="text-xs text-slate-500">
            {activeReview.attempt.result_released ? 'Visible to student' : 'Hidden until released'}
          </span>
        </div>

        <ResultScorecardView
          mode="teacher"
          review={activeReview}
          draftScores={draftScores}
          onDraftChange={(id, next) => setDraftScores((prev) => ({ ...prev, [id]: next }))}
          onSaveGrade={handleSaveManualGrade}
          savingItemId={savingItem}
          onToggleRelease={handleToggleRelease}
        />
      </div>
    );
  }

  const awaitingCount = attempts.filter(
    (a) => a.status === 'awaiting_evaluation' || a.status === 'partially_evaluated'
  ).length;
  const completedCount = attempts.filter((a) => a.status === 'completed').length;
  const releasedCount = attempts.filter((a) => a.result_released).length;
  const avgPct =
    attempts.length > 0
      ? Math.round(
          (attempts.reduce((s, a) => s + Number(a.percentage || 0), 0) / attempts.length) * 10
        ) / 10
      : 0;

  const filtered = attempts.filter((a) => {
    const stName = a.assignments.student.full_name.toLowerCase();
    const testTitle = a.assignments.tests.title.toLowerCase();
    if (search && !stName.includes(search.toLowerCase()) && !testTitle.includes(search.toLowerCase())) {
      return false;
    }
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (releaseFilter === 'released' && !a.result_released) return false;
    if (releaseFilter === 'hidden' && a.result_released) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Results & Manual Evaluation</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Review student scorecards, grade short-answer questions with feedback, and release results.
        </p>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
            <FileText className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white">{attempts.length}</p>
          <p className="text-xs text-slate-500">Total Submissions</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400">
            <Clock className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white">{awaitingCount}</p>
          <p className="text-xs text-slate-500">Needs Manual Grading</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white">
            {releasedCount} / {completedCount}
          </p>
          <p className="text-xs text-slate-500">Released / Completed</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400">
            <Award className="h-4 w-4" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-white">
            {attempts.length > 0 ? `${avgPct}%` : '—'}
          </p>
          <p className="text-xs text-slate-500">Average Score</p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="sm:col-span-2 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student or test name..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Result Statuses</option>
          <option value="awaiting_evaluation">Awaiting Evaluation</option>
          <option value="partially_evaluated">Partially Evaluated</option>
          <option value="completed">Completed</option>
        </select>
        <select
          value={releaseFilter}
          onChange={(e) => setReleaseFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Release States</option>
          <option value="released">Released to Student</option>
          <option value="hidden">Hidden / Unreleased</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No submissions found"
          description="Student exam submissions will appear here automatically once submitted."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map((att) => (
            <ResultSummaryCard
              key={att.id}
              mode="teacher"
              attempt={att}
              test={att.assignments.tests}
              studentName={att.assignments.student.full_name}
              studentEmail={att.assignments.student.email}
              pendingShortCount={pendingCounts[att.id] ?? 0}
              onOpenScorecard={openEvaluation}
              onToggleRelease={handleToggleRelease}
            />
          ))}
        </div>
      )}
    </div>
  );
}
