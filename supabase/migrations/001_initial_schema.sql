-- ============================================================================
-- 001_initial_schema.sql
-- Personal Online Test Management System - Core PostgreSQL Schema
-- All timestamps stored in UTC (timestamptz) and formatted to Asia/Kolkata in UI.
-- ============================================================================

-- Helper trigger function for updated_at columns
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Profiles (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) > 0),
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('teacher', 'student')),
  is_active boolean NOT NULL DEFAULT true,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent any client from escalating their own or another user's role via direct SQL updates
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- Only allow role changes when executed by service_role / postgres admin (auth.uid() IS NULL)
    IF auth.uid() IS NOT NULL THEN
      RAISE EXCEPTION 'Security violation: role cannot be modified by authenticated clients';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_role_escalation();

-- 2. Teacher Settings
CREATE TABLE IF NOT EXISTS public.teacher_settings (
  teacher_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  default_duration_minutes integer NOT NULL DEFAULT 60 CHECK (default_duration_minutes > 0 AND default_duration_minutes <= 600),
  default_marks_per_question numeric(6,2) NOT NULL DEFAULT 1.00 CHECK (default_marks_per_question > 0),
  default_instructions text NOT NULL DEFAULT 'Read every question carefully before answering. Your progress is automatically saved. Ensure you submit before the timer expires.',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_teacher_settings_updated_at
  BEFORE UPDATE ON public.teacher_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Trigger on auth.users to automatically create profile securely
-- Role is read ONLY from raw_app_meta_data (admin-only), NEVER raw_user_meta_data
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_name text;
BEGIN
  v_role := COALESCE(new.raw_app_meta_data->>'role', 'student');
  IF v_role NOT IN ('teacher', 'student') THEN
    v_role := 'student';
  END IF;

  v_name := COALESCE(
    NULLIF(trim(new.raw_user_meta_data->>'full_name'), ''),
    split_part(new.email, '@', 1)
  );

  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (new.id, v_name, new.email, v_role)
  ON CONFLICT (id) DO NOTHING;

  IF v_role = 'teacher' THEN
    INSERT INTO public.teacher_settings (teacher_id)
    VALUES (new.id)
    ON CONFLICT (teacher_id) DO NOTHING;
  END IF;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Tests
CREATE TABLE IF NOT EXISTS public.tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  subject text NOT NULL CHECK (char_length(trim(subject)) > 0),
  topic text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes > 0 AND duration_minutes <= 600),
  total_marks numeric(8,2) NOT NULL DEFAULT 0 CHECK (total_marks >= 0),
  instructions text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  source_type text NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual', 'ocr', 'duplicated')),
  available_from timestamptz,
  deadline timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tests_teacher_id ON public.tests(teacher_id);
CREATE INDEX IF NOT EXISTS idx_tests_status ON public.tests(status);
CREATE INDEX IF NOT EXISTS idx_tests_subject ON public.tests(subject);

CREATE TRIGGER trg_tests_updated_at
  BEFORE UPDATE ON public.tests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Questions (Test-scoped snapshots — separate from reusable question_bank)
