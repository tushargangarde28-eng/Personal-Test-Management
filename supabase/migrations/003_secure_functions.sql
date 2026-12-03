-- ============================================================================
-- 003_secure_functions.sql
-- Server-side SECURITY DEFINER functions for exam timing, autosave,
-- automatic grading, manual short-answer evaluation, result release, and review.
-- ============================================================================

-- 1. Server timestamp sync (for accurate countdown timer across devices)
CREATE OR REPLACE FUNCTION public.get_server_time()
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT now();
$$;

-- 2. Sync tests.total_marks automatically whenever questions change
CREATE OR REPLACE FUNCTION public.sync_test_total_marks()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_test_id uuid;
  v_sum numeric(8,2);
BEGIN
  v_test_id := COALESCE(NEW.test_id, OLD.test_id);
  SELECT COALESCE(SUM(marks), 0) INTO v_sum
  FROM public.questions
  WHERE test_id = v_test_id;

  UPDATE public.tests
  SET total_marks = v_sum
  WHERE id = v_test_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_test_total_marks ON public.questions;
CREATE TRIGGER trg_sync_test_total_marks
  AFTER INSERT OR UPDATE OR DELETE ON public.questions
  FOR EACH ROW EXECUTE FUNCTION public.sync_test_total_marks();

-- 3. Start or resume an exam attempt (Student only)
CREATE OR REPLACE FUNCTION public.start_exam_attempt(p_assignment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_assignment public.assignments%ROWTYPE;
  v_test public.tests%ROWTYPE;
  v_existing public.attempts%ROWTYPE;
  v_attempt_count integer;
  v_total_marks numeric(8,2);
  v_expires_at timestamptz;
  v_new_attempt public.attempts%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_assignment
  FROM public.assignments
  WHERE id = p_assignment_id AND student_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment not found or not assigned to you';
  END IF;

  SELECT * INTO v_test
  FROM public.tests
  WHERE id = v_assignment.test_id;

  IF NOT FOUND OR v_test.status <> 'published' THEN
    RAISE EXCEPTION 'This test is not currently published';
  END IF;

  -- Check if there is already an active in-progress attempt
  SELECT * INTO v_existing
  FROM public.attempts
  WHERE assignment_id = p_assignment_id
    AND student_id = v_uid
    AND status = 'in_progress'
  ORDER BY attempt_number DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'attempt', to_jsonb(v_existing),
      'server_time', now(),
      'resumed', true
    );
  END IF;

  -- Enforce availability window for starting a NEW attempt
  IF now() < v_assignment.available_from THEN
    RAISE EXCEPTION 'This examination is not yet available';
  END IF;

  IF now() > v_assignment.deadline THEN
    UPDATE public.assignments
    SET status = 'expired'
    WHERE id = p_assignment_id AND status IN ('scheduled', 'available');
    RAISE EXCEPTION 'The deadline for this examination has passed';
  END IF;

  SELECT COUNT(*) INTO v_attempt_count
  FROM public.attempts
  WHERE assignment_id = p_assignment_id AND student_id = v_uid;

  IF v_attempt_count >= v_assignment.max_attempts THEN
    RAISE EXCEPTION 'Maximum attempt limit (%) reached for this test', v_assignment.max_attempts;
  END IF;

  SELECT COALESCE(SUM(marks), 0) INTO v_total_marks
  FROM public.questions
  WHERE test_id = v_assignment.test_id;

  IF v_total_marks <= 0 THEN
    v_total_marks := GREATEST(v_test.total_marks, 1);
  END IF;

  v_expires_at := LEAST(
    now() + (v_assignment.duration_minutes * interval '1 minute'),
    v_assignment.deadline
  );

  INSERT INTO public.attempts (
    assignment_id,
    student_id,
    attempt_number,
    started_at,
    expires_at,
    status,
    total_marks
  )
  VALUES (
    p_assignment_id,
    v_uid,
    v_attempt_count + 1,
    now(),
    v_expires_at,
    'in_progress',
    v_total_marks
  )
  RETURNING * INTO v_new_attempt;

  UPDATE public.assignments
  SET status = 'in_progress'
  WHERE id = p_assignment_id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_uid, 'start_attempt', 'attempt', v_new_attempt.id, jsonb_build_object('assignment_id', p_assignment_id));

  RETURN jsonb_build_object(
    'attempt', to_jsonb(v_new_attempt),
    'server_time', now(),
    'resumed', false
  );
END;
$$;

