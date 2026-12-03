import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, Eye, TrendingUp } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { formatDateIST, formatDurationSeconds } from '../../lib/date';
import type { AssignmentRecord, AttemptRecord, TestRecord } from '../../types/database';

type RichStudentAttempt = AttemptRecord & {
  assignments: AssignmentRecord & { tests: TestRecord };
};

export function StudentHistoryPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState<RichStudentAttempt[]>([]);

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

  if (loading) return <LoadingSpinner label="Loading your test history..." />;

  const released = attempts.filter(
    (a) => a.result_released && a.assignments?.allow_result_visibility
  );
  const chartData = [...released]
    .reverse()
    .map((a) => ({
      name: a.assignments.tests.title.slice(0, 18),
      percentage: Number(a.percentage),
      date: formatDateIST(a.submitted_at),
    }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Test History & Performance</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Track your completed examinations and score progression over time.
        </p>
      </div>

      {/* Personal Performance Chart */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
          <TrendingUp className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          Score Improvement Over Time
        </h2>
        {chartData.length < 2 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            At least 2 released test results are required to plot your improvement trend.
          </p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                <Tooltip formatter={(v) => [`${v}%`, 'Score']} />
                <Line
                  type="monotone"
                  dataKey="percentage"
                  stroke="#4f46e5"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {attempts.length === 0 ? (
        <EmptyState
          icon={History}
          title="No submitted attempts yet"
          description="Completed examinations will be permanently recorded here."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Test</th>
                  <th className="px-5 py-3.5 font-medium">Subject</th>
                  <th className="px-5 py-3.5 font-medium">Date</th>
                  <th className="px-5 py-3.5 font-medium">Time Taken</th>
                  <th className="px-5 py-3.5 font-medium">Score</th>
                  <th className="px-5 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 text-right font-medium">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attempts.map((a) => {
                  const canView = a.result_released && a.assignments.allow_result_visibility;
                  return (
                    <tr key={a.id}>
                      <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-slate-100">
                        {a.assignments.tests.title}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 dark:text-slate-400">
                        {a.assignments.tests.subject}
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">{formatDateIST(a.submitted_at)}</td>
                      <td className="px-5 py-3.5 text-slate-500">
                        {formatDurationSeconds(a.time_taken_seconds)}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">
                        {canView ? `${a.obtained_marks}/${a.total_marks} (${a.percentage}%)` : 'Pending Release'}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {canView ? (
                          <Link
                            to={`/student/results/${a.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1.5 font-medium text-indigo-700 dark:text-indigo-300"
                          >
                            <Eye className="h-3.5 w-3.5" /> View
                          </Link>
                        ) : (
                          <span className="text-slate-400">Locked</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
