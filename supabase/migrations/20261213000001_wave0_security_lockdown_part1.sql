-- Wave 0 Security Lockdown (Part 1: Zero-Downtime Backward-Compatible Hardening)
-- Safe to apply immediately before the updated frontend deploys.
-- Fixes: C-2, C-5 (anon NULL bypass + score replay), C-7, H-2, H-3, H-4 (partial), H-8, M-4, M-6
-- Also provisions new SECURITY DEFINER RPCs required before Part 2 strict RLS lockdown.

-- ============================================================================
-- 1. Lock search_path on all helper & trigger functions (H-8)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.users
    WHERE id = auth.uid()
      AND role = 'superadmin'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT role FROM public.users WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_approved_teacher()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users
    WHERE id = auth.uid()
      AND role = 'teacher'
      AND COALESCE(approved, false) = true
  );
$$;

CREATE OR REPLACE FUNCTION public.get_my_school_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT school_id FROM public.users WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.handle_oauth_user_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NOT NULL THEN
    DELETE FROM public.users
    WHERE lower(email) = lower(NEW.email)
      AND id <> NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_expired_assignments()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.quiz_assignments
  SET status = 'expired'
  WHERE status IN ('pending', 'in_progress')
    AND deadline < NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.update_quiz_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_quiz_updated_at_on_question_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.quizzes SET updated_at = NOW() WHERE id = OLD.quiz_id;
    RETURN OLD;
  ELSE
    UPDATE public.quizzes SET updated_at = NOW() WHERE id = NEW.quiz_id;
    RETURN NEW;
  END IF;
END;
$$;