CREATE TABLE IF NOT EXISTS public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  question_text text NOT NULL CHECK (char_length(trim(question_text)) > 0),
  question_type text NOT NULL CHECK (question_type IN ('mcq', 'true_false', 'short_answer')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  marks numeric(6,2) NOT NULL DEFAULT 1.00 CHECK (marks > 0),
  topic text NOT NULL DEFAULT '',
  image_path text,
  ocr_confidence numeric(5,2),
  needs_review boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 1 CHECK (display_order > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_questions_test_id ON public.questions(test_id, display_order);

-- 5. Answer Keys (Strictly isolated from students via RLS)
CREATE TABLE IF NOT EXISTS public.answer_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL UNIQUE REFERENCES public.questions(id) ON DELETE CASCADE,
  correct_answer text,
  expected_answer text,
  marking_guidelines text,
  explanation text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_answer_keys_question_id ON public.answer_keys(question_id);

CREATE TRIGGER trg_answer_keys_updated_at
  BEFORE UPDATE ON public.answer_keys
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Reusable Question Bank (Decoupled from published test snapshots)
CREATE TABLE IF NOT EXISTS public.question_bank (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (char_length(trim(subject)) > 0),
  topic text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  question_text text NOT NULL CHECK (char_length(trim(question_text)) > 0),
  question_type text NOT NULL CHECK (question_type IN ('mcq', 'true_false', 'short_answer')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_answer text,
  expected_answer text,
  marking_guidelines text,
  explanation text,
  marks numeric(6,2) NOT NULL DEFAULT 1.00 CHECK (marks > 0),
  image_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_question_bank_teacher ON public.question_bank(teacher_id, subject, difficulty);

CREATE TRIGGER trg_question_bank_updated_at
  BEFORE UPDATE ON public.question_bank
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Assignments
CREATE TABLE IF NOT EXISTS public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  available_from timestamptz NOT NULL DEFAULT now(),
  deadline timestamptz NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0 AND duration_minutes <= 600),
  max_attempts integer NOT NULL DEFAULT 1 CHECK (max_attempts >= 1 AND max_attempts <= 10),
  allow_result_visibility boolean NOT NULL DEFAULT true,
  instructions text,
  status text NOT NULL DEFAULT 'scheduled' CHECK (
    status IN ('scheduled', 'available', 'in_progress', 'submitted', 'needs_evaluation', 'evaluated', 'expired')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_assignment_window CHECK (deadline > available_from)
);

CREATE INDEX IF NOT EXISTS idx_assignments_student ON public.assignments(student_id, status);
CREATE INDEX IF NOT EXISTS idx_assignments_test ON public.assignments(test_id);
CREATE INDEX IF NOT EXISTS idx_assignments_teacher ON public.assignments(assigned_by);

CREATE TRIGGER trg_assignments_updated_at
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Attempts
CREATE TABLE IF NOT EXISTS public.attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  time_taken_seconds integer CHECK (time_taken_seconds IS NULL OR time_taken_seconds >= 0),
  status text NOT NULL DEFAULT 'in_progress' CHECK (
    status IN ('in_progress', 'submitted', 'awaiting_evaluation', 'partially_evaluated', 'completed')
  ),
  auto_marks numeric(8,2) NOT NULL DEFAULT 0 CHECK (auto_marks >= 0),
  manual_marks numeric(8,2) NOT NULL DEFAULT 0 CHECK (manual_marks >= 0),
  obtained_marks numeric(8,2) NOT NULL DEFAULT 0 CHECK (obtained_marks >= 0),
  total_marks numeric(8,2) NOT NULL DEFAULT 0 CHECK (total_marks >= 0),
  percentage numeric(5,2) NOT NULL DEFAULT 0 CHECK (percentage >= 0 AND percentage <= 100),
  correct_count integer NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  incorrect_count integer NOT NULL DEFAULT 0 CHECK (incorrect_count >= 0),
  unanswered_count integer NOT NULL DEFAULT 0 CHECK (unanswered_count >= 0),
  result_released boolean NOT NULL DEFAULT false,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attempt_number UNIQUE (assignment_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_attempts_student ON public.attempts(student_id);
CREATE INDEX IF NOT EXISTS idx_attempts_assignment ON public.attempts(assignment_id);
CREATE INDEX IF NOT EXISTS idx_attempts_status ON public.attempts(status);

-- 9. Attempt Answers
CREATE TABLE IF NOT EXISTS public.attempt_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  answer text NOT NULL DEFAULT '',
  marked_for_review boolean NOT NULL DEFAULT false,
  is_correct boolean,
  awarded_marks numeric(6,2) NOT NULL DEFAULT 0 CHECK (awarded_marks >= 0),
  teacher_feedback text NOT NULL DEFAULT '',
  evaluated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  evaluated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attempt_question UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_attempt_answers_attempt ON public.attempt_answers(attempt_id);

CREATE TRIGGER trg_attempt_answers_updated_at
  BEFORE UPDATE ON public.attempt_answers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. Evaluation History (Immutable audit trail for manual grading)
CREATE TABLE IF NOT EXISTS public.evaluation_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  attempt_answer_id uuid NOT NULL REFERENCES public.attempt_answers(id) ON DELETE CASCADE,
  evaluated_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_marks numeric(6,2),
  new_marks numeric(6,2) NOT NULL,
  previous_feedback text,
  new_feedback text NOT NULL DEFAULT '',
  action text NOT NULL DEFAULT 'manual_grade',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_eval_history_attempt ON public.evaluation_history(attempt_id);

-- 11. Uploaded Question Paper Files (Private bucket metadata)
CREATE TABLE IF NOT EXISTS public.test_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  test_id uuid REFERENCES public.tests(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  file_type text NOT NULL CHECK (file_type IN ('pdf', 'jpg', 'jpeg', 'png')),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  ocr_status text NOT NULL DEFAULT 'pending' CHECK (ocr_status IN ('pending', 'processing', 'completed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_test_files_teacher ON public.test_files(teacher_id);

-- 12. In-App Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  type text NOT NULL DEFAULT 'info' CHECK (type IN ('assignment', 'deadline', 'submission', 'result', 'evaluation', 'info')),
  related_id uuid,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);

-- 13. Security & Activity Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id, created_at DESC);
