import React, { useEffect, useState } from 'react';
import { UserPlus, Users, Search, ShieldAlert, CheckCircle2, Ban } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../contexts/ToastContext';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { formatDateIST } from '../../lib/date';
import type { Profile } from '../../types/database';

export function StudentManagementPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<Profile[]>([]);
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [edgeFallbackNote, setEdgeFallbackNote] = useState<string | null>(null);

  const loadStudents = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'student')
      .order('created_at', { ascending: false });

    if (error) {
      showToast('Failed to load students', error.message, 'error');
    } else {
      setStudents((data as Profile[]) ?? []);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadStudents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setEdgeFallbackNote(null);

    if (!fullName.trim() || !email.trim() || password.length < 8) {
      showToast('Invalid details', 'Full name, valid email, and password (8+ chars) required.', 'error');
      return;
    }

    setCreating(true);
    const { data, error } = await supabase.functions.invoke('manage-users', {
      body: {
        action: 'create_student',
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
      },
    });
    setCreating(false);

    if (error || data?.error) {
      const msg = data?.error || error?.message || 'Edge Function unavailable';
      setEdgeFallbackNote(
        `Could not reach the "manage-users" Edge Function (${msg}). To add a student without deploying the Edge Function, open Supabase Dashboard -> Authentication -> Users -> Add User with email "${email.trim()}" (Auto Confirm checked). The database trigger automatically assigns the student role.`
      );
      return;
    }

    showToast('Student account created', `${fullName} can now sign in.`, 'success');
    setFullName('');
    setEmail('');
    setPassword('');
    setCreateOpen(false);
    loadStudents();
  };

  const toggleActive = async (student: Profile) => {
    const nextActive = !student.is_active;
    const { error } = await supabase
      .from('profiles')
      .update({ is_active: nextActive })
      .eq('id', student.id);

    if (error) {
      showToast('Update failed', error.message, 'error');
      return;
    }
    setStudents((prev) =>
      prev.map((s) => (s.id === student.id ? { ...s, is_active: nextActive } : s))
    );
    showToast(
      nextActive ? 'Student activated' : 'Student deactivated',
      `${student.full_name} is now ${nextActive ? 'active' : 'inactive'}.`,
      'success'
    );
  };

  const filtered = students.filter(
    (s) =>
      s.full_name.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <LoadingSpinner label="Loading students..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Student Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create authorized student accounts and control platform access.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEdgeFallbackNote(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-700"
        >
          <UserPlus className="h-4 w-4" /> Add Student Account
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search students by name or email..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No students found"
          description="Add your first student account to begin assigning tests and tracking performance."
          action={
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Add Student
            </button>
          }
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Student Name</th>
                  <th className="px-5 py-3.5 font-medium">Email</th>
                  <th className="px-5 py-3.5 font-medium">Role</th>
                  <th className="px-5 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 font-medium">Joined</th>
                  <th className="px-5 py-3.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-slate-100">
                      {s.full_name}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-400">{s.email}</td>
                    <td className="px-5 py-3.5 capitalize text-slate-600 dark:text-slate-400">{s.role}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={s.is_active ? 'active' : 'inactive'} />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{formatDateIST(s.created_at)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleActive(s)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                          s.is_active
                            ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                            : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        }`}
                      >
                        {s.is_active ? (
                          <>
                            <Ban className="h-3.5 w-3.5" /> Deactivate
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Activate
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Student Account" maxWidthClass="max-w-md">
        <form onSubmit={handleCreateStudent} className="space-y-4">
          {edgeFallbackNote && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{edgeFallbackNote}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@example.com"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Initial Password (min 8 chars) *
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create Student'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
