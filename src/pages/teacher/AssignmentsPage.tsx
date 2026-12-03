import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Send, ClipboardList, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { formatDateTimeIST, istInputToUTC, toISTInputValue } from '../../lib/date';
import { resolveAssignmentDisplayStatus } from '../../lib/grading';
import type { AssignmentRecord, Profile, TestRecord } from '../../types/database';

type RichAssignment = AssignmentRecord & { tests: TestRecord; student: Profile };

export function AssignmentsPage() {
  const [searchParams] = useSearchParams();
  const initialTestId = searchParams.get('testId') ?? '';
  const { user } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [tests, setTests] = useState<TestRecord[]>([]);
  const [students, setStudents] = useState<Profile[]>([]);
  const [assignments, setAssignments] = useState<RichAssignment[]>([]);

  const [selectedTestId, setSelectedTestId] = useState(initialTestId);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [availableFrom, setAvailableFrom] = useState(() => toISTInputValue(new Date().toISOString()));
  const [deadline, setDeadline] = useState(() =>
    toISTInputValue(new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString())
  );
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [allowResultVisibility, setAllowResultVisibility] = useState(true);
  const [instructions, setInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState<RichAssignment | null>(null);

  const loadAll = async () => {
    if (!user) return;
    setLoading(true);
    const [testsRes, studentsRes, assignRes] = await Promise.all([
      supabase
        .from('tests')
        .select('*')
        .eq('teacher_id', user.id)
        .eq('status', 'published')
        .order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').eq('role', 'student').eq('is_active', true).order('full_name'),
      supabase
        .from('assignments')
        .select('*, tests!inner(*), student:profiles!assignments_student_id_fkey(*)')
        .eq('assigned_by', user.id)
        .order('created_at', { ascending: false }),
    ]);

    const publishedTests = (testsRes.data as TestRecord[]) ?? [];
    setTests(publishedTests);
    setStudents((studentsRes.data as Profile[]) ?? []);
    setAssignments((assignRes.data as RichAssignment[]) ?? []);

    if (initialTestId) {
      const found = publishedTests.find((t) => t.id === initialTestId);
      if (found) {
        setSelectedTestId(found.id);
        setDurationMinutes(found.duration_minutes);
        setInstructions(found.instructions ?? '');
      }
    } else if (publishedTests.length > 0 && !selectedTestId) {
      setSelectedTestId(publishedTests[0].id);
      setDurationMinutes(publishedTests[0].duration_minutes);
      setInstructions(publishedTests[0].instructions ?? '');
    }

    setLoading(false);
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleTestSelect = (id: string) => {
    setSelectedTestId(id);
    const t = tests.find((x) => x.id === id);
    if (t) {
      setDurationMinutes(t.duration_minutes);
      setInstructions(t.instructions ?? '');
    }
  };

  const toggleStudent = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!selectedTestId) {
      showToast('Select a test', 'Only published tests can be assigned.', 'error');
      return;
    }
    if (selectedStudentIds.length === 0) {
      showToast('Select student(s)', 'Choose at least one student.', 'error');
      return;
    }

    const startUTC = istInputToUTC(availableFrom);
    const endUTC = istInputToUTC(deadline);
    if (new Date(endUTC) <= new Date(startUTC)) {
      showToast('Invalid dates', 'Submission deadline must be after available start time.', 'error');
      return;
    }

    setSubmitting(true);
    const nowMs = Date.now();
    const initialStatus = new Date(startUTC).getTime() <= nowMs ? 'available' : 'scheduled';
    const selectedTest = tests.find((t) => t.id === selectedTestId);

    const rows = selectedStudentIds.map((studentId) => ({
      test_id: selectedTestId,
      student_id: studentId,
      assigned_by: user.id,
      available_from: startUTC,
      deadline: endUTC,
      duration_minutes: durationMinutes,
      max_attempts: maxAttempts,
      allow_result_visibility: allowResultVisibility,
      instructions: instructions.trim() || null,
      status: initialStatus,
    }));

    const { data: inserted, error } = await supabase.from('assignments').insert(rows).select('id, student_id');

    if (error) {
      setSubmitting(false);
      showToast('Assignment failed', error.message, 'error');
      return;
    }

    // Create in-app notifications for assigned students
    if (inserted && inserted.length > 0) {
      const notifRows = inserted.map((a) => ({
        user_id: a.student_id,
        title: 'New Test Assigned',
        message: `"${selectedTest?.title ?? 'Examination'}" has been assigned. Deadline: ${formatDateTimeIST(endUTC)}.`,
        type: 'assignment',
        related_id: a.id,
      }));
      await supabase.from('notifications').insert(notifRows);
    }

    setSubmitting(false);
    setSelectedStudentIds([]);
    showToast('Test assigned', `Assigned to ${rows.length} student(s).`, 'success');
    loadAll();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('assignments').delete().eq('id', deleteTarget.id);
    if (error) {
      showToast('Delete failed', error.message, 'error');
    } else {
      showToast('Assignment removed', 'Removed successfully.', 'success');
      setAssignments((prev) => prev.filter((a) => a.id !== deleteTarget.id));
    }
    setDeleteTarget(null);
  };

  if (loading) return <LoadingSpinner label="Loading assignments..." />;

  const filteredAssignments = assignments.filter((a) => {
    if (statusFilter === 'all') return true;
    return resolveAssignmentDisplayStatus(a) === statusFilter;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Test Assignments</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Assign published examinations to one or more students with strict IST schedules.
        </p>
      </div>

      {/* Assign Form */}
      <form
        onSubmit={handleAssign}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-5"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Assign a Published Test</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Select Published Test *
            </label>
            <select
              value={selectedTestId}
              onChange={(e) => handleTestSelect(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {tests.length === 0 && <option value="">No published tests available</option>}
              {tests.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.subject} • {t.total_marks} marks)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Duration (Minutes) *
            </label>
            <input
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 30))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Max Attempts
            </label>
            <input
              type="number"
              min={1}
              max={10}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Available From (IST) *
            </label>
            <input
              type="datetime-local"
              required
              value={availableFrom}
              onChange={(e) => setAvailableFrom(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Submission Deadline (IST) *
            </label>
            <input
              type="datetime-local"
              required
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="lg:col-span-2 flex items-end pb-1">
            <label className="inline-flex items-center gap-2.5 cursor-pointer text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={allowResultVisibility}
                onChange={(e) => setAllowResultVisibility(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Allow student to view detailed result & answer review once released
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Assignment-Specific Instructions (Optional)
          </label>
          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Optional instructions..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Student Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Select Student(s) * ({selectedStudentIds.length} selected)
            </label>
            {students.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedStudentIds(
                    selectedStudentIds.length === students.length ? [] : students.map((s) => s.id)
                  )
                }
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400"
              >
                {selectedStudentIds.length === students.length ? 'Clear all' : 'Select all'}
              </button>
            )}
          </div>

          {students.length === 0 ? (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              No active student accounts found. Add a student in Student Management first.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {students.map((st) => {
                const checked = selectedStudentIds.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer text-sm transition-colors ${
                      checked
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleStudent(st.id)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {st.full_name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{st.email}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || tests.length === 0 || students.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Assigning...' : 'Assign Test'}
          </button>
        </div>
      </form>

      {/* Assignment List */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Assignment List ({filteredAssignments.length})
          </h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="available">Available</option>
            <option value="in_progress">In Progress</option>
            <option value="needs_evaluation">Needs Evaluation</option>
            <option value="evaluated">Evaluated</option>
            <option value="expired">Expired</option>
          </select>
        </div>

        {filteredAssignments.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No assignments found"
            description="Assign a published test to a student above."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Test</th>
                  <th className="py-2.5 pr-4 font-medium">Student</th>
                  <th className="py-2.5 pr-4 font-medium">Available From (IST)</th>
                  <th className="py-2.5 pr-4 font-medium">Deadline (IST)</th>
                  <th className="py-2.5 pr-4 font-medium">Duration / Attempts</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAssignments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                      {a.tests?.title}
                    </td>
                    <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">
                      {a.student?.full_name}
                    </td>
                    <td className="py-3 pr-4 text-slate-500">{formatDateTimeIST(a.available_from)}</td>
                    <td className="py-3 pr-4 text-slate-500">{formatDateTimeIST(a.deadline)}</td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-400">
                      {a.duration_minutes}m • max {a.max_attempts}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge status={resolveAssignmentDisplayStatus(a)} />
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(a)}
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="Delete assignment"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Assignment"
        message={`Remove "${deleteTarget?.tests?.title}" assignment for ${deleteTarget?.student?.full_name}?`}
        confirmLabel="Remove"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
