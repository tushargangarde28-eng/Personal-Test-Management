-- ============================================================================
-- 005_grants.sql
-- Explicit PostgreSQL schema, table, sequence, and function privileges
-- for the `authenticated` (and limited `anon`) roles.
-- Note: Row Level Security (002_rls_policies.sql) still strictly enforces
-- per-row and per-role access on every table.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Least-privilege table grants (RLS enforces row ownership and role checks)
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.teacher_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.questions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.answer_keys TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.question_bank TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.assignments TO authenticated;
GRANT SELECT ON public.attempts TO authenticated;
GRANT SELECT ON public.attempt_answers TO authenticated;
GRANT SELECT ON public.evaluation_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.test_files TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.notifications TO authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

-- Sequences (if any)
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Execute permissions on RPC & helper functions
GRANT EXECUTE ON FUNCTION public.get_server_time() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owns_test(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_assigned_to_test(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_exam_attempt(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_student_answer(uuid, uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_exam_attempt(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_short_answer(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_attempt_result(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_attempt_review(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duplicate_test(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
