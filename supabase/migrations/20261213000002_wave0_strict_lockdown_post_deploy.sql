-- Wave 0 Security Lockdown (Part 2: Strict RLS Lockdown — Apply AFTER Updated Frontend Deploys!)
-- Closes:
--   C-3: Drops anon full PII dump on public.users (users_select_anon) and narrows authenticated SELECT
--   C-2 (final): Blocks self-inserting approved = true on public.users (requires superadmin or approved teacher)
--   C-5 (final): Drops direct client increment_participant_score EXECUTE (live quizzes now use submit_live_answer)
--   C-6 (final): Revokes direct student SELECT on public.questions (answer keys now served only via sanitized RPCs)
--   H-4 (final): Drops quiz_sessions USING (true) SELECT (PIN lookups now use lookup_session_by_pin RPC)
--   Wave 1 Asset: Updates Spring theme background_image_url to /spring_theme.webp

-- 1. Drop unauthenticated PII dump on public.users (C-3)
DROP POLICY IF EXISTS "users_select_anon" ON public.users;
DROP POLICY IF EXISTS "users_select_all" ON public.users;
DROP POLICY IF EXISTS "teachers_can_read_students" ON public.users;

-- Scope authenticated SELECT on public.users:
--   - own row
--   - superadmin reads all
--   - approved teachers read students in their class/unlinked in their school + teachers in their school
--   - students read classmates in the same class (same teacher_id) and their own teacher
CREATE OR REPLACE FUNCTION public.get_my_teacher_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT teacher_id FROM public.users WHERE id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.get_my_teacher_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_teacher_id() TO authenticated;

CREATE POLICY "users_select_scoped"
  ON public.users
  FOR SELECT
  TO authenticated
  USING (
    id = (select auth.uid())
    OR (select public.is_superadmin())
    OR (
      (select public.is_approved_teacher())
      AND (
        (role = 'student' AND (
          teacher_id = (select auth.uid())
          OR (
            teacher_id IS NULL
            AND (
              (select public.get_my_school_id()) IS NULL
              OR school_id IS NULL
              OR school_id = (select public.get_my_school_id())
            )
          )
        ))
        OR (role = 'teacher' AND school_id IS NOT NULL AND school_id = (select public.get_my_school_id()))
      )
    )
    OR (
      (select public.get_my_teacher_id()) IS NOT NULL
      AND (
        id = (select public.get_my_teacher_id())
        OR (role = 'student' AND teacher_id = (select public.get_my_teacher_id()))
      )
    )
  );

-- 2. Finalize guard_user_insert so self-signups can never set approved = true (C-2)
CREATE OR REPLACE FUNCTION public.guard_user_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jwt_role text := current_setting('request.jwt.claim.role', true);
BEGIN
  IF current_user IN ('postgres', 'supabase_admin')
     OR v_jwt_role = 'service_role'
     OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role = 'superadmin' THEN
    RAISE EXCEPTION 'Cannot self-assign superadmin role.';
  END IF;

  IF NEW.role IS NOT NULL AND NEW.role NOT IN ('student', 'teacher') THEN
    RAISE EXCEPTION 'Invalid role specified.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users au
    WHERE au.id = NEW.id
      AND lower(COALESCE(au.email, '')) = lower(COALESCE(NEW.email, ''))
  ) THEN
    RAISE EXCEPTION 'Profile must match an existing auth user.';
  END IF;

  -- Only superadmins or an approved teacher creating their own linked student may set approved = true
  IF COALESCE(NEW.approved, false) = true THEN
    IF NOT (
      v_uid IS NOT NULL
      AND public.is_approved_teacher()
      AND NEW.role = 'student'
      AND NEW.teacher_id = v_uid
    ) THEN
      NEW.approved := false;
    END IF;
  END IF;

  NEW.total_xp := 0;
  NEW.level := 1;
  NEW.password := NULL;
  RETURN NEW;
END;
$$;

-- 3. Remove direct student SELECT on questions (answer keys served via RPCs only - C-6)
DROP POLICY IF EXISTS "Students can view questions during active sessions" ON public.questions;
DROP POLICY IF EXISTS "students_can_view_session_questions" ON public.questions;
DROP POLICY IF EXISTS "students_can_view_assigned_questions" ON public.questions;

-- Allow students to read questions ONLY for sessions/assignments that are already completed (for StudentResults detail view)
CREATE POLICY "students_can_view_completed_session_questions"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quiz_sessions qs
      JOIN public.session_participants sp ON sp.session_id = qs.id
      WHERE qs.quiz_id = public.questions.quiz_id
        AND sp.user_id = (select auth.uid())
        AND qs.status = 'completed'
    )
    OR EXISTS (
      SELECT 1
      FROM public.quiz_assignments qa
      WHERE qa.quiz_id = public.questions.quiz_id
        AND qa.student_id = (select auth.uid())
        AND qa.status IN ('completed', 'expired')
    )
  );

-- 4. Remove quiz_sessions USING(true) PIN enumeration (H-4)
DROP POLICY IF EXISTS "Anyone can view quiz sessions" ON public.quiz_sessions;
DROP POLICY IF EXISTS "authenticated_users_can_view_quiz_sessions" ON public.quiz_sessions;

CREATE POLICY "participants_and_hosts_view_quiz_sessions"
  ON public.quiz_sessions
  FOR SELECT
  TO authenticated
  USING (
    host_id = (select auth.uid())
    OR (select public.is_superadmin())
    OR EXISTS (
      SELECT 1
      FROM public.session_participants sp
      WHERE sp.session_id = public.quiz_sessions.id
        AND sp.user_id = (select auth.uid())
    )
  );

-- 5. Revoke legacy increment_participant_score from authenticated (now superseded by submit_live_answer)
REVOKE ALL ON FUNCTION public.increment_participant_score(uuid, integer) FROM PUBLIC, anon, authenticated;

-- 6. Point Spring theme to optimized WebP asset (Wave 1)
UPDATE public.themes
SET background_image_url = '/spring_theme.webp'
WHERE background_image_url = '/spring_theme.png';
