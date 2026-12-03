import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { History, Search, Copy, ArrowUpDown, Eye } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { formatDateIST, formatDateTimeIST } from '../../lib/date';
import { resolveAssignmentDisplayStatus } from '../../lib/grading';
import type { AssignmentRecord, AttemptRecord, Profile, TestRecord } from '../../types/database';

type HistoryAttempt = AttemptRecord & {
  assignments: AssignmentRecord & { tests: TestRecord; student: Profile };
};

type HistoryAssignment = AssignmentRecord & {
  tests: TestRecord;
  student: Profile;
};

export function TestHistoryPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'attempts' | 'tests' | 'assignments'>('attempts');
  const [attempts, setAttempts] = useState<HistoryAttempt[]>([]);
  const [tests, setTests] = useState<TestRecord[]>([]);
  const [assignments, setAssignments] = useState<HistoryAssignment[]>([]);
  const [students, setStudents] = useState<Profile[]>([]);

  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [topicFilter, setTopicFilter] = useState('all');
  const [studentFilter, setStudentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  useEffect(() => {
    if (!user) return;
    let active = true;

    Promise.all([
      supabase
        .from('attempts')
        .select('*, assignments!inner(*, tests!inner(*), student:profiles!assignments_student_id_fkey(*))')
        .eq('assignments.tests.teacher_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('tests')
        .select('*')
        .eq('teacher_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('assignments')
        .select('*, tests!inner(*), student:profiles!assignments_student_id_fkey(*)')
        .eq('assigned_by', user.id)
        .order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').eq('role', 'student').order('full_name'),
    ]).then(([attRes, testsRes, assignRes, stRes]) => {
      if (!active) return;
      setAttempts((attRes.data as HistoryAttempt[]) ?? []);
      setTests((testsRes.data as TestRecord[]) ?? []);
      setAssignments((assignRes.data as HistoryAssignment[]) ?? []);
      setStudents((stRes.data as Profile[]) ?? []);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [user]);

  const handleDuplicateTest = async (testId: string, title: string) => {
    const { data, error } = await supabase.rpc('duplicate_test', {
      p_test_id: testId,
      p_new_title: `${title} (Copy)`,
    });
    if (error) {
      showToast('Duplicate failed', error.message, 'error');
    } else {
      showToast('Test duplicated', 'Created a new editable draft.', 'success');
      navigate(`/teacher/tests/${data}/edit`);
    }
  };

  if (loading) return <LoadingSpinner label="Loading test history..." />;

  const subjects = Array.from(new Set(tests.map((t) => t.subject))).sort();
  const topics = Array.from(new Set(tests.map((t) => t.topic).filter(Boolean))).sort();

  const matchesDateRange = (iso: string | null) => {
    if (!iso) return !dateFrom && !dateTo;
    const d = iso.slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const sortByDate = <T extends { created_at: string }>(arr: T[]) =>
    [...arr].sort((a, b) => {
      const diff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      return sortOrder === 'newest' ? diff : -diff;
    });

  const filteredAttempts = sortByDate(
    attempts.filter((a) => {
      const test = a.assignments.tests;
      const st = a.assignments.student;
      if (
        search &&
        !test.title.toLowerCase().includes(search.toLowerCase()) &&
        !st.full_name.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (subjectFilter !== 'all' && test.subject !== subjectFilter) return false;
      if (topicFilter !== 'all' && test.topic !== topicFilter) return false;
      if (studentFilter !== 'all' && st.id !== studentFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!matchesDateRange(a.submitted_at ?? a.created_at)) return false;
      return true;
    })
  );

  const filteredTests = sortByDate(
    tests.filter((t) => {
      if (
        search &&
        !t.title.toLowerCase().includes(search.toLowerCase()) &&
        !t.subject.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (subjectFilter !== 'all' && t.subject !== subjectFilter) return false;
      if (topicFilter !== 'all' && t.topic !== topicFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!matchesDateRange(t.created_at)) return false;
      return true;
    })
  );

  const filteredAssignments = sortByDate(
    assignments.filter((a) => {
      const effStatus = resolveAssignmentDisplayStatus(a);
      if (
        search &&
        !a.tests.title.toLowerCase().includes(search.toLowerCase()) &&
        !a.student.full_name.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (subjectFilter !== 'all' && a.tests.subject !== subjectFilter) return false;
      if (topicFilter !== 'all' && a.tests.topic !== topicFilter) return false;
      if (studentFilter !== 'all' && a.student_id !== studentFilter) return false;
      if (statusFilter !== 'all' && effStatus !== statusFilter) return false;
      if (!matchesDateRange(a.created_at)) return false;
      return true;
    })
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Complete Test History</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Permanent archive of all created tests, assignments, attempts, and evaluations.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <ArrowUpDown className="h-4 w-4" />
          Sort: {sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'attempts', label: `Examination Attempts (${attempts.length})` },
            { id: 'tests', label: `All Created Tests (${tests.length})` },
            { id: 'assignments', label: `Assigned & Expired (${assignments.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setStatusFilter('all');
            }}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              tab === item.id
                ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="lg:col-span-2 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search test or student..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={topicFilter}
          onChange={(e) => setTopicFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Topics</option>
          {topics.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        {tab !== 'tests' ? (
          <select
            value={studentFilter}
            onChange={(e) => setStudentFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Students</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>
        ) : (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        )}

        <div className="flex gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-1/2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-2 text-[11px] text-slate-900 dark:text-slate-100"
            title="From Date"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-1/2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-2 text-[11px] text-slate-900 dark:text-slate-100"
            title="To Date"
          />
        </div>
      </div>

      {/* Table Area */}
      {tab === 'attempts' &&
        (filteredAttempts.length === 0 ? (
          <EmptyState
            icon={History}
            title="No matching attempts"
            description="Adjust filters or wait for student examination attempts."
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Test</th>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Subject</th>
                    <th className="px-4 py-3 font-medium">Submitted (IST)</th>
                    <th className="px-4 py-3 font-medium">Marks</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAttempts.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {a.assignments.tests.title}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {a.assignments.student.full_name}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{a.assignments.tests.subject}</td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatDateTimeIST(a.submitted_at ?? a.started_at)}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                        {a.obtained_marks}/{a.total_marks} ({a.percentage}%)
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => navigate('/teacher/evaluation')}
                          className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400"
                          title="Open in Evaluation"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDuplicateTest(a.assignments.tests.id, a.assignments.tests.title)
                          }
                          className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Duplicate Test as New"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {tab === 'tests' &&
        (filteredTests.length === 0 ? (
          <EmptyState icon={History} title="No matching tests" description="No tests match the active filters." />
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Title</th>
                    <th className="px-4 py-3 font-medium">Subject / Topic</th>
                    <th className="px-4 py-3 font-medium">Marks</th>
                    <th className="px-4 py-3 font-medium">Created (IST)</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Reuse</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTests.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{t.title}</td>
                      <td className="px-4 py-3 text-slate-500">
                        {t.subject} {t.topic ? `• ${t.topic}` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{t.total_marks}</td>
                      <td className="px-4 py-3 text-slate-500">{formatDateIST(t.created_at)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDuplicateTest(t.id, t.title)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                          <Copy className="h-3.5 w-3.5" /> Duplicate as New
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {tab === 'assignments' &&
        (filteredAssignments.length === 0 ? (
          <EmptyState
            icon={History}
            title="No matching assignments"
            description="No assignment records match your filters."
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Test</th>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Deadline (IST)</th>
                    <th className="px-4 py-3 font-medium">Effective Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAssignments.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {a.tests.title}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {a.student.full_name}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDateTimeIST(a.deadline)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={resolveAssignmentDisplayStatus(a)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
    </div>
  );
}
