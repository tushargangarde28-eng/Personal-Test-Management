import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  ClipboardCheck,
  CheckCircle2,
  Clock,
  Award,
  Users,
  PlusCircle,
  Upload,
  Send,
  History,
  FileDown,
  ArrowRight,
  CalendarClock,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { StatusBadge } from '../../components/common/StatusBadge';
import { formatDateTimeIST, formatDateIST } from '../../lib/date';
import { resolveAssignmentDisplayStatus } from '../../lib/grading';
import type { AssignmentRecord, AttemptRecord, Profile, TestRecord } from '../../types/database';

interface DashboardData {
  tests: TestRecord[];
  assignments: (AssignmentRecord & { tests: TestRecord; student: Profile })[];
  attempts: (AttemptRecord & { assignments: AssignmentRecord & { tests: TestRecord; student: Profile } })[];
  studentCount: number;
}

export function TeacherDashboardPage() {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardData>({
    tests: [],
    assignments: [],
    attempts: [],
    studentCount: 0,
  });

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      const [testsRes, assignRes, attemptsRes, studentsRes] = await Promise.all([
        supabase
          .from('tests')
          .select('*')
          .eq('teacher_id', user!.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('assignments')
          .select('*, tests!inner(*), student:profiles!assignments_student_id_fkey(*)')
          .eq('assigned_by', user!.id)
          .order('deadline', { ascending: true }),
        supabase
          .from('attempts')
          .select('*, assignments!inner(*, tests!inner(*), student:profiles!assignments_student_id_fkey(*))')
          .order('submitted_at', { ascending: false, nullsFirst: false })
          .limit(30),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
      ]);

      if (!active) return;

      setData({
        tests: (testsRes.data as TestRecord[]) ?? [],
        assignments: (assignRes.data as DashboardData['assignments']) ?? [],
        attempts: (attemptsRes.data as DashboardData['attempts']) ?? [],
        studentCount: studentsRes.count ?? 0,
      });
      setLoading(false);
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, [user]);

  if (loading) {
    return <LoadingSpinner label="Loading teacher dashboard..." />;
  }

  const submittedAttempts = data.attempts.filter((a) => a.status !== 'in_progress');
  const completedAttempts = data.attempts.filter((a) => a.status === 'completed');
  const pendingAssignments = data.assignments.filter((a) => {
    const st = resolveAssignmentDisplayStatus(a);
    return st === 'scheduled' || st === 'available' || st === 'in_progress' || st === 'needs_evaluation';
  });

  const avgScore =
    submittedAttempts.length > 0
      ? Math.round(
          (submittedAttempts.reduce((sum, a) => sum + Number(a.percentage || 0), 0) /
            submittedAttempts.length) *
            10
        ) / 10
      : 0;

  const upcomingDeadlines = data.assignments
    .filter((a) => {
      const st = resolveAssignmentDisplayStatus(a);
      return st === 'available' || st === 'scheduled' || st === 'in_progress';
    })
    .slice(0, 5);

  const studentPerfMap = new Map<string, { name: string; totalPct: number; count: number }>();
  for (const att of submittedAttempts) {
    const student = att.assignments?.student;
    if (!student) continue;
    const prev = studentPerfMap.get(student.id) ?? { name: student.full_name, totalPct: 0, count: 0 };
    prev.totalPct += Number(att.percentage || 0);
    prev.count += 1;
    studentPerfMap.set(student.id, prev);
  }
  const studentOverviewData = Array.from(studentPerfMap.values()).map((s) => ({
    name: s.name,
    average: Math.round((s.totalPct / s.count) * 10) / 10,
    tests: s.count,
  }));

  const stats = [
    { label: 'Total Tests', value: data.tests.length, icon: FileText, tone: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400' },
    { label: 'Assigned Tests', value: data.assignments.length, icon: ClipboardCheck, tone: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-400' },
    { label: 'Completed Tests', value: completedAttempts.length, icon: CheckCircle2, tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400' },
    { label: 'Pending Tests', value: pendingAssignments.length, icon: Clock, tone: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-400' },
    { label: 'Average Score', value: `${avgScore}%`, icon: Award, tone: 'text-purple-600 bg-purple-50 dark:bg-purple-950/60 dark:text-purple-400' },
    { label: 'Total Students', value: data.studentCount, icon: Users, tone: 'text-slate-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-300' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Welcome back, {profile?.full_name}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Manage examinations, OCR paper imports, student assignments, and evaluations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/teacher/create-test"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-700 transition-colors"
          >
            <PlusCircle className="h-4 w-4" /> Create New Test
          </Link>
          <Link
            to="/teacher/upload-paper"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> Upload Question Paper
          </Link>
          <Link
            to="/teacher/assignments"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Send className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> Assign Test
          </Link>
          <Link
            to="/teacher/history"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <History className="h-4 w-4 text-slate-500" /> View Test History
          </Link>
          <Link
            to="/teacher/reports"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileDown className="h-4 w-4 text-slate-500" /> View Reports
          </Link>
        </div>
      </div>

      {/* 6 Statistics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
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

      {/* Main Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Tests */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Recent Tests</h2>
            <Link to="/teacher/tests" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline">
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {data.tests.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              No tests created yet. Create one manually or upload a question paper.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.tests.slice(0, 5).map((t) => (
                <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/teacher/tests/${t.id}/edit`}
                      className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 truncate block"
                    >
                      {t.title}
                    </Link>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.subject} • {t.total_marks} marks • {t.duration_minutes} mins
                    </p>
                  </div>
                  <StatusBadge status={t.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Student Submissions */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Recent Student Submissions</h2>
            <Link to="/teacher/evaluation" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline">
              Evaluate <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {submittedAttempts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              No student submissions yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {submittedAttempts.slice(0, 5).map((att) => (
                <div key={att.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {att.assignments?.student?.full_name} — {att.assignments?.tests?.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Submitted {formatDateTimeIST(att.submitted_at)}
                    </p>
                  </div>
                  <StatusBadge status={att.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming Deadlines */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Upcoming Deadlines
            </h2>
            <Link to="/teacher/assignments" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline">
              Manage <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              No upcoming test deadlines.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingDeadlines.map((a) => (
                <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {a.tests?.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Student: {a.student?.full_name} • Due {formatDateTimeIST(a.deadline)}
                    </p>
                  </div>
                  <StatusBadge status={resolveAssignmentDisplayStatus(a)} />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Results */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Recent Results</h2>
            <Link to="/teacher/evaluation" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline">
              All results <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {completedAttempts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Evaluated results will appear here once completed.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {completedAttempts.slice(0, 5).map((att) => (
                <div key={att.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {att.assignments?.tests?.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {att.assignments?.student?.full_name} • {formatDateIST(att.submitted_at)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {att.obtained_marks}/{att.total_marks}
                    </p>
                    <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                      {att.percentage}%
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Student Performance Overview */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Student Performance Overview</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Average percentage across submitted tests</p>
          </div>
          <Link to="/teacher/analytics" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline">
            Detailed Analytics <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {studentOverviewData.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            Insufficient submission data for chart visualization yet.
          </p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={studentOverviewData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                <Tooltip formatter={(v) => [`${v}%`, 'Average Score']} />
                <Bar dataKey="average" fill="#4f46e5" radius={[8, 8, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
