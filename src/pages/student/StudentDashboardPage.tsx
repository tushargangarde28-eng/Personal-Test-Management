import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PlayCircle,
  Clock,
  CheckCircle2,
  Award,
  Calendar,
  FileText,
  Lock,
  Eye,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { formatDateTimeIST, formatDateIST } from '../../lib/date';
import { resolveAssignmentDisplayStatus } from '../../lib/grading';
import type { AssignmentRecord, AttemptRecord, TestRecord } from '../../types/database';

type StudentAssignment = AssignmentRecord & { tests: TestRecord; attempts: AttemptRecord[] };

export function StudentDashboardPage() {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [assignments, setAssignments] = useState<StudentAssignment[]>([]);
  const [serverNowMs, setServerNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadData() {
      setLoading(true);
      const [serverTimeRes, assignRes] = await Promise.all([
        supabase.rpc('get_server_time'),
        supabase
          .from('assignments')
          .select('*, tests!inner(*), attempts(*)')
          .eq('student_id', user!.id)
          .order('deadline', { ascending: true }),
      ]);

      if (!active) return;

      if (serverTimeRes.data) {
        setServerNowMs(new Date(serverTimeRes.data as string).getTime());
      }
      setAssignments((assignRes.data as StudentAssignment[]) ?? []);
      setLoading(false);
    }

    loadData();
    return () => {
      active = false;
    };
  }, [user]);

  if (loading) return <LoadingSpinner label="Loading your tests..." />;

  const activeOrPending = assignments.filter((a) => {
    const st = resolveAssignmentDisplayStatus(a, serverNowMs);
    return st === 'available' || st === 'in_progress';
  });

  const upcoming = assignments.filter(
    (a) => resolveAssignmentDisplayStatus(a, serverNowMs) === 'scheduled'
  );

  const completedAssignments = assignments.filter((a) => {
    const st = resolveAssignmentDisplayStatus(a, serverNowMs);
    return st === 'submitted' || st === 'needs_evaluation' || st === 'evaluated';
  });

  const releasedAttempts = assignments
    .flatMap((a) =>
      (a.attempts ?? [])
        .filter((att) => att.result_released && a.allow_result_visibility)
        .map((att) => ({ ...att, test: a.tests, assignment: a }))
    )
    .sort((a, b) => new Date(b.submitted_at ?? b.created_at).getTime() - new Date(a.submitted_at ?? a.created_at).getTime());

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-slate-900 dark:bg-indigo-950/80 border border-slate-800 p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-indigo-300 font-semibold">Student Portal</p>
          <h1 className="text-2xl font-bold mt-1">Welcome, {profile?.full_name}</h1>
          <p className="text-sm text-slate-300 mt-1">
            Review your assigned examinations, deadlines, and released results.
          </p>
        </div>
        <div className="flex gap-3 text-center">
          <div className="rounded-xl bg-slate-800/80 px-4 py-2.5">
            <p className="text-xl font-bold">{activeOrPending.length}</p>
            <p className="text-[11px] text-slate-300">Pending</p>
          </div>
          <div className="rounded-xl bg-slate-800/80 px-4 py-2.5">
            <p className="text-xl font-bold">{upcoming.length}</p>
            <p className="text-[11px] text-slate-300">Upcoming</p>
          </div>
          <div className="rounded-xl bg-slate-800/80 px-4 py-2.5">
            <p className="text-xl font-bold">{completedAssignments.length}</p>
            <p className="text-[11px] text-slate-300">Completed</p>
          </div>
        </div>
      </div>

      {/* Pending / Available Tests */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Clock className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          Pending & Available Tests
        </h2>

        {activeOrPending.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No active tests right now"
            description="When your teacher assigns a new examination within its availability window, it will appear here."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeOrPending.map((a) => {
              const effStatus = resolveAssignmentDisplayStatus(a, serverNowMs);
              const inProgress = (a.attempts ?? []).some((att) => att.status === 'in_progress');
              return (
                <div
                  key={a.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        {a.tests.subject} {a.tests.topic ? `• ${a.tests.topic}` : ''}
                      </span>
                      <StatusBadge status={effStatus} />
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{a.tests.title}</h3>
                    {(a.instructions || a.tests.instructions) && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {a.instructions || a.tests.instructions}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                      <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1">
                        Duration: {a.duration_minutes} mins
                      </span>
                      <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1">
                        Marks: {a.tests.total_marks}
                      </span>
                    </div>
                    <p className="text-xs text-rose-600 dark:text-rose-400 font-medium pt-1">
                      Deadline: {formatDateTimeIST(a.deadline)}
                    </p>
                  </div>

                  <Link
                    to={`/student/exam/${a.id}`}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                  >
                    <PlayCircle className="h-4 w-4" />
                    {inProgress ? 'Resume Examination' : 'Start Examination'}
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upcoming Scheduled Tests */}
      {upcoming.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            Upcoming Scheduled Tests
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcoming.map((a) => (
              <div
                key={a.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">{a.tests.subject}</p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{a.tests.title}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Opens: {formatDateTimeIST(a.available_from)} • Due: {formatDateTimeIST(a.deadline)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-500">
                  <Lock className="h-3.5 w-3.5" /> Scheduled
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Results & Completed Tests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Recent Released Results
          </h2>
          {releasedAttempts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Released test results will appear here once your teacher publishes them.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {releasedAttempts.slice(0, 5).map((att) => (
                <div key={att.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {att.test.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {att.test.subject} • {formatDateIST(att.submitted_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {att.obtained_marks}/{att.total_marks}
                      </p>
                      <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        {att.percentage}%
                      </p>
                    </div>
                    <Link
                      to={`/student/results/${att.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" /> Review
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <CheckCircle2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            All Assigned & Completed Tests
          </h2>
          {assignments.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              No test assignments recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {assignments.slice(0, 6).map((a) => {
                const st = resolveAssignmentDisplayStatus(a, serverNowMs);
                const latestAttempt = (a.attempts ?? []).slice(-1)[0];
                return (
                  <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {a.tests.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        Due {formatDateTimeIST(a.deadline)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={st} />
                      {latestAttempt?.result_released && a.allow_result_visibility && (
                        <Link
                          to={`/student/results/${latestAttempt.id}`}
                          className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          View
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
