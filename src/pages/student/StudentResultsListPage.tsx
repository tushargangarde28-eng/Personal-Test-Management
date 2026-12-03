import { useEffect, useState } from 'react';
import { Award, Search, Lock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ResultSummaryCard } from '../../components/results/ResultSummaryCard';
import { formatDateTimeIST } from '../../lib/date';
import type { AssignmentRecord, AttemptRecord, TestRecord } from '../../types/database';

type RichStudentAttempt = AttemptRecord & {
  assignments: AssignmentRecord & { tests: TestRecord };
};

export function StudentResultsListPage() {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState<RichStudentAttempt[]>([]);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');

  useEffect(() => {
    if (!user) return;
    supabase
      .from('attempts')
      .select('*, assignments!inner(*, tests!inner(*))')
      .eq('student_id', user.id)
      .neq('status', 'in_progress')
      .order('submitted_at', { ascending: false })
      .then(({ data }) => {
        setAttempts((data as RichStudentAttempt[]) ?? []);
        setLoading(false);
      });
  }, [user]);

  if (loading) return <LoadingSpinner label="Loading your results..." />;

  const subjects = Array.from(new Set(attempts.map((a) => a.assignments.tests.subject))).sort();

  const filtered = attempts.filter((a) => {
    const t = a.assignments.tests;
    if (
      search &&
      !t.title.toLowerCase().includes(search.toLowerCase()) &&
      !t.subject.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    if (subjectFilter !== 'all' && t.subject !== subjectFilter) return false;
    return true;
  });

  const released = filtered.filter((a) => a.result_released && a.assignments.allow_result_visibility);
  const pending = filtered.filter((a) => !a.result_released || !a.assignments.allow_result_visibility);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Examination Results</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          View your released scorecards, accuracy breakdown, answer keys, teacher feedback, and PDF reports.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="sm:col-span-2 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by test title or subject..."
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
      </div>

      {/* Released Scorecards (Exact Same Card UI as Teacher Side) */}
      {released.length === 0 ? (
        <EmptyState
          icon={Award}
          title="No released results yet"
          description="Once your teacher evaluates and releases a test result, its full scorecard will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {released.map((att) => (
            <ResultSummaryCard
              key={att.id}
              mode="student"
              attempt={att}
              test={att.assignments.tests}
              studentName={profile?.full_name}
              studentEmail={profile?.email}
              detailHref={`/student/results/${att.id}`}
            />
          ))}
        </div>
      )}

      {/* Pending / Unreleased Submissions (No scores/counts leaked) */}
      {pending.length > 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Lock className="h-4 w-4 text-slate-400" />
            Submitted — Pending Teacher Evaluation / Release ({pending.length})
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pending.map((att) => (
              <div key={att.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {att.assignments.tests.title}
                  </p>
                  <p className="text-slate-500">
                    {att.assignments.tests.subject} • Submitted {formatDateTimeIST(att.submitted_at)}
                  </p>
                </div>
                <StatusBadge status={att.status} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