-- 4. Autosave a student's answer during an active attempt
CREATE OR REPLACE FUNCTION public.save_student_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_answer text,
  p_marked_for_review boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_attempt public.attempts%ROWTYPE;
  v_assignment public.assignments%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id AND student_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found';
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Attempt is already submitted and locked';
  END IF;

  -- Allow 15-second network latency grace window before hard lock
  IF now() > v_attempt.expires_at + interval '15 seconds' THEN
    RAISE EXCEPTION 'Time has expired; answers are locked';
  END IF;

  SELECT * INTO v_assignment
  FROM public.assignments
  WHERE id = v_attempt.assignment_id;

  -- Verify question belongs to the assigned test
  IF NOT EXISTS (
    SELECT 1 FROM public.questions q
    WHERE q.id = p_question_id AND q.test_id = v_assignment.test_id
  ) THEN
    RAISE EXCEPTION 'Invalid question for this attempt';
  END IF;

  INSERT INTO public.attempt_answers (attempt_id, question_id, answer, marked_for_review)
  VALUES (p_attempt_id, p_question_id, COALESCE(p_answer, ''), COALESCE(p_marked_for_review, false))
  ON CONFLICT (attempt_id, question_id)
  DO UPDATE SET
    answer = EXCLUDED.answer,
    marked_for_review = EXCLUDED.marked_for_review,
    updated_at = now();

  RETURN jsonb_build_object('saved', true, 'server_time', now());
END;
$$;

-- 5. Submit attempt & automatically grade objective questions (MCQ & True/False)
CREATE OR REPLACE FUNCTION public.submit_exam_attempt(
  p_attempt_id uuid,
  p_auto_submitted boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_attempt public.attempts%ROWTYPE;
  v_assignment public.assignments%ROWTYPE;
  v_test public.tests%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_q RECORD;
  v_ans RECORD;
  v_submitted_at timestamptz;
  v_time_taken integer;
  v_auto_marks numeric(8,2) := 0;
  v_total_marks numeric(8,2) := 0;
  v_correct integer := 0;
  v_incorrect integer := 0;
  v_unanswered integer := 0;
  v_has_short_answer boolean := false;
  v_final_status text;
  v_assign_status text;
  v_percentage numeric(5,2);
  v_is_match boolean;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id AND student_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found';
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Attempt has already been submitted';
  END IF;

  SELECT * INTO v_assignment
  FROM public.assignments
  WHERE id = v_attempt.assignment_id;

  SELECT * INTO v_test
  FROM public.tests
  WHERE id = v_assignment.test_id;

  SELECT * INTO v_student
  FROM public.profiles
  WHERE id = v_uid;

  v_submitted_at := LEAST(now(), v_attempt.expires_at);
  v_time_taken := GREATEST(0, EXTRACT(EPOCH FROM (v_submitted_at - v_attempt.started_at))::integer);

  -- Evaluate every question in the test
  FOR v_q IN
    SELECT q.id, q.question_type, q.marks, ak.correct_answer
    FROM public.questions q
    LEFT JOIN public.answer_keys ak ON ak.question_id = q.id
    WHERE q.test_id = v_assignment.test_id
    ORDER BY q.display_order
  LOOP
    v_total_marks := v_total_marks + v_q.marks;

    SELECT * INTO v_ans
    FROM public.attempt_answers
    WHERE attempt_id = p_attempt_id AND question_id = v_q.id;

    IF NOT FOUND THEN
      INSERT INTO public.attempt_answers (attempt_id, question_id, answer)
      VALUES (p_attempt_id, v_q.id, '')
      RETURNING * INTO v_ans;
    END IF;

    IF trim(COALESCE(v_ans.answer, '')) = '' THEN
      v_unanswered := v_unanswered + 1;
      IF v_q.question_type IN ('mcq', 'true_false') THEN
        UPDATE public.attempt_answers
        SET is_correct = false, awarded_marks = 0, evaluated_at = now()
        WHERE id = v_ans.id;
      ELSE
        v_has_short_answer := true;
      END IF;
    ELSIF v_q.question_type IN ('mcq', 'true_false') THEN
      v_is_match := (
        v_q.correct_answer IS NOT NULL
        AND lower(trim(v_ans.answer)) = lower(trim(v_q.correct_answer))
      );

      IF v_is_match THEN
        v_correct := v_correct + 1;
        v_auto_marks := v_auto_marks + v_q.marks;
        UPDATE public.attempt_answers
        SET is_correct = true, awarded_marks = v_q.marks, evaluated_at = now()
        WHERE id = v_ans.id;
      ELSE
        v_incorrect := v_incorrect + 1;
        UPDATE public.attempt_answers
        SET is_correct = false, awarded_marks = 0, evaluated_at = now()
        WHERE id = v_ans.id;
      END IF;
    ELSE
      v_has_short_answer := true;
    END IF;
  END LOOP;

  IF v_total_marks > 0 THEN
    v_percentage := ROUND((v_auto_marks / v_total_marks) * 100, 2);
  ELSE
    v_percentage := 0;
  END IF;

  IF v_has_short_answer THEN
    v_final_status := 'awaiting_evaluation';
    v_assign_status := 'needs_evaluation';
  ELSE
    v_final_status := 'completed';
    v_assign_status := 'evaluated';
  END IF;

  UPDATE public.attempts
  SET
    submitted_at = v_submitted_at,
    time_taken_seconds = v_time_taken,
    status = v_final_status,
    auto_marks = v_auto_marks,
    manual_marks = 0,
    obtained_marks = v_auto_marks,
    total_marks = v_total_marks,
    percentage = v_percentage,
    correct_count = v_correct,
    incorrect_count = v_incorrect,
    unanswered_count = v_unanswered
  WHERE id = p_attempt_id
  RETURNING * INTO v_attempt;

  UPDATE public.assignments
  SET status = v_assign_status
  WHERE id = v_assignment.id;

  -- Notify Teacher
  INSERT INTO public.notifications (user_id, title, message, type, related_id)
  VALUES (
    v_test.teacher_id,
    CASE WHEN v_has_short_answer THEN 'Test Submitted — Evaluation Required' ELSE 'Test Completed' END,
    format('%s submitted "%s" (%s).', v_student.full_name, v_test.title,
      CASE WHEN p_auto_submitted THEN 'auto-submitted on timeout' ELSE 'manual submission' END),
    'submission',
    v_attempt.id
  );

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_uid,
    'submit_attempt',
    'attempt',
    p_attempt_id,
    jsonb_build_object('auto_submitted', p_auto_submitted, 'auto_marks', v_auto_marks)
  );

  RETURN to_jsonb(v_attempt);