-- Harden get_pending_assignment_count (H-4 + search_path)
CREATE OR REPLACE FUNCTION public.get_pending_assignment_count(p_student_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_uid IS NULL OR (p_student_id IS DISTINCT FROM v_uid AND NOT public.is_superadmin()) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  UPDATE public.quiz_assignments
  SET status = 'expired'
  WHERE student_id = p_student_id
    AND status IN ('pending', 'in_progress')
    AND deadline < NOW();

  SELECT COUNT(*)::integer INTO v_count
  FROM public.quiz_assignments
  WHERE student_id = p_student_id
    AND status IN ('pending', 'in_progress');

  RETURN COALESCE(v_count, 0);
END;
$$;

-- ============================================================================
-- 2. Harden teacher/admin student management RPCs (M-4, M-5)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_student_account(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_approved_teacher boolean;
  v_target_valid boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Permission denied: Authentication required.';
  END IF;

  SELECT (role = 'teacher' AND COALESCE(approved, false) = true)
  INTO v_is_approved_teacher
  FROM public.users
  WHERE id = v_uid;

  IF NOT COALESCE(v_is_approved_teacher, false) THEN
    RAISE EXCEPTION 'Permission denied: Only approved teachers can perform this action.';
  END IF;

  SELECT (role = 'student' AND teacher_id = v_uid)
  INTO v_target_valid
  FROM public.users
  WHERE id = target_user_id;

  IF NOT COALESCE(v_target_valid, false) THEN
    RAISE EXCEPTION 'Permission denied: You can only delete students linked to your account.';
  END IF;

  DELETE FROM auth.sessions WHERE user_id = target_user_id;
  DELETE FROM auth.refresh_tokens WHERE user_id = target_user_id::text;
  DELETE FROM public.users WHERE id = target_user_id;
  DELETE FROM auth.users WHERE id = target_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_student_account(
  target_user_id uuid,
  new_name text,
  new_student_id text,
  new_password text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_approved_teacher boolean;
  v_target_valid boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Permission denied: Authentication required.';
  END IF;

  SELECT (role = 'teacher' AND COALESCE(approved, false) = true)
  INTO v_is_approved_teacher
  FROM public.users
  WHERE id = v_uid;

  IF NOT COALESCE(v_is_approved_teacher, false) THEN
    RAISE EXCEPTION 'Permission denied: Only approved teachers can perform this action.';
  END IF;

  SELECT (role = 'student' AND teacher_id = v_uid)
  INTO v_target_valid
  FROM public.users
  WHERE id = target_user_id;

  IF NOT COALESCE(v_target_valid, false) THEN
    RAISE EXCEPTION 'Permission denied: You can only edit students currently linked to your account.';
  END IF;

  UPDATE public.users
  SET
    name = new_name,
    student_id = new_student_id
  WHERE id = target_user_id;

  IF new_password IS NOT NULL AND new_password <> '' THEN
    IF char_length(new_password) < 8 THEN
      RAISE EXCEPTION 'Password must be at least 8 characters long.';
    END IF;

    UPDATE auth.users
    SET encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf', 10))
    WHERE id = target_user_id;

    -- Revoke existing sessions so stolen/old sessions cannot persist after password reset
    DELETE FROM auth.sessions WHERE user_id = target_user_id;
    DELETE FROM auth.refresh_tokens WHERE user_id = target_user_id::text;
  END IF;
END;
$$;

-- SuperAdmin full user deletion RPC (cleans both public.users and auth.users - M-5)
CREATE OR REPLACE FUNCTION public.delete_user_account_admin(p_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Permission denied: Superadmin required.';
  END IF;

  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'Cannot delete your own superadmin account.';
  END IF;

  DELETE FROM auth.sessions WHERE user_id = p_target_user_id;
  DELETE FROM auth.refresh_tokens WHERE user_id = p_target_user_id::text;
  DELETE FROM public.users WHERE id = p_target_user_id;
  DELETE FROM auth.users WHERE id = p_target_user_id;
END;
$$;

-- ============================================================================
-- 3. Lock down public.users privilege escalation (C-2)
-- ============================================================================

DROP POLICY IF EXISTS "users_can_update_own_profile" ON public.users;
DROP POLICY IF EXISTS "users_update_own" ON public.users;
DROP POLICY IF EXISTS "teachers_can_update_their_students" ON public.users;
DROP POLICY IF EXISTS "teachers_approve_students" ON public.users;

CREATE POLICY "users_update_own"
  ON public.users
  FOR UPDATE
  TO authenticated
  USING (id = (select auth.uid()))
  WITH CHECK (id = (select auth.uid()));

CREATE POLICY "teachers_manage_students"
  ON public.users
  FOR UPDATE
  TO authenticated
  USING (
    role = 'student'
    AND (select public.is_approved_teacher())
    AND (
      teacher_id = (select auth.uid())
      OR (
        teacher_id IS NULL
        AND (
          (select public.get_my_school_id()) IS NULL
          OR school_id IS NULL
          OR school_id = (select public.get_my_school_id())
        )
      )
    )
  )
  WITH CHECK (
    role = 'student'
    AND (teacher_id IS NULL OR teacher_id = (select auth.uid()))
  );

-- Guard INSERT on public.users (prevents self-inserting superadmin or fake auth IDs)
CREATE OR REPLACE FUNCTION public.guard_user_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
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

  -- Must correspond to a real auth.users account with matching email
  IF NOT EXISTS (
    SELECT 1
    FROM auth.users au
    WHERE au.id = NEW.id
      AND lower(COALESCE(au.email, '')) = lower(COALESCE(NEW.email, ''))
  ) THEN
    RAISE EXCEPTION 'Profile must match an existing auth user.';
  END IF;

  -- Prevent forging progression fields
  NEW.total_xp := 0;
  NEW.level := 1;
  NEW.password := NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_insert ON public.users;
CREATE TRIGGER trg_guard_user_insert
  BEFORE INSERT ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_user_insert();

-- Guard UPDATE on public.users (prevents privilege escalation on own or student rows)
CREATE OR REPLACE FUNCTION public.guard_user_privilege_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jwt_role text := current_setting('request.jwt.claim.role', true);
  v_is_approved_teacher boolean;
BEGIN
  IF current_user IN ('postgres', 'supabase_admin')
     OR v_jwt_role = 'service_role'
     OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update user profile.';
  END IF;

  -- Never allow setting superadmin role from non-superadmin caller
  IF NEW.role = 'superadmin' AND OLD.role IS DISTINCT FROM 'superadmin' THEN
    RAISE EXCEPTION 'Permission denied: cannot elevate role to superadmin.';
  END IF;

  IF OLD.id = v_uid THEN
    -- Self-update rules
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      IF NOT (OLD.role IS NULL AND NEW.role IN ('student', 'teacher')) THEN
        RAISE EXCEPTION 'Permission denied: role cannot be changed once set.';
      END IF;
    END IF;

    IF NEW.approved IS DISTINCT FROM OLD.approved THEN
      RAISE EXCEPTION 'Permission denied: approval status cannot be self-modified.';
    END IF;

    IF NEW.verified IS DISTINCT FROM OLD.verified THEN
      IF COALESCE(NEW.verified, false) = true THEN
        IF NOT EXISTS (
          SELECT 1 FROM auth.users
          WHERE id = v_uid AND email_confirmed_at IS NOT NULL
        ) THEN
          RAISE EXCEPTION 'Permission denied: email is not confirmed.';
        END IF;
      END IF;
    END IF;

    IF NEW.teacher_id IS DISTINCT FROM OLD.teacher_id
       OR NEW.teacher_invite_code IS DISTINCT FROM OLD.teacher_invite_code
       OR NEW.school_id IS DISTINCT FROM OLD.school_id THEN
      IF NOT (
        OLD.role IS NULL
        OR (OLD.role = 'student' AND OLD.teacher_id IS NULL)
        OR (OLD.role = 'teacher' AND OLD.school_id IS NULL)
      ) THEN
        RAISE EXCEPTION 'Permission denied: school or teacher assignment cannot be self-modified.';
      END IF;
    END IF;

    IF NEW.teacher_code IS DISTINCT FROM OLD.teacher_code THEN
      IF NOT (NEW.role = 'teacher' AND OLD.teacher_code IS NULL) THEN
        RAISE EXCEPTION 'Permission denied: teacher code cannot be modified.';
      END IF;
    END IF;

    NEW.total_xp := OLD.total_xp;
    NEW.level := OLD.level;
    NEW.password := NULL;
    RETURN NEW;
  ELSE
    -- Approved teacher managing a linked/unlinked student
    SELECT (role = 'teacher' AND COALESCE(approved, false) = true)
    INTO v_is_approved_teacher
    FROM public.users
    WHERE id = v_uid;

    IF NOT COALESCE(v_is_approved_teacher, false) THEN
      RAISE EXCEPTION 'Permission denied: only approved teachers can update student records.';
    END IF;

    IF OLD.role IS DISTINCT FROM 'student' OR NEW.role IS DISTINCT FROM 'student' THEN
      RAISE EXCEPTION 'Permission denied: teachers may only manage student accounts.';
    END IF;

    IF NEW.teacher_id IS NOT NULL AND NEW.teacher_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Permission denied: cannot assign student to another teacher.';
    END IF;

    -- Preserve sensitive columns teachers shouldn't mutate directly
    NEW.email := OLD.email;
    NEW.teacher_code := OLD.teacher_code;
    NEW.total_xp := OLD.total_xp;
    NEW.level := OLD.level;
    NEW.password := NULL;
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_privilege_columns ON public.users;
CREATE TRIGGER trg_guard_user_privilege_columns
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_user_privilege_columns();

-- ============================================================================
-- 4. Live Quiz Score Integrity Lockdown (C-5) + Server Question Timestamp
-- ============================================================================

ALTER TABLE public.quiz_sessions
  ADD COLUMN IF NOT EXISTS question_started_at timestamptz;

CREATE OR REPLACE FUNCTION public.track_session_question_started_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'question_active' AND (
    TG_OP = 'INSERT'
    OR OLD.status IS DISTINCT FROM 'question_active'
    OR NEW.current_question_index IS DISTINCT FROM OLD.current_question_index
  ) THEN
    NEW.question_started_at := NOW();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_track_session_question_started_at ON public.quiz_sessions;
CREATE TRIGGER trg_track_session_question_started_at
  BEFORE INSERT OR UPDATE ON public.quiz_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.track_session_question_started_at();

CREATE OR REPLACE FUNCTION public.validate_and_correct_answer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jwt_role text := current_setting('request.jwt.claim.role', true);
  v_session RECORD;
  v_question RECORD;
  v_is_survey boolean := false;
  v_option_count integer;
  v_correct boolean;
  v_expected_question_id uuid;
  v_base_points integer;
  v_time_limit integer;
  v_elapsed_sec numeric;
  v_max_allowed_points integer;
BEGIN
  -- Verify participant ownership for non-admin callers
  IF NOT (current_user IN ('postgres', 'supabase_admin') OR v_jwt_role = 'service_role' OR public.is_superadmin()) THEN
    IF v_uid IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.session_participants sp
      WHERE sp.id = NEW.participant_id
        AND sp.session_id = NEW.session_id
        AND sp.user_id = v_uid
    ) THEN
      RAISE EXCEPTION 'Permission denied: invalid participant for session.';
    END IF;
  END IF;

  SELECT status, current_question_index, quiz_id, question_order, question_started_at
  INTO v_session
  FROM public.quiz_sessions
  WHERE id = NEW.session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found: %', NEW.session_id;
  END IF;

  IF v_session.status NOT IN ('question_active', 'showing_results') THEN
    RAISE EXCEPTION 'Cannot submit answer: session status is "%"', v_session.status;
  END IF;

  SELECT COALESCE(is_survey, false)
  INTO v_is_survey
  FROM public.quizzes
  WHERE id = v_session.quiz_id;

  SELECT id, options, points, time_limit, quiz_id
  INTO v_question
  FROM public.questions
  WHERE id = NEW.question_id;

  IF NOT FOUND OR v_question.quiz_id <> v_session.quiz_id THEN
    RAISE EXCEPTION 'Question does not belong to this quiz';
  END IF;

  IF v_session.question_order IS NOT NULL
     AND array_length(v_session.question_order, 1) > COALESCE(v_session.current_question_index, 0) THEN
    v_expected_question_id := v_session.question_order[COALESCE(v_session.current_question_index, 0) + 1];
  ELSE
    SELECT q.id INTO v_expected_question_id
    FROM public.questions q
    WHERE q.quiz_id = v_session.quiz_id
    ORDER BY q.order_index ASC
    LIMIT 1
    OFFSET COALESCE(v_session.current_question_index, 0);
  END IF;

  IF v_expected_question_id IS NOT NULL AND NEW.question_id <> v_expected_question_id THEN
    RAISE EXCEPTION 'Cannot submit answer for a question that is not currently active';
  END IF;

  v_option_count := jsonb_array_length(COALESCE(v_question.options, '[]'::jsonb));
  IF NEW.selected_option_index IS NULL
     OR NEW.selected_option_index < 0
     OR NEW.selected_option_index >= v_option_count THEN
    RAISE EXCEPTION 'selected_option_index is out of bounds';
  END IF;

  v_base_points := GREATEST(0, COALESCE(v_question.points, 100));
  v_time_limit := GREATEST(1, COALESCE(v_question.time_limit, 30));

  IF v_is_survey THEN
    NEW.is_correct := false;
    NEW.points_earned := 0;
    RETURN NEW;
  END IF;

  v_correct := COALESCE(
    (v_question.options -> NEW.selected_option_index ->> 'is_correct')::boolean,
    false
  );
  NEW.is_correct := v_correct;

  IF NOT v_correct THEN
    NEW.points_earned := 0;
  ELSE
    -- Cap speed bonus against server-measured question_started_at (with 3s network grace)
    IF v_session.question_started_at IS NOT NULL THEN
      v_elapsed_sec := GREATEST(0, EXTRACT(EPOCH FROM (NOW() - v_session.question_started_at)) - 3);
      v_max_allowed_points := v_base_points + FLOOR(
        GREATEST(0, (v_time_limit - v_elapsed_sec) / v_time_limit) * v_base_points
      )::integer;
    ELSE
      v_max_allowed_points := v_base_points * 2;
    END IF;

    IF NEW.points_earned IS NULL OR NEW.points_earned < 0 THEN
      NEW.points_earned := v_base_points;
    ELSIF NEW.points_earned > v_max_allowed_points THEN
      NEW.points_earned := v_max_allowed_points;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_participant_score_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jwt_role text := current_setting('request.jwt.claim.role', true);
BEGIN
  IF COALESCE(NEW.score, 0) = COALESCE(OLD.score, 0) THEN
    RETURN NEW;
  END IF;

  IF current_setting('app.score_update_via_rpc', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF current_user IN ('postgres', 'supabase_admin')
     OR v_jwt_role = 'service_role'
     OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  -- Only the host teacher of THIS session can adjust participant scores (e.g. shared-device attribution)
  IF v_uid IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.quiz_sessions qs
    WHERE qs.id = NEW.session_id
      AND qs.host_id = v_uid
  ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Direct score modification is not allowed.';
END;
$$;

-- Make increment_participant_score idempotent (recomputes from quiz_answers) & reject anon/NULL
CREATE OR REPLACE FUNCTION public.increment_participant_score(p_participant_id uuid, p_delta integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_participant RECORD;
  v_computed_score integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT sp.id, sp.user_id, sp.session_id
  INTO v_participant
  FROM public.session_participants sp
  WHERE sp.id = p_participant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant not found';
  END IF;

  IF v_participant.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You can only update your own score';
  END IF;

  -- Ignore client-supplied p_delta; authoritatively sum validated quiz_answers
  SELECT COALESCE(SUM(qa.points_earned), 0)::integer
  INTO v_computed_score
  FROM public.quiz_answers qa
  WHERE qa.participant_id = p_participant_id
    AND qa.session_id = v_participant.session_id;

  PERFORM set_config('app.score_update_via_rpc', 'true', true);

  UPDATE public.session_participants
  SET score = v_computed_score
  WHERE id = p_participant_id;

  RETURN v_computed_score;
END;
$$;

-- ============================================================================
-- 5. Assigned Quiz Integrity Lockdown (C-7)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.validate_and_correct_assignment_answer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jwt_role text := current_setting('request.jwt.claim.role', true);
  v_assignment RECORD;
  v_question RECORD;
  v_is_survey boolean := false;
  v_option_count integer;
  v_correct boolean;
BEGIN
  SELECT id, quiz_id, student_id, teacher_id, status, deadline
  INTO v_assignment
  FROM public.quiz_assignments
  WHERE id = NEW.assignment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment not found';
  END IF;

  IF NOT (current_user IN ('postgres', 'supabase_admin') OR v_jwt_role = 'service_role' OR public.is_superadmin()) THEN
    IF v_uid IS NULL OR v_assignment.student_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Permission denied: not your assignment';
    END IF;

    IF v_assignment.status NOT IN ('pending', 'in_progress') THEN
      RAISE EXCEPTION 'Assignment is already %', v_assignment.status;
    END IF;

    IF NOW() > v_assignment.deadline + interval '15 seconds' THEN
      RAISE EXCEPTION 'Assignment deadline has passed';
    END IF;
  END IF;

  SELECT COALESCE(is_survey, false)
  INTO v_is_survey
  FROM public.quizzes
  WHERE id = v_assignment.quiz_id;

  SELECT id, quiz_id, options, points
  INTO v_question
  FROM public.questions
  WHERE id = NEW.question_id;

  IF NOT FOUND OR v_question.quiz_id <> v_assignment.quiz_id THEN
    RAISE EXCEPTION 'Question does not belong to this assignment';
  END IF;

  v_option_count := jsonb_array_length(COALESCE(v_question.options, '[]'::jsonb));
  IF NEW.selected_option_index IS NULL
     OR NEW.selected_option_index < 0
     OR NEW.selected_option_index >= v_option_count THEN
    RAISE EXCEPTION 'Selected option index out of bounds';
  END IF;

  IF v_is_survey THEN
    NEW.is_correct := false;
    NEW.points_earned := 0;
  ELSE
    v_correct := COALESCE(
      (v_question.options -> NEW.selected_option_index ->> 'is_correct')::boolean,
      false
    );
    NEW.is_correct := v_correct;
    NEW.points_earned := CASE WHEN v_correct THEN GREATEST(0, COALESCE(v_question.points, 100)) ELSE 0 END;
  END IF;

  NEW.answered_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_assignment_answer ON public.assignment_answers;
CREATE TRIGGER trg_validate_assignment_answer
  BEFORE INSERT OR UPDATE ON public.assignment_answers
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_and_correct_assignment_answer();

CREATE OR REPLACE FUNCTION public.guard_student_assignment_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jwt_role text := current_setting('request.jwt.claim.role', true);
  v_is_survey boolean := false;
  v_score integer := 0;
  v_correct_count integer := 0;
BEGIN
  IF current_user IN ('postgres', 'supabase_admin')
     OR v_jwt_role = 'service_role'
     OR public.is_superadmin()
     OR (v_uid IS NOT NULL AND OLD.teacher_id = v_uid) THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NULL OR OLD.student_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF OLD.status IN ('completed', 'expired') THEN
    RAISE EXCEPTION 'Cannot modify a % assignment', OLD.status;
  END IF;

  -- Lock immutable teacher-controlled fields
  NEW.quiz_id := OLD.quiz_id;
  NEW.teacher_id := OLD.teacher_id;
  NEW.student_id := OLD.student_id;
  NEW.deadline := OLD.deadline;
  NEW.assigned_at := OLD.assigned_at;
  NEW.total_questions := OLD.total_questions;
  NEW.email_sent := OLD.email_sent;
  NEW.email_sent_at := OLD.email_sent_at;

  IF NEW.status NOT IN ('pending', 'in_progress', 'completed') THEN
    RAISE EXCEPTION 'Invalid assignment status transition';
  END IF;

  IF NEW.status = 'completed' THEN
    IF NOW() > OLD.deadline + interval '30 seconds' THEN
      RAISE EXCEPTION 'Assignment deadline has passed';
    END IF;

    SELECT COALESCE(is_survey, false)
    INTO v_is_survey
    FROM public.quizzes
    WHERE id = OLD.quiz_id;

    IF v_is_survey THEN
      NEW.score := 0;
      NEW.correct_answers := 0;
    ELSE
      SELECT
        COALESCE(SUM(aa.points_earned), 0)::integer,
        COALESCE(COUNT(*) FILTER (WHERE aa.is_correct = true), 0)::integer
      INTO v_score, v_correct_count
      FROM public.assignment_answers aa
      WHERE aa.assignment_id = OLD.id;

      NEW.score := v_score;
      NEW.correct_answers := v_correct_count;
    END IF;

    NEW.completed_at := NOW();
  ELSE
    -- Cannot alter scores/completion while in progress
    NEW.score := OLD.score;
    NEW.correct_answers := OLD.correct_answers;
    NEW.completed_at := OLD.completed_at;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_student_assignment_update ON public.quiz_assignments;
CREATE TRIGGER trg_guard_student_assignment_update
  BEFORE UPDATE ON public.quiz_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_student_assignment_update();

-- ============================================================================
-- 6. Vocab Battle Hardening (H-2)
-- ============================================================================

DROP FUNCTION IF EXISTS public.complete_vocab_battle_match(
  uuid, uuid, integer, integer, integer, integer, integer, integer, integer, jsonb
);

CREATE OR REPLACE FUNCTION public.guard_vocab_battle_match_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := current_setting('request.jwt.claim.role', true);
BEGIN
  IF current_setting('app.vb_finalize_via_rpc', true) = 'true'
     OR current_user IN ('postgres', 'supabase_admin')
     OR v_jwt_role = 'service_role'
     OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF OLD.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'Completed or cancelled matches cannot be modified.';
  END IF;

  IF NEW.status = 'completed' THEN
    RAISE EXCEPTION 'Matches must be finalized via finalize_vocab_battle_match RPC.';
  END IF;

  -- Lock immutable match identity & metadata fields
  NEW.pin := OLD.pin;
  NEW.teacher_id := OLD.teacher_id;
  NEW.school_id := OLD.school_id;
  NEW.vocab_list_id := OLD.vocab_list_id;
  NEW.vocab_list_title := OLD.vocab_list_title;
  NEW.host_id := OLD.host_id;
  NEW.guest_id := OLD.guest_id;
  NEW.settings_snapshot := OLD.settings_snapshot;
  NEW.winner_id := OLD.winner_id;
  NEW.completed_at := OLD.completed_at;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_vocab_battle_match_update ON public.vocab_battle_matches;
CREATE TRIGGER trg_guard_vocab_battle_match_update
  BEFORE UPDATE ON public.vocab_battle_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_vocab_battle_match_update();

CREATE OR REPLACE FUNCTION public.finalize_vocab_battle_match(
  p_match_id uuid,
  p_winner_id uuid,
  p_host_hp integer,
  p_guest_hp integer,
  p_host_shots integer,
  p_guest_shots integer,
  p_host_intercepts integer,
  p_guest_intercepts integer,
  p_host_duds integer,
  p_guest_duds integer,
  p_total_turns integer,
  p_missed_words jsonb DEFAULT '[]'::jsonb
)
RETURNS public.vocab_battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.vocab_battle_matches%ROWTYPE;
  v_host_hp integer := GREATEST(0, COALESCE(p_host_hp, 0));
  v_guest_hp integer := GREATEST(0, COALESCE(p_guest_hp, 0));
  v_host_shots integer := GREATEST(0, COALESCE(p_host_shots, 0));
  v_guest_shots integer := GREATEST(0, COALESCE(p_guest_shots, 0));
  v_host_intercepts integer := GREATEST(0, COALESCE(p_host_intercepts, 0));
  v_guest_intercepts integer := GREATEST(0, COALESCE(p_guest_intercepts, 0));
  v_host_duds integer := GREATEST(0, COALESCE(p_host_duds, 0));
  v_guest_duds integer := GREATEST(0, COALESCE(p_guest_duds, 0));
  v_total_turns integer := GREATEST(0, COALESCE(p_total_turns, 0));
  v_max_hp integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT *
  INTO v_match
  FROM public.vocab_battle_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;

  IF v_uid <> v_match.host_id AND v_uid <> COALESCE(v_match.guest_id, v_match.host_id) THEN
    RAISE EXCEPTION 'NOT_MATCH_PARTICIPANT';
  END IF;

  IF v_match.status = 'completed' THEN
    RETURN v_match;
  END IF;

  IF v_match.status <> 'active' THEN
    RAISE EXCEPTION 'MATCH_NOT_ACTIVE';
  END IF;

  v_max_hp := GREATEST(1, COALESCE((v_match.settings_snapshot->>'shipHealth')::integer, 10));
  v_host_hp := LEAST(v_host_hp, v_max_hp);
  v_guest_hp := LEAST(v_guest_hp, v_max_hp);

  IF p_winner_id IS NULL THEN
    IF v_host_hp <= 0
       OR v_guest_hp <= 0
       OR v_host_hp <> v_guest_hp
       OR v_host_duds <> v_guest_duds
       OR v_host_intercepts <> v_guest_intercepts THEN
      RAISE EXCEPTION 'INVALID_DRAW';
    END IF;
  ELSIF p_winner_id IS DISTINCT FROM v_match.host_id
    AND p_winner_id IS DISTINCT FROM v_match.guest_id THEN
    RAISE EXCEPTION 'INVALID_WINNER';
  END IF;

  PERFORM set_config('app.vb_finalize_via_rpc', 'true', true);

  UPDATE public.vocab_battle_matches
  SET
    status = 'completed',
    winner_id = p_winner_id,
    host_hp_remaining = v_host_hp,
    guest_hp_remaining = v_guest_hp,
    host_shots_fired = v_host_shots,
    guest_shots_fired = v_guest_shots,
    host_intercepts = v_host_intercepts,
    guest_intercepts = v_guest_intercepts,
    host_duds = v_host_duds,
    guest_duds = v_guest_duds,
    total_turns = v_total_turns,
    live_state = CASE
      WHEN live_state IS NOT NULL THEN
        live_state || jsonb_build_object(
          'phase', 'finished',
          'hostHp', v_host_hp,
          'guestHp', v_guest_hp,
          'hostShotsFired', v_host_shots,
          'guestShotsFired', v_guest_shots,
          'hostIntercepts', v_host_intercepts,
          'guestIntercepts', v_guest_intercepts,
          'hostDuds', v_host_duds,
          'guestDuds', v_guest_duds,
          'totalTurns', v_total_turns,
          'activeShot', NULL,
          'winnerRole', CASE
            WHEN p_winner_id = v_match.host_id THEN 'host'
            WHEN p_winner_id = v_match.guest_id THEN 'guest'
            ELSE NULL
          END,
          'finishReason', CASE
            WHEN v_host_hp <= 0 OR v_guest_hp <= 0 THEN 'ship_sunk'
            ELSE 'ammo_depleted'
          END
        )
      ELSE live_state
    END,
    completed_at = now()
  WHERE id = v_match.id
  RETURNING * INTO v_match;

  -- Validate missed words against authoritative settings_snapshot->items & cap at 100
  IF jsonb_typeof(p_missed_words) = 'array' AND jsonb_array_length(p_missed_words) > 0 THEN
    INSERT INTO public.vocab_battle_missed_words (
      match_id,
      teacher_id,
      vocab_list_id,
      defender_id,
      attacker_id,
      pair_id,
      ja_text,
      en_text,
      dud_attempts
    )
    SELECT
      v_match.id,
      v_match.teacher_id,
      v_match.vocab_list_id,
      CASE
        WHEN (elem->>'defenderRole') = 'host' THEN v_match.host_id
        ELSE v_match.guest_id
      END,
      CASE
        WHEN (elem->>'defenderRole') = 'host' THEN v_match.guest_id
        ELSE v_match.host_id
      END,
      snap_item->>'id',
      snap_item->>'ja',
      snap_item->>'en',
      LEAST(20, GREATEST(0, COALESCE((elem->>'dudAttempts')::integer, 0)))
    FROM (
      SELECT elem
      FROM jsonb_array_elements(p_missed_words) AS elem
      LIMIT 100
    ) capped
    JOIN LATERAL (
      SELECT item AS snap_item
      FROM jsonb_array_elements(COALESCE(v_match.settings_snapshot->'items', '[]'::jsonb)) AS item
      WHERE item->>'id' = COALESCE(capped.elem->>'pairId', '')
      LIMIT 1
    ) matched ON true
    WHERE v_match.guest_id IS NOT NULL
      AND COALESCE(snap_item->>'ja', '') <> ''
      AND COALESCE(snap_item->>'en', '') <> '';
  END IF;

  RETURN v_match;
END;
$$;

-- Restrict school-shared vocab_lists reads to teachers/superadmins
DROP POLICY IF EXISTS "vocab_lists_select" ON public.vocab_lists;
CREATE POLICY "vocab_lists_select"
  ON public.vocab_lists
  FOR SELECT
  TO authenticated
  USING (
    created_by = (select auth.uid())
    OR (
      is_shared_school = true
      AND school_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = (select auth.uid())
          AND u.role IN ('teacher', 'superadmin')
          AND u.school_id = public.vocab_lists.school_id
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users student
      JOIN public.teacher_battle_settings tbs ON tbs.teacher_id = student.teacher_id
      WHERE student.id = (select auth.uid())
        AND student.role = 'student'
        AND student.approved = true
        AND tbs.active_vocab_list_id = public.vocab_lists.id
    )
    OR (select public.is_superadmin())
  );

-- ============================================================================
-- 7. Storage, View, Quizzes, Sessions, Achievements Lockdown (H-3, H-4, M-6)
-- ============================================================================

-- Block SVG uploads in quiz-images and user-avatars buckets
UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
WHERE id IN ('quiz-images', 'user-avatars');

-- Fix user-avatars cross-user overwrite/delete & restrict quiz-* uploads to approved teachers/superadmins
DROP POLICY IF EXISTS "Authenticated users can upload avatars" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own avatars" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload quiz images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload quiz videos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload quiz gifs" ON storage.objects;

CREATE POLICY "Authenticated users can upload own avatars"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = (select auth.uid())::text
      OR name LIKE 'avatars/avatar_' || (select auth.uid())::text || '.%'
    )
  );

CREATE POLICY "Users can update their own avatars"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = (select auth.uid())::text
      OR name LIKE 'avatars/avatar_' || (select auth.uid())::text || '.%'
    )
  )
  WITH CHECK (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = (select auth.uid())::text
      OR name LIKE 'avatars/avatar_' || (select auth.uid())::text || '.%'
    )
  );

