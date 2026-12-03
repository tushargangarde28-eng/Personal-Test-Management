-- ============================================================================
-- rls_live_test.sql
-- Automated PostgreSQL RLS Verification Script (Allowed & Denied Operations)
-- Run inside a transaction in Supabase SQL Editor or psql; rolls back cleanly.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_teacher_id uuid := gen_random_uuid();
  v_student1_id uuid := gen_random_uuid();
  v_student2_id uuid := gen_random_uuid();
  v_test_id uuid := gen_random_uuid();
  v_q_id uuid := gen_random_uuid();
  v_assign_id uuid := gen_random_uuid();
  v_count integer;
  v_blocked boolean;
BEGIN
  -- 1. Seed synthetic auth users & profiles (as postgres admin)
  INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
  VALUES
    (v_teacher_id, 'rls_teacher@test.local', '{"role":"teacher"}', '{"full_name":"RLS Teacher"}'),
    (v_student1_id, 'rls_student1@test.local', '{"role":"student"}', '{"full_name":"Student One"}'),
    (v_student2_id, 'rls_student2@test.local', '{"role":"student"}', '{"full_name":"Student Two"}');

  INSERT INTO public.tests (id, teacher_id, title, subject, duration_minutes, status)
  VALUES (v_test_id, v_teacher_id, 'RLS Security Exam', 'Math', 30, 'published');

  INSERT INTO public.questions (id, test_id, question_text, question_type, options, marks, display_order)
  VALUES (v_q_id, v_test_id, '2+2=?', 'mcq', '[{"id":"A","text":"3"},{"id":"B","text":"4"}]', 2, 1);

  INSERT INTO public.answer_keys (question_id, correct_answer)
  VALUES (v_q_id, 'B');

  INSERT INTO public.assignments (id, test_id, student_id, assigned_by, available_from, deadline, duration_minutes, status)
  VALUES (v_assign_id, v_test_id, v_student1_id, v_teacher_id, now() - interval '1 hour', now() + interval '1 day', 30, 'available');

  -- 2. Switch execution context to Student 1 (authenticated role)
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student1_id::text, 'role', 'authenticated')::text, true);

  -- ALLOWED: Student 1 can view their assigned test & questions
  SELECT COUNT(*) INTO v_count FROM public.tests WHERE id = v_test_id;
  ASSERT v_count = 1, 'Expected Student 1 to view assigned test';

  SELECT COUNT(*) INTO v_count FROM public.questions WHERE test_id = v_test_id;
  ASSERT v_count = 1, 'Expected Student 1 to view assigned questions';

  -- DENIED: Student 1 MUST see 0 rows in answer_keys
  SELECT COUNT(*) INTO v_count FROM public.answer_keys WHERE question_id = v_q_id;
  ASSERT v_count = 0, 'SECURITY BREACH: Student 1 accessed answer_keys!';

  -- DENIED: Student 1 MUST NOT escalate role to teacher
  v_blocked := false;
  BEGIN
    UPDATE public.profiles SET role = 'teacher' WHERE id = v_student1_id;
  EXCEPTION WHEN OTHERS THEN
    v_blocked := true;
  END;
  ASSERT v_blocked, 'SECURITY BREACH: Student 1 escalated their role!';

  -- 3. Switch execution context to Student 2 (unassigned)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student2_id::text, 'role', 'authenticated')::text, true);

  -- DENIED: Student 2 cannot see Student 1 assignment or unassigned test
  SELECT COUNT(*) INTO v_count FROM public.assignments WHERE id = v_assign_id;
  ASSERT v_count = 0, 'SECURITY BREACH: Student 2 saw Student 1 assignment!';

  SELECT COUNT(*) INTO v_count FROM public.tests WHERE id = v_test_id;
  ASSERT v_count = 0, 'SECURITY BREACH: Unassigned Student 2 saw test!';

  RAISE NOTICE 'ALL RLS SECURITY TESTS PASSED!';
END $$;

ROLLBACK;
