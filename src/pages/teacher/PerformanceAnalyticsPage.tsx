import { useEffect, useState } from 'react';
import { BarChart3, Award, TrendingUp, CheckCircle2, ArrowDownRight } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { formatDateIST } from '../../lib/date';
import type { AssignmentRecord, AttemptRecord, Profile, TestRecord } from '../../types/database';

type RichAttempt = AttemptRecord & {
  assignments: AssignmentRecord & { tests: TestRecord; student: Profile };
};

const PIE_COLORS = ['#10b981', '#ef4444', '#94a3b8'];

export function PerformanceAnalyticsPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState<RichAttempt[]>([]);
  const [students, setStudents] = useState<Profile[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('all');

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([
      supabase
        .from('attempts')
        .select('*, assignments!inner(*, tests!inner(*), student:profiles!assignments_student_id_fkey(*))')
        .eq('assignments.tests.teacher_id', user.id)
        .neq('status', 'in_progress')
        .order('submitted_at', { ascending: true }),
      supabase.from('profiles').select('*').eq('role', 'student').order('full_name'),
    ]).then(([attRes, stRes]) => {
      if (!active) return;
      setAttempts((attRes.data as RichAttempt[]) ?? []);
      setStudents((stRes.data as Profile[]) ?? []);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user]);

  if (loading) return <LoadingSpinner label="Computing performance analytics..." />;

  const filtered = attempts.filter(
    (a) => selectedStudentId === 'all' || a.student_id === selectedStudentId
  );

  if (filtered.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Performance Analytics</h1>
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="all">All Students</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>
        </div>
        <EmptyState
          icon={BarChart3}
          title="Insufficient data for analytics"
          description="Analytics charts will automatically populate once students submit completed examinations."
        />
      </div>
    );
  }

  const percentages = filtered.map((a) => Number(a.percentage || 0));
  const avgScore = Math.round((percentages.reduce((s, v) => s + v, 0) / percentages.length) * 100) / 100;
  const highestScore = Math.max(...percentages);
  const lowestScore = Math.min(...percentages);

  // Improvement over time & test-wise marks
  const timelineData = filtered.map((a) => ({
    label: `${a.assignments.tests.title.slice(0, 14)} (${formatDateIST(a.submitted_at)})`,
    percentage: Number(a.percentage),
    obtained: Number(a.obtained_marks),
    total: Number(a.total_marks),
    minutes: Math.round((a.time_taken_seconds ?? 0) / 60),
  }));

  // Subject-wise performance
  const subjectMap = new Map<string, { sum: number; count: number }>();
  for (const a of filtered) {
    const subj = a.assignments.tests.subject;
    const prev = subjectMap.get(subj) ?? { sum: 0, count: 0 };
    prev.sum += Number(a.percentage || 0);
    prev.count += 1;
    subjectMap.set(subj, prev);
  }
  const subjectData = Array.from(subjectMap.entries()).map(([subject, v]) => ({
    subject,
    average: Math.round((v.sum / v.count) * 100) / 100,
    attempts: v.count,
  }));

  // Topic-wise performance
  const topicMap = new Map<string, { sum: number; count: number }>();
  for (const a of filtered) {
    const topic = a.assignments.tests.topic || 'General';
    const prev = topicMap.get(topic) ?? { sum: 0, count: 0 };
    prev.sum += Number(a.percentage || 0);
    prev.count += 1;
    topicMap.set(topic, prev);
  }
  const topicData = Array.from(topicMap.entries()).map(([topic, v]) => ({
    topic,
    average: Math.round((v.sum / v.count) * 100) / 100,
    attempts: v.count,
  }));

  // Correct vs Incorrect vs Unanswered
  const totalCorrect = filtered.reduce((s, a) => s + a.correct_count, 0);
  const totalIncorrect = filtered.reduce((s, a) => s + a.incorrect_count, 0);
  const totalUnanswered = filtered.reduce((s, a) => s + a.unanswered_count, 0);
  const answerDistribution = [
    { name: 'Correct', value: totalCorrect },
    { name: 'Incorrect', value: totalIncorrect },
    { name: 'Unanswered', value: totalUnanswered },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Performance Analytics</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track score improvement, subject mastery, and time efficiency.
          </p>
        </div>
        <select
          value={selectedStudentId}
          onChange={(e) => setSelectedStudentId(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
        >
          <option value="all">All Students</option>
          {students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.full_name}
            </option>
          ))}
        </select>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
            <Award className="h-4 w-4" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">{avgScore}%</p>
          <p className="text-xs text-slate-500">Overall Average Score</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
            <TrendingUp className="h-4 w-4" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">{highestScore}%</p>
          <p className="text-xs text-slate-500">Highest Score</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400">
            <ArrowDownRight className="h-4 w-4" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">{lowestScore}%</p>
          <p className="text-xs text-slate-500">Lowest Score</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400">
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">{filtered.length}</p>
          <p className="text-xs text-slate-500">Total Submitted Tests</p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Line Chart: Score Improvement */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
            Score Improvement Over Time
          </h2>
          {timelineData.length < 2 ? (
            <p className="text-sm text-slate-500 py-10 text-center">
              At least 2 submitted tests are needed to display an improvement trend line.
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timelineData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => [`${v}%`, 'Score']} />
                  <Line type="monotone" dataKey="percentage" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Bar Chart: Test-wise Marks */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
            Test-wise Marks & Time (Minutes)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timelineData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="obtained" name="Obtained Marks" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                <Bar dataKey="minutes" name="Time Taken (min)" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Subject-wise Performance */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
            Subject-wise Performance
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="subject" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                <Tooltip formatter={(v) => [`${v}%`, 'Average']} />
                <Bar dataKey="average" fill="#0f172a" radius={[8, 8, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Correct vs Incorrect Distribution */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
            Objective Answer Distribution
          </h2>
          {answerDistribution.length === 0 ? (
            <p className="text-sm text-slate-500 py-10 text-center">
              No objective question responses recorded yet.
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={answerDistribution}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={4}
                  >
                    {answerDistribution.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Topic-wise Summary Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3">
          Topic-wise Performance Breakdown
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {topicData.map((t) => (
            <div
              key={t.topic}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5"
            >
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">{t.topic}</p>
              <p className="text-xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">{t.average}%</p>
              <p className="text-[11px] text-slate-500">{t.attempts} attempt(s)</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