CREATE POLICY "Users can delete their own avatars"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = (select auth.uid())::text
      OR name LIKE 'avatars/avatar_' || (select auth.uid())::text || '.%'
    )
  );

CREATE POLICY "Teachers can upload quiz images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'quiz-images'
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid())
        AND ((u.role = 'teacher' AND COALESCE(u.approved, false) = true) OR u.role = 'superadmin')
    )
  );

CREATE POLICY "Teachers can upload quiz videos"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'quiz-videos'
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid())
        AND ((u.role = 'teacher' AND COALESCE(u.approved, false) = true) OR u.role = 'superadmin')
    )
  );

CREATE POLICY "Teachers can upload quiz gifs"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'quiz-gifs'
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid())
        AND ((u.role = 'teacher' AND COALESCE(u.approved, false) = true) OR u.role = 'superadmin')
    )
  );

-- Fix folder_tree_with_counts SECURITY DEFINER view bypass (M-6)
CREATE OR REPLACE VIEW public.folder_tree_with_counts
WITH (security_invoker = true) AS
SELECT
  f.id,
  f.name,
  f.parent_folder_id,
  f.created_by,
  f.color,
  f.icon,
  f.order_index,
  f.created_at,
  f.updated_at,
  count(DISTINCT q.id) AS quiz_count,
  count(DISTINCT sf.id) AS subfolder_count
