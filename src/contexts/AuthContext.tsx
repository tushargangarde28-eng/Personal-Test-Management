import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Profile, TeacherSettings } from '../types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  teacherSettings: TeacherSettings | null;
  loading: boolean;
  isConfigured: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [teacherSettings, setTeacherSettings] = useState<TeacherSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserProfile = useCallback(async (userId: string) => {
    setAuthError(null);
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      setProfile(null);
      setTeacherSettings(null);
      setAuthError(`Profile lookup error (${error.code ?? 'DB'}): ${error.message}`);
      return;
    }

    if (!data) {
      setProfile(null);
      setTeacherSettings(null);
      setAuthError(
        'No profile row exists for this account in public.profiles. Run supabase/seed_teacher.sql in Supabase SQL Editor.'
      );
      return;
    }

    if (!data.is_active) {
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
      setTeacherSettings(null);
      setAuthError('Your account has been deactivated. Contact your teacher.');
      return;
    }

    const typedProfile = data as Profile;
    setProfile(typedProfile);

    if (typedProfile.role === 'teacher') {
      const { data: settingsData } = await supabase
        .from('teacher_settings')
        .select('*')
        .eq('teacher_id', userId)
        .maybeSingle();
      setTeacherSettings((settingsData as TeacherSettings | null) ?? null);
    } else {
      setTeacherSettings(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      await loadUserProfile(data.session.user.id);
    }
  }, [loadUserProfile]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        await loadUserProfile(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        loadUserProfile(nextSession.user.id).finally(() => {
          if (mounted) setLoading(false);
        });
      } else {
        setProfile(null);
        setTeacherSettings(null);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadUserProfile]);

  const signIn = async (email: string, password: string): Promise<{ error: string | null }> => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase environment variables are not configured yet.' };
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      return { error: error.message };
    }
    if (data.user) {
      await loadUserProfile(data.user.id);
    }
    return { error: null };
  };

  const signOut = async () => {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith('exam_queue_')) {
        sessionStorage.removeItem(k);
      }
    }
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setTeacherSettings(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        teacherSettings,
        loading,
        isConfigured: isSupabaseConfigured,
        authError,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
