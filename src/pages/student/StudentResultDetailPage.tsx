import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, XCircle, Clock, Award, FileDown } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { StatusBadge } from '../../components/common/StatusBadge';
import { formatDateTimeIST, formatDurationSeconds } from '../../lib/date';
import { exportAttemptPdfReport } from '../../lib/reports/pdfReports';
import type { AttemptReviewPayload } from '../../types/database';

export function StudentResultDetailPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<AttemptReviewPayload | null>(null);

  useEffect(() => {
    if (!attemptId) return;
    let active = true;

    supabase
      .rpc('get_student_attempt_review', { p_attempt_id: attemptId })
      .then(({ data, error: rpcErr }) => {
        if (!active) return;
        if (rpcErr || !data) {
          setError(rpcErr?.message ?? 'Result is not available yet.');
        } else {
          setReview(data as AttemptReviewPayload);
        }
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attemptId]);

  if (loading) return <LoadingSpinner label="Loading result details..." />;

  if (error || !review) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
        <p className="text-sm text-rose-600 dark:text-rose-400">{error ?? 'Result unavailable.'}</p>
        <button
          type="button"
          onClick={() => navigate('/student')}
          className="rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  const { attempt, test, items } = review;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{test.title}</h1>
            <p className="text-xs text-slate-500">
              {test.subject} • Submitted {formatDateTimeIST(attempt.submitted_at)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => exportAttemptPdfReport(review)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white"
        >
          <FileDown className="h-4 w-4" /> Download PDF Report
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <Award className="h-4 w-4 text-indigo-600" /> Score
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {attempt.obtained_marks}/{attempt.total_marks}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Percentage</p>
          <p className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">
            {attempt.percentage}%
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-slate-500" /> Time Taken
          </p>
          <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
            {formatDurationSeconds(attempt.time_taken_seconds)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 mb-1.5">Status</p>
          <StatusBadge status={attempt.status} />
        </div>
      </div>

      {/* Question-wise Breakdown */}
      <div className="space-y-4">
        {items.map((item, idx) => (
          <div
            key={item.question_id}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-4">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Q{idx + 1}. {item.question_text}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                {item.is_correct === true && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                {item.is_correct === false && <XCircle className="h-4 w-4 text-rose-500" />}
                <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-slate-200">
                  {item.awarded_marks} / {item.max_marks}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                <p className="font-semibold text-slate-500 mb-1">Your Answer</p>
                <p className="text-slate-800 dark:text-slate-200 whitespace-pre-line">
                  {item.student_answer || '(Not answered)'}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 p-3">
                <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                  {item.question_type === 'short_answer' ? 'Expected Answer' : 'Correct Answer'}
                </p>
                <p className="text-slate-800 dark:text-slate-200 whitespace-pre-line">
                  {item.question_type === 'short_answer'
                    ? item.expected_answer || 'Evaluated manually by teacher'
                    : item.correct_answer || '—'}
                </p>
              </div>
            </div>

            {item.teacher_feedback && (
              <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 p-3 text-xs text-indigo-900 dark:text-indigo-200">
                <span className="font-semibold">Teacher Feedback: </span>
                {item.teacher_feedback}
              </div>
            )}

            {item.explanation && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold">Explanation: </span>
                {item.explanation}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