FROM public.quiz_folders f
LEFT JOIN public.quizzes q ON q.folder_id = f.id
LEFT JOIN public.quiz_folders sf ON sf.parent_folder_id = f.id
GROUP BY f.id, f.name, f.parent_folder_id, f.created_by, f.color, f.icon, f.order_index, f.created_at, f.updated_at;

-- Restrict quiz_sessions INSERT to approved teachers/superadmins (H-4)
DROP POLICY IF EXISTS "Teachers can create quiz sessions" ON public.quiz_sessions;
CREATE POLICY "Teachers can create quiz sessions"
  ON public.quiz_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    host_id = (select auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid())
        AND ((u.role = 'teacher' AND COALESCE(u.approved, false) = true) OR u.role = 'superadmin')
    )
  );

-- Scope quizzes INSERT and teacher SELECT (H-4)
DROP POLICY IF EXISTS "teachers_can_create_quizzes" ON public.quizzes;
CREATE POLICY "teachers_can_create_quizzes"
  ON public.quizzes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = (select auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid())
        AND ((u.role = 'teacher' AND COALESCE(u.approved, false) = true) OR u.role = 'superadmin')
    )
  );

DROP POLICY IF EXISTS "teachers_can_view_quizzes" ON public.quizzes;
CREATE POLICY "teachers_can_view_quizzes"
  ON public.quizzes
  FOR SELECT
  TO authenticated
  USING (
    created_by = (select auth.uid())
    OR is_public = true
    OR is_global = true
    OR (select public.is_superadmin())
  );

