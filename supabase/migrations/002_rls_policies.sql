-- ============================================================================
-- 002_rls_policies.sql
-- Row Level Security policies for every exposed application table
-- ============================================================================

-- Security Helper Functions (SECURITY DEFINER avoids recursive RLS evaluation)
CREATE OR REPLACE FUNCTION public.is_teacher()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'teacher'
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_test(p_test_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tests
    WHERE id = p_test_id
      AND teacher_id = auth.uid()
  ) AND public.is_teacher();
$$;

CREATE OR REPLACE FUNCTION public.student_assigned_to_test(p_test_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.assignments a
    JOIN public.tests t ON t.id = a.test_id
    WHERE a.test_id = p_test_id
      AND a.student_id = auth.uid()
      AND t.status = 'published'
  ) AND public.is_active_user();
$$;

-- Enable RLS on ALL application tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 1. profiles
-- ----------------------------------------------------------------------------
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY "profiles_select_teacher_students"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.is_teacher() AND role = 'student');

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "profiles_update_teacher_students"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.is_teacher() AND role = 'student')
  WITH CHECK (public.is_teacher() AND role = 'student');

-- ----------------------------------------------------------------------------
-- 2. teacher_settings
-- ----------------------------------------------------------------------------
CREATE POLICY "teacher_settings_all_own"
  ON public.teacher_settings FOR ALL
  TO authenticated
  USING (teacher_id = auth.uid() AND public.is_teacher())
  WITH CHECK (teacher_id = auth.uid() AND public.is_teacher());

-- ----------------------------------------------------------------------------
-- 3. tests
-- ----------------------------------------------------------------------------
CREATE POLICY "tests_teacher_all"
  ON public.tests FOR ALL
  TO authenticated
  USING (teacher_id = auth.uid() AND public.is_teacher())
  WITH CHECK (teacher_id = auth.uid() AND public.is_teacher());

CREATE POLICY "tests_student_select_assigned"
  ON public.tests FOR SELECT
  TO authenticated
  USING (public.student_assigned_to_test(id));

-- ----------------------------------------------------------------------------
-- 4. questions
-- ----------------------------------------------------------------------------
CREATE POLICY "questions_teacher_all"
  ON public.questions FOR ALL
  TO authenticated
  USING (public.owns_test(test_id))
  WITH CHECK (public.owns_test(test_id));

CREATE POLICY "questions_student_select_assigned"
  ON public.questions FOR SELECT
  TO authenticated
  USING (public.student_assigned_to_test(test_id));

-- ----------------------------------------------------------------------------
-- 5. answer_keys (TEACHER ONLY - ZERO STUDENT ACCESS)
-- ----------------------------------------------------------------------------
CREATE POLICY "answer_keys_teacher_only"
  ON public.answer_keys FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.questions q
      WHERE q.id = answer_keys.question_id
        AND public.owns_test(q.test_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.questions q
      WHERE q.id = answer_keys.question_id
        AND public.owns_test(q.test_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 6. question_bank (TEACHER ONLY)
-- ----------------------------------------------------------------------------
CREATE POLICY "question_bank_teacher_only"
  ON public.question_bank FOR ALL
  TO authenticated
  USING (teacher_id = auth.uid() AND public.is_teacher())
  WITH CHECK (teacher_id = auth.uid() AND public.is_teacher());

-- ----------------------------------------------------------------------------
-- 7. assignments
-- ----------------------------------------------------------------------------
CREATE POLICY "assignments_teacher_all"
  ON public.assignments FOR ALL
  TO authenticated
  USING (
    assigned_by = auth.uid()
    AND public.owns_test(test_id)
  )
  WITH CHECK (
    assigned_by = auth.uid()
    AND public.owns_test(test_id)
  );

CREATE POLICY "assignments_student_select_own"
  ON public.assignments FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() AND public.is_active_user());

-- ----------------------------------------------------------------------------
-- 8. attempts (Mutations happen via SECURITY DEFINER RPCs only!)
-- ----------------------------------------------------------------------------
CREATE POLICY "attempts_teacher_select"
  ON public.attempts FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = attempts.assignment_id
        AND public.owns_test(a.test_id)
    )
  );

CREATE POLICY "attempts_student_select_own"
  ON public.attempts FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() AND public.is_active_user());

-- ----------------------------------------------------------------------------
-- 9. attempt_answers (Mutations happen via SECURITY DEFINER RPCs only!)
-- ----------------------------------------------------------------------------
CREATE POLICY "attempt_answers_teacher_select"
  ON public.attempt_answers FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.attempts att
      JOIN public.assignments a ON a.id = att.assignment_id
      WHERE att.id = attempt_answers.attempt_id
        AND public.owns_test(a.test_id)
    )
  );

CREATE POLICY "attempt_answers_student_select_own"
  ON public.attempt_answers FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.attempts att
      WHERE att.id = attempt_answers.attempt_id
        AND att.student_id = auth.uid()
    ) AND public.is_active_user()
  );

-- ----------------------------------------------------------------------------
-- 10. evaluation_history
-- ----------------------------------------------------------------------------
CREATE POLICY "evaluation_history_teacher_select"
  ON public.evaluation_history FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.attempts att
      JOIN public.assignments a ON a.id = att.assignment_id
      WHERE att.id = evaluation_history.attempt_id
        AND public.owns_test(a.test_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 11. test_files (TEACHER ONLY)
-- ----------------------------------------------------------------------------
CREATE POLICY "test_files_teacher_all"
  ON public.test_files FOR ALL
  TO authenticated
  USING (teacher_id = auth.uid() AND public.is_teacher())
  WITH CHECK (teacher_id = auth.uid() AND public.is_teacher());

-- ----------------------------------------------------------------------------
-- 12. notifications
-- ----------------------------------------------------------------------------
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "notifications_teacher_insert"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_teacher()
    AND (
      user_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = notifications.user_id AND p.role = 'student'
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 13. audit_logs
-- ----------------------------------------------------------------------------
CREATE POLICY "audit_logs_teacher_select"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.is_teacher());
