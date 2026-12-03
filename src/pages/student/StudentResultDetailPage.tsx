import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { ResultScorecardView } from '../../components/results/ResultScorecardView';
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

  if (loading) return <LoadingSpinner label="Loading result scorecard..." />;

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

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => navigate('/student/results')}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to My Results
      </button>

      <ResultScorecardView mode="student" review={review} />
    </div>
  );
}