END;
$$;

-- 6. Teacher Manual Evaluation of Short Answer Questions
CREATE OR REPLACE FUNCTION public.evaluate_short_answer(
  p_attempt_answer_id uuid,
  p_awarded_marks numeric,
  p_feedback text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ans public.attempt_answers%ROWTYPE;
  v_q public.questions%ROWTYPE;
  v_attempt public.attempts%ROWTYPE;
  v_assignment public.assignments%ROWTYPE;
  v_test public.tests%ROWTYPE;
  v_auto_marks numeric(8,2);
  v_manual_marks numeric(8,2);
  v_obtained numeric(8,2);
  v_percentage numeric(5,2);
  v_pending_short integer;
  v_evaluated_short integer;
  v_new_status text;
  v_new_assign_status text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_teacher() THEN
    RAISE EXCEPTION 'Only teachers can evaluate answers';
  END IF;

  SELECT * INTO v_ans FROM public.attempt_answers WHERE id = p_attempt_answer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Answer record not found';
  END IF;

  SELECT * INTO v_q FROM public.questions WHERE id = v_ans.question_id;
  SELECT * INTO v_attempt FROM public.attempts WHERE id = v_ans.attempt_id FOR UPDATE;
  SELECT * INTO v_assignment FROM public.assignments WHERE id = v_attempt.assignment_id;
  SELECT * INTO v_test FROM public.tests WHERE id = v_assignment.test_id;

  IF v_test.teacher_id <> v_uid THEN
    RAISE EXCEPTION 'Unauthorized: you do not own this test';
  END IF;

  IF v_attempt.status = 'in_progress' THEN
    RAISE EXCEPTION 'Cannot evaluate an attempt that has not been submitted yet';
  END IF;

  IF p_awarded_marks < 0 OR p_awarded_marks > v_q.marks THEN
    RAISE EXCEPTION 'Awarded marks must be between 0 and %', v_q.marks;
  END IF;

  -- Log immutable evaluation history
  INSERT INTO public.evaluation_history (
    attempt_id,
    attempt_answer_id,
    evaluated_by,
    previous_marks,
    new_marks,
    previous_feedback,
    new_feedback,
    action
  )
  VALUES (
    v_attempt.id,
    v_ans.id,
    v_uid,
    CASE WHEN v_ans.evaluated_at IS NULL THEN NULL ELSE v_ans.awarded_marks END,
    p_awarded_marks,
    v_ans.teacher_feedback,
    COALESCE(p_feedback, ''),
    CASE WHEN v_ans.evaluated_at IS NULL THEN 'initial_evaluation' ELSE 're_evaluation' END
  );

  UPDATE public.attempt_answers
  SET
    awarded_marks = p_awarded_marks,
    teacher_feedback = COALESCE(p_feedback, ''),
    is_correct = (p_awarded_marks >= v_q.marks),
    evaluated_by = v_uid,
    evaluated_at = now()
  WHERE id = p_attempt_answer_id;

  -- Recalculate attempt totals
  SELECT
    COALESCE(SUM(CASE WHEN q.question_type IN ('mcq', 'true_false') THEN aa.awarded_marks ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN q.question_type = 'short_answer' THEN aa.awarded_marks ELSE 0 END), 0),
    COUNT(*) FILTER (WHERE q.question_type = 'short_answer' AND aa.evaluated_at IS NULL),
    COUNT(*) FILTER (WHERE q.question_type = 'short_answer' AND aa.evaluated_at IS NOT NULL)
  INTO v_auto_marks, v_manual_marks, v_pending_short, v_evaluated_short
  FROM public.attempt_answers aa
  JOIN public.questions q ON q.id = aa.question_id
  WHERE aa.attempt_id = v_attempt.id;

  v_obtained := v_auto_marks + v_manual_marks;
  IF v_attempt.total_marks > 0 THEN
    v_percentage := ROUND((v_obtained / v_attempt.total_marks) * 100, 2);
  ELSE
    v_percentage := 0;
  END IF;

  IF v_pending_short = 0 THEN
    v_new_status := 'completed';
    v_new_assign_status := 'evaluated';
  ELSIF v_evaluated_short > 0 THEN
    v_new_status := 'partially_evaluated';
    v_new_assign_status := 'needs_evaluation';
  ELSE
    v_new_status := 'awaiting_evaluation';
    v_new_assign_status := 'needs_evaluation';
  END IF;

  UPDATE public.attempts
  SET
    auto_marks = v_auto_marks,
    manual_marks = v_manual_marks,
    obtained_marks = v_obtained,
    percentage = v_percentage,
    status = v_new_status
  WHERE id = v_attempt.id
  RETURNING * INTO v_attempt;

  UPDATE public.assignments
  SET status = v_new_assign_status
  WHERE id = v_assignment.id;

  IF v_pending_short = 0 THEN
    INSERT INTO public.notifications (user_id, title, message, type, related_id)
    VALUES (
      v_uid,
      'Evaluation Completed',
      format('All short-answer questions for "%s" have been evaluated.', v_test.title),
      'evaluation',
      v_attempt.id
    );
  END IF;

  RETURN to_jsonb(v_attempt);
END;
$$;

-- 7. Release or unrelease an attempt's result to the student
CREATE OR REPLACE FUNCTION public.release_attempt_result(
  p_attempt_id uuid,
  p_release boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_attempt public.attempts%ROWTYPE;
  v_assignment public.assignments%ROWTYPE;
  v_test public.tests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_teacher() THEN
    RAISE EXCEPTION 'Only teachers can release results';
  END IF;

  SELECT * INTO v_attempt FROM public.attempts WHERE id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found';
  END IF;

  SELECT * INTO v_assignment FROM public.assignments WHERE id = v_attempt.assignment_id;
  SELECT * INTO v_test FROM public.tests WHERE id = v_assignment.test_id;

  IF v_test.teacher_id <> v_uid THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_attempt.status = 'in_progress' THEN
    RAISE EXCEPTION 'Cannot release an unsubmitted attempt';
  END IF;

  UPDATE public.attempts
  SET
    result_released = p_release,
    released_at = CASE WHEN p_release THEN now() ELSE NULL END
  WHERE id = p_attempt_id
  RETURNING * INTO v_attempt;

  IF p_release THEN
    INSERT INTO public.notifications (user_id, title, message, type, related_id)
    VALUES (
      v_attempt.student_id,
      'Result Released',
      format('Your result for "%s" is now available (%s/%s).', v_test.title, v_attempt.obtained_marks, v_attempt.total_marks),
      'result',
      v_attempt.id
    );
  END IF;

  RETURN to_jsonb(v_attempt);
END;
$$;

-- 8. Secure Result Review (Returns answer keys ONLY if teacher OR released to owning student)
CREATE OR REPLACE FUNCTION public.get_student_attempt_review(p_attempt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_attempt public.attempts%ROWTYPE;
  v_assignment public.assignments%ROWTYPE;
  v_test public.tests%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_is_owning_teacher boolean := false;
  v_items jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_attempt FROM public.attempts WHERE id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found';
  END IF;

  SELECT * INTO v_assignment FROM public.assignments WHERE id = v_attempt.assignment_id;
  SELECT * INTO v_test FROM public.tests WHERE id = v_assignment.test_id;
  SELECT * INTO v_student FROM public.profiles WHERE id = v_attempt.student_id;

  v_is_owning_teacher := (v_test.teacher_id = v_uid AND public.is_teacher());

  IF NOT v_is_owning_teacher THEN
    IF v_attempt.student_id <> v_uid THEN
      RAISE EXCEPTION 'Forbidden';
    END IF;
    IF NOT v_attempt.result_released OR NOT v_assignment.allow_result_visibility THEN
      RAISE EXCEPTION 'Results have not been released yet';
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'attempt_answer_id', aa.id,
      'question_id', q.id,
      'display_order', q.display_order,
      'question_text', q.question_text,
      'question_type', q.question_type,
      'options', q.options,
      'topic', q.topic,
      'image_path', q.image_path,
      'max_marks', q.marks,
      'student_answer', COALESCE(aa.answer, ''),
      'is_correct', aa.is_correct,
      'awarded_marks', COALESCE(aa.awarded_marks, 0),
      'teacher_feedback', COALESCE(aa.teacher_feedback, ''),
      'evaluated_at', aa.evaluated_at,
      'correct_answer', ak.correct_answer,
      'expected_answer', ak.expected_answer,
      'marking_guidelines', ak.marking_guidelines,
      'explanation', ak.explanation
    ) ORDER BY q.display_order
  ), '[]'::jsonb)
  INTO v_items
  FROM public.questions q
  LEFT JOIN public.attempt_answers aa
    ON aa.question_id = q.id AND aa.attempt_id = v_attempt.id
  LEFT JOIN public.answer_keys ak
    ON ak.question_id = q.id
  WHERE q.test_id = v_test.id;

  RETURN jsonb_build_object(
    'attempt', to_jsonb(v_attempt),
    'assignment', to_jsonb(v_assignment),
    'test', to_jsonb(v_test),
    'student', jsonb_build_object('id', v_student.id, 'full_name', v_student.full_name, 'email', v_student.email),
    'items', v_items
  );
