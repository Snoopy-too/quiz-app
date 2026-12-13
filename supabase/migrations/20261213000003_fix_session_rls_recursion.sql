-- Fix mutual RLS recursion between quiz_sessions and session_participants (42P17 -> HTTP 500)
-- Both policies now call SECURITY DEFINER helpers that break the RLS cycle cleanly.

CREATE OR REPLACE FUNCTION public.is_session_participant(p_session_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.session_participants sp
    WHERE sp.session_id = p_session_id
      AND sp.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_session_host(p_session_id uuid)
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
      AND qs.host_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_session_participant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_session_participant(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_session_host(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_session_host(uuid) TO authenticated;

DROP POLICY IF EXISTS "participants_and_hosts_view_quiz_sessions" ON public.quiz_sessions;
CREATE POLICY "participants_and_hosts_view_quiz_sessions"
  ON public.quiz_sessions
  FOR SELECT
  TO authenticated
  USING (
    host_id = (select auth.uid())
    OR (select public.is_superadmin())
    OR public.is_session_participant(id)
  );

DROP POLICY IF EXISTS "Users can view participants in their sessions" ON public.session_participants;
CREATE POLICY "Users can view participants in their sessions"
  ON public.session_participants
  FOR SELECT
  TO authenticated
  USING (
    user_id = (select auth.uid())
    OR public.is_session_host(session_id)
  );
