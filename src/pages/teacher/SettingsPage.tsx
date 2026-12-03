import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, LogOut } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';

export function SettingsPage() {
  const { user, profile, teacherSettings, refreshProfile, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [defaultDuration, setDefaultDuration] = useState(
    teacherSettings?.default_duration_minutes ?? 60
  );
  const [defaultMarks, setDefaultMarks] = useState(
    teacherSettings?.default_marks_per_question ?? 1
  );
  const [defaultInstructions, setDefaultInstructions] = useState(
    teacherSettings?.default_instructions ??
      'Read every question carefully before answering. Your progress is automatically saved.'
  );
  const [timezone] = useState(teacherSettings?.timezone ?? 'Asia/Kolkata');
  const [savingGeneral, setSavingGeneral] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !fullName.trim()) return;
    setSavingGeneral(true);

    const [profRes, setRes] = await Promise.all([
      supabase.from('profiles').update({ full_name: fullName.trim() }).eq('id', user.id),
      supabase.from('teacher_settings').upsert({
        teacher_id: user.id,
        default_duration_minutes: Math.max(1, Number(defaultDuration) || 60),
        default_marks_per_question: Math.max(0.5, Number(defaultMarks) || 1),
        default_instructions: defaultInstructions.trim(),
        timezone,
        theme,
      }),
    ]);

    setSavingGeneral(false);
    if (profRes.error || setRes.error) {
      showToast('Save failed', profRes.error?.message || setRes.error?.message, 'error');
      return;
    }

    await refreshProfile();
    showToast('Settings saved', 'Your preferences have been updated.', 'success');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8 || newPassword !== confirmPassword) {
      showToast('Invalid password', 'Passwords must match and be at least 8 characters.', 'error');
      return;
    }
    setSavingPw(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setSavingPw(false);
    if (error) {
      showToast('Password update failed', error.message, 'error');
    } else {
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated', 'Your password has been changed.', 'success');
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Teacher Settings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure profile, examination defaults, theme, and security.
          </p>
        </div>
        <Link
          to="/teacher/students"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> Manage Students
        </Link>
      </div>

      <form
        onSubmit={handleSaveGeneral}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Profile & Examination Defaults
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Email Address
            </label>
            <input
              type="email"
              readOnly
              value={profile?.email ?? ''}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 px-3.5 py-2 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Default Test Duration (Minutes)
            </label>
            <input
              type="number"
              min={1}
              max={600}
              value={defaultDuration}
              onChange={(e) => setDefaultDuration(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Default Marks per Question
            </label>
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={defaultMarks}
              onChange={(e) => setDefaultMarks(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Theme Selection
            </label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Display Timezone & Date Format
            </label>
            <input
              type="text"
              readOnly
              value={`${timezone} (DD/MM/YYYY)`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 px-3.5 py-2 text-sm text-slate-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Default Examination Instructions
          </label>
          <textarea
            rows={3}
            value={defaultInstructions}
            onChange={(e) => setDefaultInstructions(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <button
          type="submit"
          disabled={savingGeneral}
          className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white"
        >
          {savingGeneral ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      <form
        onSubmit={handleChangePassword}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Change Password</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Confirm Password
            </label>
            <input
              type="password"
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingPw}
          className="rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
        >
          {savingPw ? 'Updating...' : 'Update Password'}
        </button>
      </form>

      <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Session Logout</h2>
          <p className="text-xs text-slate-500">Sign out of your Teacher Admin session on this device.</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-semibold text-white"
        >
          <LogOut className="h-4 w-4" /> Logout
        </button>
      </div>
    </div>
  );
}