END;
$$;

-- 9. Duplicate an existing test (questions + answer keys) as a new Draft
CREATE OR REPLACE FUNCTION public.duplicate_test(
  p_test_id uuid,
  p_new_title text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_orig public.tests%ROWTYPE;
  v_new_test_id uuid;
  v_q RECORD;
  v_new_q_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_teacher() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_orig FROM public.tests WHERE id = p_test_id AND teacher_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Test not found or access denied';
  END IF;

  INSERT INTO public.tests (
    teacher_id, title, subject, topic, description, difficulty,
    duration_minutes, total_marks, instructions, status, source_type
  )
  VALUES (
    v_uid,
    COALESCE(NULLIF(trim(p_new_title), ''), v_orig.title || ' (Copy)'),
    v_orig.subject,
    v_orig.topic,
    v_orig.description,
    v_orig.difficulty,
    v_orig.duration_minutes,
    v_orig.total_marks,
    v_orig.instructions,
    'draft',
    'duplicated'
  )
  RETURNING id INTO v_new_test_id;

  FOR v_q IN
    SELECT q.*, ak.correct_answer, ak.expected_answer, ak.marking_guidelines, ak.explanation
    FROM public.questions q
    LEFT JOIN public.answer_keys ak ON ak.question_id = q.id
    WHERE q.test_id = p_test_id
    ORDER BY q.display_order
  LOOP
    INSERT INTO public.questions (
      test_id, question_text, question_type, options, marks, topic, image_path, display_order
    )
    VALUES (
      v_new_test_id, v_q.question_text, v_q.question_type, v_q.options, v_q.marks, v_q.topic, v_q.image_path, v_q.display_order
    )
    RETURNING id INTO v_new_q_id;

    INSERT INTO public.answer_keys (
      question_id, correct_answer, expected_answer, marking_guidelines, explanation
    )
    VALUES (
      v_new_q_id, v_q.correct_answer, v_q.expected_answer, v_q.marking_guidelines, v_q.explanation
    );
  END LOOP;

  RETURN v_new_test_id;
END;
$$;
