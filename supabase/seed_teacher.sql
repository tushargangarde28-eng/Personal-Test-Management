-- ============================================================================
-- seed_teacher.sql
-- Secure Initial Teacher Account Setup (NO hardcoded passwords!)
--
-- Instructions:
-- 1. In Supabase Dashboard -> Authentication -> Settings, disable public
--    "Enable sign ups" so unauthorized users cannot self-register.
-- 2. In Supabase Dashboard -> Authentication -> Users -> Add User, create your
--    Teacher account with your email and a strong password (check "Auto Confirm User").
-- 3. Run the SQL below in Supabase SQL Editor, replacing the email address
--    with your teacher email.
-- ============================================================================

DO $$
DECLARE
  v_teacher_email text := 'tushargangarde28@gmail.com'; -- <-- REPLACE WITH YOUR EMAIL
  v_user_id uuid;
  v_full_name text;
BEGIN
  SELECT id,
         COALESCE(NULLIF(trim(raw_user_meta_data->>'full_name'), ''), split_part(email, '@', 1), 'Teacher Admin')
  INTO v_user_id, v_full_name
  FROM auth.users
  WHERE lower(email) = lower(trim(v_teacher_email));

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No auth.users record found for %. Create the user in Supabase Auth Dashboard first.', v_teacher_email;
  END IF;

  -- Mark role in app_metadata (server-only claim)
  UPDATE auth.users
  SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role": "teacher"}'::jsonb
  WHERE id = v_user_id;

  -- Promote profile to teacher (executed as postgres/admin so trigger allows it)
  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (
    v_user_id,
    v_full_name,
    (SELECT email FROM auth.users WHERE id = v_user_id),
    'teacher'
  )
  ON CONFLICT (id) DO UPDATE SET role = 'teacher', is_active = true;

  INSERT INTO public.teacher_settings (teacher_id)
  VALUES (v_user_id)
  ON CONFLICT (teacher_id) DO NOTHING;

  RAISE NOTICE 'Teacher role successfully configured for % (%)', v_teacher_email, v_user_id;
END $$;