-- Stop students self-inserting fake achievements (M-6)
DROP POLICY IF EXISTS "system_insert_achievements" ON public.user_achievements;

-- ============================================================================
-- 8. New Wave 0 RPCs (For Lockstep Frontend Rollout & Part 2 Strict Lockdown)
-- ============================================================================

-- 8a. Registration / Teacher Invite Code validation (replaces anon users SELECT)
CREATE OR REPLACE FUNCTION public.validate_teacher_invite_code(p_code text)
RETURNS TABLE(teacher_id uuid, teacher_name text, school_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean text := upper(regexp_replace(COALESCE(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
BEGIN
  IF length(v_clean) < 4 OR length(v_clean) > 20 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT u.id, u.name, u.school_id
  FROM public.users u
  WHERE u.role = 'teacher'
    AND upper(regexp_replace(COALESCE(u.teacher_code, ''), '[^A-Za-z0-9]', '', 'g')) = v_clean
  LIMIT 1;
END;
$$;

-- 8b. Check duplicate student_id without disclosing registered email (M-7)
CREATE OR REPLACE FUNCTION public.check_student_id_exists(p_teacher_id uuid, p_student_id text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_teacher_id IS NULL OR btrim(COALESCE(p_student_id, '')) = '' THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.teacher_id = p_teacher_id
      AND u.student_id = btrim(p_student_id)
      AND u.role = 'student'
  );
END;
$$;

-- 8c. Check teacher code uniqueness without exposing public.users
CREATE OR REPLACE FUNCTION public.is_teacher_code_available(p_code text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean text := upper(btrim(COALESCE(p_code, '')));
BEGIN
  IF v_clean = '' THEN
    RETURN FALSE;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1 FROM public.users u WHERE u.teacher_code = v_clean
  );
END;
$$;

-- 8d. Poll approval status by email on RegistrationSuccess without anon users SELECT
CREATE OR REPLACE FUNCTION public.check_registration_approved(p_email text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
BEGIN
  IF v_email = '' THEN
    RETURN FALSE;
  END IF;

  RETURN COALESCE(
    (SELECT u.approved FROM public.users u WHERE lower(u.email) = v_email LIMIT 1),
    FALSE
  );
END;
$$;

-- 8e. Exact PIN session lookup (prevents PIN enumeration once USING(true) is dropped)
CREATE OR REPLACE FUNCTION public.lookup_session_by_pin(p_pin text)
RETURNS SETOF public.quiz_sessions
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pin text := btrim(COALESCE(p_pin, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_pin !~ '^[0-9]{6}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT qs.*
  FROM public.quiz_sessions qs
  WHERE qs.pin = v_pin
  ORDER BY qs.created_at DESC
  LIMIT 1;
END;
$$;

-- 8f. Student live session questions with answer keys stripped (C-6)
CREATE OR REPLACE FUNCTION public.get_student_session_questions(p_session_id uuid)
RETURNS TABLE(
  id uuid,
  quiz_id uuid,
  question_text text,
  question_type character varying,
  options jsonb,
  time_limit integer,
  points integer,
  order_index integer,
  image_url text,
  video_url text,
  gif_url text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT qs.id, qs.quiz_id, qs.host_id, qs.status
  INTO v_session
  FROM public.quiz_sessions qs
  WHERE qs.id = p_session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  IF v_session.host_id <> v_uid
     AND NOT public.is_superadmin()
     AND NOT EXISTS (
       SELECT 1 FROM public.session_participants sp
       WHERE sp.session_id = p_session_id AND sp.user_id = v_uid
     ) THEN
    RAISE EXCEPTION 'Permission denied: not a session participant';
  END IF;

  RETURN QUERY
  SELECT
    q.id,
    q.quiz_id,
    q.question_text,
    q.question_type,
    CASE
      WHEN v_session.status = 'completed' OR v_session.host_id = v_uid OR public.is_superadmin()
        THEN q.options
      ELSE COALESCE(
        (SELECT jsonb_agg(elem - 'is_correct') FROM jsonb_array_elements(COALESCE(q.options, '[]'::jsonb)) AS elem),
        '[]'::jsonb
      )
    END AS options,
    q.time_limit,
    q.points,
    q.order_index,
    q.image_url,
    q.video_url,
    q.gif_url
  FROM public.questions q
  WHERE q.quiz_id = v_session.quiz_id
  ORDER BY q.order_index ASC;
END;
$$;

-- 8g. Reveal correct option index ONLY during showing_results or completed (C-6)
CREATE OR REPLACE FUNCTION public.get_session_question_answer(p_session_id uuid, p_question_id uuid)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session RECORD;
  v_is_survey boolean := false;
  v_correct_idx integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT qs.id, qs.quiz_id, qs.host_id, qs.status
  INTO v_session
  FROM public.quiz_sessions qs
  WHERE qs.id = p_session_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_session.status NOT IN ('showing_results', 'completed') THEN
    RETURN NULL;
  END IF;

  IF v_session.host_id <> v_uid
     AND NOT public.is_superadmin()
     AND NOT EXISTS (
       SELECT 1 FROM public.session_participants sp
       WHERE sp.session_id = p_session_id AND sp.user_id = v_uid
     ) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  SELECT COALESCE(is_survey, false) INTO v_is_survey
  FROM public.quizzes WHERE id = v_session.quiz_id;
  IF v_is_survey THEN
    RETURN NULL;
  END IF;

  SELECT (ord - 1)::integer
  INTO v_correct_idx
  FROM public.questions q,
       LATERAL jsonb_array_elements(COALESCE(q.options, '[]'::jsonb)) WITH ORDINALITY AS t(elem, ord)
  WHERE q.id = p_question_id
    AND q.quiz_id = v_session.quiz_id
    AND COALESCE((t.elem->>'is_correct')::boolean, false) = true
  LIMIT 1;

  RETURN v_correct_idx;
END;
$$;

-- 8h. Atomic server-graded live answer submission (C-5 + C-6)
CREATE OR REPLACE FUNCTION public.submit_live_answer(
  p_session_id uuid,
  p_participant_id uuid,
  p_question_id uuid,
  p_selected_option_index integer,
  p_time_taken integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_question RECORD;
  v_session RECORD;
  v_is_survey boolean := false;
  v_base_points integer;
  v_time_limit integer;
  v_remaining integer;
  v_points_candidate integer;
  v_inserted RECORD;
  v_new_score integer;
  v_correct_idx integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.session_participants sp
    WHERE sp.id = p_participant_id
      AND sp.session_id = p_session_id
      AND sp.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Permission denied: invalid participant';
  END IF;

  SELECT qs.quiz_id, qs.status
  INTO v_session
  FROM public.quiz_sessions qs
  WHERE qs.id = p_session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  SELECT COALESCE(is_survey, false) INTO v_is_survey
  FROM public.quizzes WHERE id = v_session.quiz_id;

  SELECT id, points, time_limit, options
  INTO v_question
  FROM public.questions
  WHERE id = p_question_id AND quiz_id = v_session.quiz_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Question not found';
  END IF;

  v_base_points := GREATEST(0, COALESCE(v_question.points, 100));
  v_time_limit := GREATEST(1, COALESCE(v_question.time_limit, 30));
  v_remaining := GREATEST(0, LEAST(v_time_limit, v_time_limit - GREATEST(0, COALESCE(p_time_taken, 0))));
  v_points_candidate := v_base_points + FLOOR((v_remaining::numeric / v_time_limit::numeric) * v_base_points)::integer;

  INSERT INTO public.quiz_answers (
    session_id,
    participant_id,
    question_id,
    selected_option_index,
    is_correct,
    points_earned,
    time_taken
  )
  VALUES (
    p_session_id,
    p_participant_id,
    p_question_id,
    p_selected_option_index,
    false,
    v_points_candidate,
    GREATEST(0, LEAST(v_time_limit, COALESCE(p_time_taken, 0)))
  )
  RETURNING is_correct, points_earned INTO v_inserted;

  SELECT COALESCE(SUM(qa.points_earned), 0)::integer
  INTO v_new_score
  FROM public.quiz_answers qa
  WHERE qa.participant_id = p_participant_id
    AND qa.session_id = p_session_id;

  PERFORM set_config('app.score_update_via_rpc', 'true', true);
  UPDATE public.session_participants
  SET score = v_new_score
  WHERE id = p_participant_id;

  IF NOT v_is_survey THEN
    SELECT (ord - 1)::integer
    INTO v_correct_idx
    FROM jsonb_array_elements(COALESCE(v_question.options, '[]'::jsonb)) WITH ORDINALITY AS t(elem, ord)
    WHERE COALESCE((t.elem->>'is_correct')::boolean, false) = true
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'is_correct', v_inserted.is_correct,
    'points_earned', v_inserted.points_earned,
    'new_score', v_new_score,
    'correct_option_index', v_correct_idx
  );
END;
$$;

-- 8i. Student assignment questions with unanswered keys stripped (C-6)
CREATE OR REPLACE FUNCTION public.get_student_assignment_questions(p_assignment_id uuid)
RETURNS TABLE(
  id uuid,
  quiz_id uuid,
  question_text text,
  question_type character varying,
  options jsonb,
  time_limit integer,
  points integer,
  order_index integer,
  image_url text,
  video_url text,
  gif_url text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_assignment RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT qa.id, qa.quiz_id, qa.student_id, qa.teacher_id, qa.status
  INTO v_assignment
  FROM public.quiz_assignments qa
  WHERE qa.id = p_assignment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment not found';
  END IF;

  IF v_assignment.student_id <> v_uid
     AND v_assignment.teacher_id <> v_uid
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  RETURN QUERY
  SELECT
    q.id,
    q.quiz_id,
    q.question_text,
    q.question_type,
    CASE
      WHEN v_assignment.status IN ('completed', 'expired')
           OR v_assignment.teacher_id = v_uid
           OR public.is_superadmin()
           OR EXISTS (
             SELECT 1 FROM public.assignment_answers aa
             WHERE aa.assignment_id = p_assignment_id AND aa.question_id = q.id
           )
        THEN q.options
      ELSE COALESCE(
        (SELECT jsonb_agg(elem - 'is_correct') FROM jsonb_array_elements(COALESCE(q.options, '[]'::jsonb)) AS elem),
        '[]'::jsonb
      )
    END AS options,
    q.time_limit,
    q.points,
    q.order_index,
    q.image_url,
    q.video_url,
    q.gif_url
  FROM public.questions q
  WHERE q.quiz_id = v_assignment.quiz_id
  ORDER BY q.order_index ASC;
END;
$$;

-- 8j. Server-graded assignment answer submission (C-6 + C-7)
CREATE OR REPLACE FUNCTION public.submit_assignment_answer(
  p_assignment_id uuid,
  p_question_id uuid,
  p_selected_option_index integer,
  p_time_taken integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_assignment RECORD;
  v_is_survey boolean := false;
  v_row RECORD;
  v_correct_idx integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT qa.id, qa.quiz_id, qa.student_id
  INTO v_assignment
  FROM public.quiz_assignments qa
  WHERE qa.id = p_assignment_id;

  IF NOT FOUND OR v_assignment.student_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  INSERT INTO public.assignment_answers (
    assignment_id,
    question_id,
    selected_option_index,
    is_correct,
    points_earned,
    time_taken,
    answered_at
  )
  VALUES (
    p_assignment_id,
    p_question_id,
    p_selected_option_index,
    false,
    0,
    GREATEST(0, COALESCE(p_time_taken, 0)),
    NOW()
  )
  ON CONFLICT (assignment_id, question_id)
  DO UPDATE SET
    selected_option_index = EXCLUDED.selected_option_index,
    time_taken = EXCLUDED.time_taken,
    answered_at = NOW()
  RETURNING is_correct, points_earned INTO v_row;

  SELECT COALESCE(is_survey, false) INTO v_is_survey
  FROM public.quizzes WHERE id = v_assignment.quiz_id;

  IF NOT v_is_survey THEN
    SELECT (ord - 1)::integer
    INTO v_correct_idx
    FROM public.questions q,
         LATERAL jsonb_array_elements(COALESCE(q.options, '[]'::jsonb)) WITH ORDINALITY AS t(elem, ord)
    WHERE q.id = p_question_id
      AND q.quiz_id = v_assignment.quiz_id
      AND COALESCE((t.elem->>'is_correct')::boolean, false) = true
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'is_correct', v_row.is_correct,
    'points_earned', v_row.points_earned,
    'correct_option_index', v_correct_idx
  );
END;
$$;

-- 8k. Server-computed assignment completion (C-7)
CREATE OR REPLACE FUNCTION public.complete_assignment(
  p_assignment_id uuid,
  p_time_taken integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_updated RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.quiz_assignments
  SET
    status = 'completed',
    time_taken = COALESCE(p_time_taken, time_taken)
  WHERE id = p_assignment_id
    AND student_id = v_uid
  RETURNING score, correct_answers, completed_at, status INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment not found or permission denied';
  END IF;

  RETURN jsonb_build_object(
    'score', v_updated.score,
    'correct_answers', v_updated.correct_answers,
    'completed_at', v_updated.completed_at,
    'status', v_updated.status
  );
END;
$$;

-- ============================================================================
-- 9. Strict Function EXECUTE Grants (Eliminates Supabase 0028 Advisor Alerts)
-- ============================================================================

-- Trigger functions: no direct RPC execution by anon or authenticated
REVOKE ALL ON FUNCTION public.handle_oauth_user_cleanup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_user_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_user_privilege_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.track_session_question_started_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_and_correct_answer() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_participant_score_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_and_correct_assignment_answer() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_student_assignment_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_vocab_battle_match_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_expired_assignments() FROM PUBLIC, anon, authenticated;

-- Authenticated-only RPCs & RLS helpers
REVOKE ALL ON FUNCTION public.is_superadmin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_superadmin() TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

REVOKE ALL ON FUNCTION public.is_approved_teacher() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_approved_teacher() TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_school_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_school_id() TO authenticated;

REVOKE ALL ON FUNCTION public.get_pending_assignment_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_assignment_count(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.increment_participant_score(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_participant_score(uuid, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_student_account(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_student_account(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.update_student_account(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_student_account(uuid, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_user_account_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_user_account_admin(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.finalize_vocab_battle_match(uuid, uuid, integer, integer, integer, integer, integer, integer, integer, integer, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_vocab_battle_match(uuid, uuid, integer, integer, integer, integer, integer, integer, integer, integer, integer, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.lookup_session_by_pin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_session_by_pin(text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_student_session_questions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_session_questions(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_session_question_answer(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_session_question_answer(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_live_answer(uuid, uuid, uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_live_answer(uuid, uuid, uuid, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.get_student_assignment_questions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_assignment_questions(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_assignment_answer(uuid, uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_assignment_answer(uuid, uuid, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.complete_assignment(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_assignment(uuid, integer) TO authenticated;

-- Explicitly narrow pre-login registration RPCs (anon + authenticated)
REVOKE ALL ON FUNCTION public.validate_teacher_invite_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_teacher_invite_code(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.check_student_id_exists(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_student_id_exists(uuid, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_teacher_code_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_teacher_code_available(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.check_registration_approved(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_registration_approved(text) TO anon, authenticated;
