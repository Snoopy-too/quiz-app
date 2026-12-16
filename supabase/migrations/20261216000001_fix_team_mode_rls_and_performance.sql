-- Fix Team Mode RLS performance (eliminating nested RLS expansion causing statement timeouts)
-- and restore scoped student join/leave permissions for teams & waiting sessions.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

-- 1. Tightly-scoped SECURITY DEFINER helpers in non-exposed `private` schema.
--    Each binds auth.uid() explicitly and avoids nested cross-table RLS expansion.

CREATE OR REPLACE FUNCTION private.is_team_in_my_hosted_session(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.session_participants sp
    JOIN public.quiz_sessions qs ON qs.id = sp.session_id
    WHERE sp.team_id = p_team_id
      AND qs.host_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION private.can_view_team(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teams t
    WHERE t.id = p_team_id
      AND (
        t.creator_id = auth.uid()
        OR t.teacher_id = auth.uid()
        OR (
          t.teacher_id IS NOT NULL
          AND t.teacher_id = (SELECT u.teacher_id FROM public.users u WHERE u.id = auth.uid())
        )
        OR EXISTS (
          SELECT 1
          FROM public.users u
          WHERE u.id = auth.uid()
            AND u.role = 'superadmin'
        )
        OR EXISTS (
          SELECT 1
          FROM public.session_participants sp
          JOIN public.quiz_sessions qs ON qs.id = sp.session_id
          WHERE sp.team_id = t.id
            AND qs.host_id = auth.uid()
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.is_team_creator(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teams t
    WHERE t.id = p_team_id
      AND t.creator_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION private.can_student_join_team(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teams t
    JOIN public.users u ON u.id = auth.uid()
    WHERE t.id = p_team_id
      AND u.role = 'student'
      AND COALESCE(u.approved, false) = true
      AND COALESCE(t.is_shared_device, false) = false
      AND t.teacher_id IS NOT NULL
      AND t.teacher_id = u.teacher_id
  );
$$;

CREATE OR REPLACE FUNCTION private.is_session_waiting(p_session_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.quiz_sessions qs
    WHERE qs.id = p_session_id
      AND qs.status = 'waiting'
  );
$$;

REVOKE ALL ON FUNCTION private.is_team_in_my_hosted_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_team_in_my_hosted_session(uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.can_view_team(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_view_team(uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.is_team_creator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_team_creator(uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.can_student_join_team(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_student_join_team(uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.is_session_waiting(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_session_waiting(uuid) TO authenticated;

-- 2. Consolidate public.teams SELECT policies (4 overlapping -> 1 fast scoped policy)
--    and optimize INSERT policy to avoid nested public.users RLS expansion.

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hosts_can_view_teams_in_their_sessions" ON public.teams;
DROP POLICY IF EXISTS "students_can_view_teacher_teams" ON public.teams;
DROP POLICY IF EXISTS "teachers_can_view_their_teams" ON public.teams;
DROP POLICY IF EXISTS "users_can_view_their_teams" ON public.teams;
DROP POLICY IF EXISTS "teams_select_scoped" ON public.teams;

CREATE POLICY "teams_select_scoped"
  ON public.teams
  FOR SELECT
  TO authenticated
  USING (
    creator_id = (SELECT auth.uid())
    OR teacher_id = (SELECT auth.uid())
    OR (teacher_id IS NOT NULL AND teacher_id = (SELECT public.get_my_teacher_id()))
    OR (SELECT public.is_superadmin())
    OR (
      session_id IS NOT NULL
      AND (public.is_session_host(session_id) OR public.is_session_participant(session_id))
    )
    OR private.is_team_in_my_hosted_session(id)
  );

DROP POLICY IF EXISTS "students_can_create_teams" ON public.teams;
CREATE POLICY "students_can_create_teams"
  ON public.teams
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.get_my_role()) = 'student'
    AND (creator_id IS NULL OR creator_id = (SELECT auth.uid()))
  );

-- 3. Consolidate public.team_members SELECT policies (3 overlapping -> 1 fast scoped policy),
--    simplify creator INSERT/DELETE, and allow students to join/leave their own team memberships.

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hosts_can_view_team_members_in_their_sessions" ON public.team_members;
DROP POLICY IF EXISTS "students_can_view_team_members" ON public.team_members;
DROP POLICY IF EXISTS "teachers_can_view_team_members" ON public.team_members;
DROP POLICY IF EXISTS "team_members_select_scoped" ON public.team_members;

CREATE POLICY "team_members_select_scoped"
  ON public.team_members
  FOR SELECT
  TO authenticated
  USING (
    student_id = (SELECT auth.uid())
    OR private.can_view_team(team_id)
  );

DROP POLICY IF EXISTS "creators_can_add_team_members" ON public.team_members;
CREATE POLICY "creators_can_add_team_members"
  ON public.team_members
  FOR INSERT
  TO authenticated
  WITH CHECK (private.is_team_creator(team_id));

DROP POLICY IF EXISTS "students_can_join_team_members" ON public.team_members;
CREATE POLICY "students_can_join_team_members"
  ON public.team_members
  FOR INSERT
  TO authenticated
  WITH CHECK (
    student_id = (SELECT auth.uid())
    AND private.can_student_join_team(team_id)
  );

DROP POLICY IF EXISTS "creators_can_remove_team_members" ON public.team_members;
CREATE POLICY "creators_can_remove_team_members"
  ON public.team_members
  FOR DELETE
  TO authenticated
  USING (private.is_team_creator(team_id));

DROP POLICY IF EXISTS "students_can_leave_team_members" ON public.team_members;
CREATE POLICY "students_can_leave_team_members"
  ON public.team_members
  FOR DELETE
  TO authenticated
  USING (student_id = (SELECT auth.uid()));

-- 4. Allow students to leave/switch teams by deleting their own session_participants row
--    ONLY while the session is still in 'waiting' status.

ALTER TABLE public.session_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can leave waiting sessions" ON public.session_participants;
CREATE POLICY "Participants can leave waiting sessions"
  ON public.session_participants
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND private.is_session_waiting(session_id)
  );
