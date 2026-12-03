import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  PlusCircle,
  Search,
  Edit3,
  Copy,
  Send,
  Trash2,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { formatDateIST } from '../../lib/date';
import type { TestRecord } from '../../types/database';

export function AllTestsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [tests, setTests] = useState<TestRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState<TestRecord | null>(null);

  const loadTests = async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('tests')
      .select('*')
      .eq('teacher_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      showToast('Failed to load tests', error.message, 'error');
    } else {
      setTests((data as TestRecord[]) ?? []);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadTests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleDuplicate = async (t: TestRecord) => {
    const { data, error } = await supabase.rpc('duplicate_test', {
      p_test_id: t.id,
      p_new_title: `${t.title} (Copy)`,
    });
    if (error) {
      showToast('Duplicate failed', error.message, 'error');
    } else {
      showToast('Test duplicated', 'Opened new draft copy.', 'success');
      navigate(`/teacher/tests/${data}/edit`);
    }
  };

  const handleToggleStatus = async (t: TestRecord) => {
    const nextStatus = t.status === 'published' ? 'archived' : 'published';
    const { error } = await supabase.from('tests').update({ status: nextStatus }).eq('id', t.id);
    if (error) {
      showToast('Update failed', error.message, 'error');
    } else {
      showToast('Status updated', `Test marked as ${nextStatus}.`, 'success');
      setTests((prev) => prev.map((x) => (x.id === t.id ? { ...x, status: nextStatus } : x)));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('tests').delete().eq('id', deleteTarget.id);
    if (error) {
      showToast('Delete failed', error.message, 'error');
    } else {
      showToast('Test deleted', `"${deleteTarget.title}" removed.`, 'success');
      setTests((prev) => prev.filter((x) => x.id !== deleteTarget.id));
    }
    setDeleteTarget(null);
  };

  const filtered = tests.filter((t) => {
    const matchesSearch =
      t.title.toLowerCase().includes(search.toLowerCase()) ||
      t.subject.toLowerCase().includes(search.toLowerCase()) ||
      t.topic.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  if (loading) return <LoadingSpinner label="Loading tests..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">All Tests</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage drafts, published examinations, and reusable templates.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/teacher/upload-paper"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> Upload Paper (OCR)
          </Link>
          <Link
            to="/teacher/create-test"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-700"
          >
            <PlusCircle className="h-4 w-4" /> Create Manual Test
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="sm:col-span-2 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, subject, or topic..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="No tests found"
          description="Create a test manually or import an existing PDF/image question paper using OCR."
          action={
            <Link
              to="/teacher/create-test"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Create Test
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((t) => (
            <div
              key={t.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 shadow-xs"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    {t.subject} {t.topic ? `• ${t.topic}` : ''}
                  </span>
                  <StatusBadge status={t.status} />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white line-clamp-2">{t.title}</h3>
                {t.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{t.description}</p>
                )}
                <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                  <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1">
                    {t.total_marks} marks
                  </span>
                  <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1">
                    {t.duration_minutes} mins
                  </span>
                  <StatusBadge status={t.difficulty} />
                  <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 uppercase">
                    {t.source_type}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 pt-1">Created {formatDateIST(t.created_at)}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1">
                  <Link
                    to={`/teacher/tests/${t.id}/edit`}
                    className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Edit Test"
                  >
                    <Edit3 className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(t)}
                    className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Duplicate Test"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(t)}
                    className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Delete Test"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(t)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {t.status === 'published' ? 'Archive' : 'Publish'}
                  </button>
                  {t.status === 'published' && (
                    <Link
                      to={`/teacher/assignments?testId=${t.id}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <Send className="h-3.5 w-3.5" /> Assign
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Test"
        message={`Are you sure you want to delete "${deleteTarget?.title}"? Note: To preserve submitted examination history, avoid deleting tests that already have student submissions.`}
        confirmLabel="Delete Test"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
