import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, PlayCircle, Clock, CheckCircle2, Award, Calendar, FileText, TrendingUp, ClipboardList, ArrowRight, Hourglass } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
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
import { ResultSummaryCard } from '../../components/results/ResultSummaryCard';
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

  if (loading) return <LoadingSpinner label="Loading your dashboard..." />;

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

  const allSubmittedAttempts = assignments.flatMap((a) =>
    (a.attempts ?? [])
      .filter((att) => att.status !== 'in_progress')
      .map((att) => ({ ...att, test: a.tests, assignment: a }))
  );

  const releasedAttempts = allSubmittedAttempts
    .filter((att) => att.result_released && att.assignment.allow_result_visibility)
    .sort(
      (a, b) =>
        new Date(b.submitted_at ?? b.created_at).getTime() -
        new Date(a.submitted_at ?? a.created_at).getTime()
    );

  const awaitingReleaseAttempts = allSubmittedAttempts.filter(
    (att) => !att.result_released || !att.assignment.allow_result_visibility
  );

  const avgScore =
    releasedAttempts.length > 0
      ? Math.round(
          (releasedAttempts.reduce((s, r) => s + Number(r.percentage || 0), 0) /
            releasedAttempts.length) *
            10
        ) / 10
      : 0;

  const bestScore =
    releasedAttempts.length > 0
      ? Math.max(...releasedAttempts.map((r) => Number(r.percentage || 0)))
      : 0;

  const trendData = [...releasedAttempts].reverse().map((att) => ({
    name: att.test.title.slice(0, 14),
    score: Number(att.percentage || 0),
    date: formatDateIST(att.submitted_at),
  }));

  const stats = [
    {
      label: 'Assigned Tests',
      value: assignments.length,
      icon: ClipboardList,
      tone: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400',
    },
    {
      label: 'Ready / In Progress',
      value: activeOrPending.length,
      icon: Clock,
      tone: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-400',
    },
    {
      label: 'Completed',
      value: completedAssignments.length,
      icon: CheckCircle2,
      tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400',
    },
    {
      label: 'Released Results',
      value: releasedAttempts.length,
      icon: Award,
      tone: 'text-purple-600 bg-purple-50 dark:bg-purple-950/60 dark:text-purple-400',
    },
    {
      label: 'Average Score',
      value: releasedAttempts.length > 0 ? `${avgScore}%` : '—',
      icon: TrendingUp,
      tone: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-slate-900 dark:bg-indigo-950/85 border border-slate-800 p-6 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-sm">
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-wider text-indigo-300 font-semibold">
            Student Examination Dashboard
          </p>
          <h1 className="text-2xl font-bold">Welcome back, {profile?.full_name}</h1>
          <p className="text-sm text-slate-300">
            {activeOrPending.length > 0
              ? `You have ${activeOrPending.length} examination${
                  activeOrPending.length > 1 ? 's' : ''
                } ready to take.`
              : 'All pending examinations are up to date. Check your results and progress below.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          {activeOrPending[0] && (
            <Link
              to={`/student/exam/${activeOrPending[0].id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
            >
              <PlayCircle className="h-4 w-4" />
              {(activeOrPending[0].attempts ?? []).some((x) => x.status === 'in_progress')
                ? 'Resume Active Exam'
                : 'Start Next Exam'}
            </Link>
          )}
          <Link
            to="/student/results"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
          >
            <Award className="h-4 w-4 text-emerald-400" />
            My Results {releasedAttempts.length > 0 && `(${releasedAttempts.length})`}
          </Link>
        </div>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs"
            >
              <div className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${s.tone}`}>
                <Icon className="h-4 w-4" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">{s.value}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{s.label}</p>
            </div>
          );
        })}
      </div>

      {/* Pending / Active Tests */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Pending & Active Examinations
          </h2>
          {activeOrPending.length > 0 && (
            <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
              {activeOrPending.length} available
            </span>
          )}
        </div>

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
              const hoursLeft = Math.max(
                0,
                Math.round((new Date(a.deadline).getTime() - serverNowMs) / (1000 * 3600))
              );
              const isUrgent = hoursLeft <= 24;

              return (
                <div
                  key={a.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs flex flex-col justify-between gap-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        {a.tests.subject} {a.tests.topic ? `• ${a.tests.topic}` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isUrgent && (
                          <span className="rounded-full bg-rose-100 dark:bg-rose-950/70 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                            Due Soon
                          </span>
                        )}
                        <StatusBadge status={effStatus} />
                      </div>
                    </div>

                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{a.tests.title}</h3>

                    {(a.instructions || a.tests.instructions) && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {a.instructions || a.tests.instructions}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                      <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1">
                        {a.duration_minutes} mins
                      </span>
                      <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1">
                        {a.tests.total_marks} marks
                      </span>
                      <StatusBadge status={a.tests.difficulty} />
                    </div>

                    <p className="text-xs text-rose-600 dark:text-rose-400 font-medium pt-0.5">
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

      {/* Score Trend + Recent Released Results */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Released Results */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Recent Released Results
            </h2>
            <Link
              to="/student/results"
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline"
            >
              All results <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {releasedAttempts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              Released test results and detailed scorecards will appear here once published by your teacher.
            </p>
          ) : (
            <div className="space-y-3">
              {releasedAttempts.slice(0, 2).map((att) => (
                <ResultSummaryCard
                  key={att.id}
                  mode="student"
                  attempt={att}
                  test={att.test}
                  studentName={profile?.full_name}
                  detailHref={`/student/results/${att.id}`}
                />
              ))}
            </div>
          )}
        </section>

        {/* Score Progression Chart */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                My Score Progression
              </h2>
              <p className="text-xs text-slate-500">
                {releasedAttempts.length > 0
                  ? `Best Score: ${bestScore}% • Average: ${avgScore}%`
                  : 'Track your improvement across released tests'}
              </p>
            </div>
            <Link
              to="/student/history"
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline"
            >
              History <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {trendData.length < 2 ? (
            <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              At least 2 released results are needed to plot your personal score progression chart.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData}>
                  <defs>
                    <linearGradient id="studentScoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => [`${v}%`, 'Score']} />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#studentScoreGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Upcoming & Awaiting Evaluation/Release */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Calendar className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            Upcoming Scheduled Tests
          </h2>
          {upcoming.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
              No upcoming scheduled tests.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcoming.map((a) => (
                <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {a.tests.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {a.tests.subject} • Opens {formatDateTimeIST(a.available_from)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 shrink-0">
                    <Lock className="h-3 w-3" /> Scheduled
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Hourglass className="h-4 w-4 text-purple-600 dark:text-purple-400" />
            Submitted — Awaiting Evaluation / Release
          </h2>
          {awaitingReleaseAttempts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
              All your submitted tests have been released or none are pending.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {awaitingReleaseAttempts.map((att) => (
                <div key={att.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {att.test.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      Submitted {formatDateTimeIST(att.submitted_at)}
                    </p>
                  </div>
                  <StatusBadge status={att.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
