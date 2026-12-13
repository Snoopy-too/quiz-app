-- Wave 2 Performance Migration: Composite/Partial Indexes, Redundant Index Cleanup,
-- Fast Server-Side Aggregate RPCs, and Hot-Table RLS (select auth.uid()) InitPlan Fixes.
-- 100% backward-compatible with existing frontend; zero RLS recursion cycles.

-- ============================================================================
-- 1. Drop 14 verified redundant / duplicate non-constraint indexes
-- ============================================================================

DROP INDEX IF EXISTS public.idx_assignment_answers_assignment_id;
DROP INDEX IF EXISTS public.idx_questions_quiz_id;
DROP INDEX IF EXISTS public.idx_quiz_answers_session_id;
DROP INDEX IF EXISTS public.idx_quiz_sessions_pin;
DROP INDEX IF EXISTS public.idx_quiz_sessions_status;
DROP INDEX IF EXISTS public.idx_quiz_assignments_status;
DROP INDEX IF EXISTS public.idx_session_participants_session_id;
DROP INDEX IF EXISTS public.idx_session_participants_score;
DROP INDEX IF EXISTS public.idx_team_members_student;
DROP INDEX IF EXISTS public.idx_team_members_team;
DROP INDEX IF EXISTS public.idx_team_members_team_id;
DROP INDEX IF EXISTS public.idx_teams_creator;
DROP INDEX IF EXISTS public.idx_teams_teacher;
DROP INDEX IF EXISTS public.idx_users_teacher_code;

-- ============================================================================
-- 2. Add high-impact composite, partial & missing FK indexes
-- ============================================================================

-- quizzes (previously had ZERO index on created_by or is_public!)
CREATE INDEX IF NOT EXISTS idx_quizzes_created_by_created_at
  ON public.quizzes (created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quizzes_public_created_at
  ON public.quizzes (created_at DESC)
  WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_quizzes_global_created_at
  ON public.quizzes (created_at DESC)
  WHERE is_public = true AND is_global = true;

-- quiz_answers (live question polling & aggregation)
CREATE INDEX IF NOT EXISTS idx_quiz_answers_session_question
  ON public.quiz_answers (session_id, question_id);

-- session_participants (leaderboards & student history)
CREATE INDEX IF NOT EXISTS idx_session_participants_session_score
  ON public.session_participants (session_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_session_participants_user_joined
  ON public.session_participants (user_id, joined_at DESC);

-- quiz_sessions (active teacher live session, 7-day completed accuracy, quiz reports)
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_host_active
  ON public.quiz_sessions (host_id, created_at DESC)
  WHERE status IN ('waiting', 'active', 'question_active', 'showing_results');
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_host_completed_created
  ON public.quiz_sessions (host_id, created_at DESC)
  WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_quiz_completed
  ON public.quiz_sessions (quiz_id)
  WHERE status = 'completed';

-- quiz_assignments (student pending/completed & teacher due-this-week)
CREATE INDEX IF NOT EXISTS idx_quiz_assignments_student_active
  ON public.quiz_assignments (student_id, deadline ASC)
  WHERE status IN ('pending', 'in_progress');
CREATE INDEX IF NOT EXISTS idx_quiz_assignments_student_completed
  ON public.quiz_assignments (student_id, completed_at DESC)
  WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS idx_quiz_assignments_teacher_deadline
  ON public.quiz_assignments (teacher_id, deadline ASC);
CREATE INDEX IF NOT EXISTS idx_quiz_assignments_quiz_completed
  ON public.quiz_assignments (quiz_id)
  WHERE status = 'completed';

-- users (teacher rosters, unlinked school students, superadmin sort)
CREATE INDEX IF NOT EXISTS idx_users_teacher_role
  ON public.users (teacher_id, role);
CREATE INDEX IF NOT EXISTS idx_users_unlinked_school_students
  ON public.users (school_id)
  WHERE teacher_id IS NULL AND role = 'student';
CREATE INDEX IF NOT EXISTS idx_users_created_at_desc
  ON public.users (created_at DESC);

-- vocab_battle reporting & active match lookups
CREATE INDEX IF NOT EXISTS idx_vb_missed_teacher_created
  ON public.vocab_battle_missed_words (teacher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vb_missed_defender_created
  ON public.vocab_battle_missed_words (defender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vb_missed_attacker_created
  ON public.vocab_battle_missed_words (attacker_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vb_matches_host_active
  ON public.vocab_battle_matches (host_id, created_at DESC)
  WHERE status IN ('waiting', 'active');
CREATE INDEX IF NOT EXISTS idx_vb_matches_guest_active
  ON public.vocab_battle_matches (guest_id, created_at DESC)
  WHERE status IN ('waiting', 'active');
CREATE INDEX IF NOT EXISTS idx_vocab_lists_created_updated
  ON public.vocab_lists (created_by, updated_at DESC);

-- Remaining unindexed foreign keys flagged by Supabase Performance Advisor
CREATE INDEX IF NOT EXISTS idx_assignments_quiz_id ON public.assignments (quiz_id);
CREATE INDEX IF NOT EXISTS idx_categories_created_by ON public.categories (created_by);
CREATE INDEX IF NOT EXISTS idx_folders_parent_folder_id ON public.folders (parent_folder_id);
CREATE INDEX IF NOT EXISTS idx_participants_user_id ON public.participants (user_id);
CREATE INDEX IF NOT EXISTS idx_quiz_shares_shared_by ON public.quiz_shares (shared_by);
CREATE INDEX IF NOT EXISTS idx_sessions_teacher_id ON public.sessions (teacher_id);
CREATE INDEX IF NOT EXISTS idx_user_achievements_achievement_id ON public.user_achievements (achievement_id);

-- ============================================================================
-- 3. Server-Side Batch & Aggregate RPCs (Eliminate N+1 & Multi-MB Transfers)
-- ============================================================================

-- 3a. Single-round-trip question reorder (replaces N sequential HTTP UPDATEs)
CREATE OR REPLACE FUNCTION public.reorder_quiz_questions(
  p_quiz_id uuid,
  p_question_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (
    public.is_superadmin()
    OR EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = p_quiz_id AND q.created_by = v_uid
    )
  ) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF p_question_ids IS NULL OR array_length(p_question_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.questions AS q
  SET order_index = (ord.pos - 1)::integer
  FROM unnest(p_question_ids) WITH ORDINALITY AS ord(qid, pos)
  WHERE q.id = ord.qid
    AND q.quiz_id = p_quiz_id;
END;
$$;

-- 3b. Single-round-trip Teacher Dashboard Summary (replaces 5 heavy queries)
CREATE OR REPLACE FUNCTION public.get_teacher_dashboard_summary(p_teacher_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_total_students integer := 0;
  v_approved_students integer := 0;
  v_pending_approvals integer := 0;
  v_avg_accuracy_7d integer := NULL;
  v_live_session jsonb := NULL;
  v_all_quizzes jsonb := '[]'::jsonb;
  v_recent_quizzes jsonb := '[]'::jsonb;
  v_due_assignments jsonb := '[]'::jsonb;
  v_total_quizzes integer := 0;
BEGIN
  IF v_uid IS NULL OR (p_teacher_id IS DISTINCT FROM v_uid AND NOT public.is_superadmin()) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  -- Student counts
  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE COALESCE(approved, false) = true)::integer,
    COUNT(*) FILTER (WHERE COALESCE(approved, false) = false)::integer
  INTO v_total_students, v_approved_students, v_pending_approvals
  FROM public.users
  WHERE teacher_id = p_teacher_id
    AND role = 'student';

  -- All quizzes + question counts + latest session timestamp
  WITH quiz_stats AS (
    SELECT
      q.id,
      COALESCE(q.title, 'Untitled Quiz') AS title,
      q.created_at,
      COALESCE(qc.cnt, 0)::integer AS question_count,
      qs.last_played_at
    FROM public.quizzes q
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::integer AS cnt
      FROM public.questions qu
      WHERE qu.quiz_id = q.id
    ) qc ON true
    LEFT JOIN LATERAL (
      SELECT MAX(s.created_at) AS last_played_at
      FROM public.quiz_sessions s
      WHERE s.quiz_id = q.id
    ) qs ON true
    WHERE q.created_by = p_teacher_id
    ORDER BY q.created_at DESC
  )
  SELECT
    COUNT(*)::integer,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', id,
          'title', title,
          'questionCount', question_count,
          'lastPlayedAt', last_played_at,
          'createdAt', created_at
        )
        ORDER BY created_at DESC
      ),
      '[]'::jsonb
    )
  INTO v_total_quizzes, v_all_quizzes
  FROM quiz_stats;

  SELECT COALESCE(
    jsonb_agg(item),
    '[]'::jsonb
  )
  INTO v_recent_quizzes
  FROM (
    SELECT elem AS item
    FROM jsonb_array_elements(v_all_quizzes) AS elem
    WHERE elem->>'lastPlayedAt' IS NULL
    LIMIT 5
  ) sub;

  -- Active live session (most recent)
  SELECT jsonb_build_object(
    'id', qs.id,
    'pin', qs.pin,
    'status', qs.status,
    'quizTitle', COALESCE(q.title, 'Live Quiz'),
    'playerCount', COALESCE((
      SELECT COUNT(*)::integer FROM public.session_participants sp WHERE sp.session_id = qs.id
    ), 0)
  )
  INTO v_live_session
  FROM public.quiz_sessions qs
  LEFT JOIN public.quizzes q ON q.id = qs.quiz_id
  WHERE qs.host_id = p_teacher_id
    AND qs.status IN ('waiting', 'active', 'question_active', 'showing_results')
  ORDER BY qs.created_at DESC
  LIMIT 1;

  -- Assignments due within next 7 days grouped by quiz_id + deadline
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'quizId', grp.quiz_id,
        'quizTitle', grp.quiz_title,
        'deadline', grp.deadline,
        'totalCount', grp.total_count,
        'completedCount', grp.completed_count
      )
      ORDER BY grp.deadline ASC
    ),
    '[]'::jsonb
  )
  INTO v_due_assignments
  FROM (
    SELECT
      qa.quiz_id,
      COALESCE(MAX(q.title), 'Assigned Quiz') AS quiz_title,
      qa.deadline,
      COUNT(*)::integer AS total_count,
      COUNT(*) FILTER (WHERE qa.status = 'completed')::integer AS completed_count
    FROM public.quiz_assignments qa
    LEFT JOIN public.quizzes q ON q.id = qa.quiz_id
    WHERE qa.teacher_id = p_teacher_id
      AND qa.deadline >= NOW()
      AND qa.deadline <= NOW() + interval '7 days'
    GROUP BY qa.quiz_id, qa.deadline
    ORDER BY qa.deadline ASC
    LIMIT 4
  ) grp;

  -- 7-day non-survey answer accuracy computed entirely in SQL
  SELECT
    CASE
      WHEN COUNT(ans.id) > 0 THEN ROUND((COUNT(*) FILTER (WHERE ans.is_correct = true)::numeric / COUNT(ans.id)::numeric) * 100)::integer
      ELSE NULL
    END
  INTO v_avg_accuracy_7d
  FROM public.quiz_sessions qs
  JOIN public.quizzes q ON q.id = qs.quiz_id AND COALESCE(q.is_survey, false) = false
  JOIN public.quiz_answers ans ON ans.session_id = qs.id
  WHERE qs.host_id = p_teacher_id
    AND qs.status = 'completed'
    AND qs.created_at >= NOW() - interval '7 days';

  RETURN jsonb_build_object(
    'totalQuizzes', v_total_quizzes,
    'totalStudents', v_total_students,
    'approvedStudents', v_approved_students,
    'pendingApprovals', v_pending_approvals,
    'avgAccuracy7d', v_avg_accuracy_7d,
    'liveSession', v_live_session,
    'recentQuizzes', v_recent_quizzes,
    'allQuizzes', v_all_quizzes,
    'dueAssignments', v_due_assignments
  );
END;
$$;

-- 3c. Single-round-trip Teacher Student Performance Report (replaces multi-MB JS aggregation)
CREATE OR REPLACE FUNCTION public.get_teacher_student_performance(p_teacher_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR (p_teacher_id IS DISTINCT FROM v_uid AND NOT public.is_superadmin()) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  WITH teacher_students AS (
    SELECT u.id, u.name, u.student_id
    FROM public.users u
    WHERE u.teacher_id = p_teacher_id
      AND u.role = 'student'
  ),
  relevant_quizzes AS (
    SELECT DISTINCT qs.quiz_id
    FROM teacher_students ts
    JOIN public.session_participants sp ON sp.user_id = ts.id
    JOIN public.quiz_sessions qs ON qs.id = sp.session_id AND qs.status = 'completed'
    UNION
    SELECT DISTINCT asgn.quiz_id
    FROM teacher_students ts
    JOIN public.quiz_assignments asgn ON asgn.student_id = ts.id AND asgn.status = 'completed'
  ),
  quiz_q_counts AS (
    SELECT q.id AS quiz_id,
           COALESCE(q.is_course_material, true) AS is_course_material,
           COALESCE(q.is_survey, false) AS is_survey,
           COUNT(qu.id)::integer AS q_count
    FROM relevant_quizzes rq
    JOIN public.quizzes q ON q.id = rq.quiz_id
    LEFT JOIN public.questions qu ON qu.quiz_id = q.id
    GROUP BY q.id, q.is_course_material, q.is_survey
  ),
  session_agg AS (
    SELECT
      sp.user_id,
      sp.session_id,
      qqc.is_course_material,
      COUNT(qa.id) FILTER (WHERE qa.is_correct = true)::integer AS correct_cnt,
      COALESCE(NULLIF(qqc.q_count, 0), COUNT(qa.id)::integer) AS total_cnt
    FROM teacher_students ts
    JOIN public.session_participants sp ON sp.user_id = ts.id
    JOIN public.quiz_sessions qs ON qs.id = sp.session_id AND qs.status = 'completed'
    JOIN quiz_q_counts qqc ON qqc.quiz_id = qs.quiz_id AND qqc.is_survey = false
    LEFT JOIN public.quiz_answers qa ON qa.participant_id = sp.id
    GROUP BY sp.user_id, sp.session_id, sp.id, qqc.is_course_material, qqc.q_count
  ),
  assignment_agg AS (
    SELECT
      asgn.student_id AS user_id,
      asgn.id AS assignment_id,
      qqc.is_course_material,
      COUNT(aa.id) FILTER (WHERE aa.is_correct = true)::integer AS correct_cnt,
      COALESCE(NULLIF(asgn.total_questions, 0), NULLIF(qqc.q_count, 0), COUNT(aa.id)::integer) AS total_cnt
    FROM teacher_students ts
    JOIN public.quiz_assignments asgn ON asgn.student_id = ts.id AND asgn.status = 'completed'
    JOIN quiz_q_counts qqc ON qqc.quiz_id = asgn.quiz_id AND qqc.is_survey = false
    LEFT JOIN public.assignment_answers aa ON aa.assignment_id = asgn.id
    GROUP BY asgn.student_id, asgn.id, asgn.total_questions, qqc.is_course_material, qqc.q_count
  ),
  combined AS (
    SELECT user_id, is_course_material, correct_cnt, total_cnt, session_id AS attempt_key, 's' AS kind FROM session_agg
    UNION ALL
    SELECT user_id, is_course_material, correct_cnt, total_cnt, assignment_id AS attempt_key, 'a' AS kind FROM assignment_agg
  ),
  per_student AS (
    SELECT
      ts.id AS student_id,
      ts.name,
      ts.student_id AS student_id_no,
      (COUNT(DISTINCT c.attempt_key) FILTER (WHERE c.kind = 's') + COUNT(*) FILTER (WHERE c.kind = 'a'))::integer AS quizzes_participated,
      COALESCE(SUM(c.correct_cnt), 0)::numeric AS total_correct,
      COALESCE(SUM(c.total_cnt), 0)::numeric AS total_answered,
      COALESCE(SUM(c.correct_cnt) FILTER (WHERE c.is_course_material = true), 0)::numeric AS course_correct,
      COALESCE(SUM(c.total_cnt) FILTER (WHERE c.is_course_material = true), 0)::numeric AS course_answered,
      COALESCE(SUM(c.correct_cnt) FILTER (WHERE c.is_course_material = false), 0)::numeric AS non_course_correct,
      COALESCE(SUM(c.total_cnt) FILTER (WHERE c.is_course_material = false), 0)::numeric AS non_course_answered
    FROM teacher_students ts
    LEFT JOIN combined c ON c.user_id = ts.id
    GROUP BY ts.id, ts.name, ts.student_id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'student_id', ps.student_id,
        'name', ps.name,
        'studentIdNo', ps.student_id_no,
        'quizzesParticipated', ps.quizzes_participated,
        'averageAccuracy', to_char(
          CASE WHEN ps.total_answered > 0 THEN ROUND((ps.total_correct / ps.total_answered) * 100, 1) ELSE 0 END,
          'FM999990.0'
        ),
        'courseAccuracy', to_char(
          CASE WHEN ps.course_answered > 0 THEN ROUND((ps.course_correct / ps.course_answered) * 100, 1) ELSE 0 END,
          'FM999990.0'
        ),
        'nonCourseAccuracy', to_char(
          CASE WHEN ps.non_course_answered > 0 THEN ROUND((ps.non_course_correct / ps.non_course_answered) * 100, 1) ELSE 0 END,
          'FM999990.0'
        )
      )
      ORDER BY ps.name ASC NULLS LAST
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM per_student ps;

  RETURN v_result;
END;
$$;

-- Restrict grants on new Wave 2 RPCs to authenticated only
REVOKE ALL ON FUNCTION public.reorder_quiz_questions(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_quiz_questions(uuid, uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION public.get_teacher_dashboard_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_teacher_dashboard_summary(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_teacher_student_performance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_teacher_student_performance(uuid) TO authenticated;

-- ============================================================================
-- 4. Optimize Hot-Table RLS Policies with (select auth.uid()) InitPlan
--    (Strictly cycle-free via SECURITY DEFINER helpers)
-- ============================================================================

-- quiz_answers
DROP POLICY IF EXISTS "Hosts can delete answers in their sessions" ON public.quiz_answers;
CREATE POLICY "Hosts can delete answers in their sessions"
  ON public.quiz_answers FOR DELETE TO authenticated
  USING (public.is_session_host(session_id));

DROP POLICY IF EXISTS "Students can submit answers" ON public.quiz_answers;
CREATE POLICY "Students can submit answers"
  ON public.quiz_answers FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.session_participants sp
      WHERE sp.id = public.quiz_answers.participant_id
        AND sp.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can view answers in their sessions" ON public.quiz_answers;
CREATE POLICY "Users can view answers in their sessions"
  ON public.quiz_answers FOR SELECT TO authenticated
  USING (
    public.is_session_host(session_id)
    OR (select public.is_superadmin())
    OR EXISTS (
      SELECT 1 FROM public.session_participants sp
      WHERE sp.id = public.quiz_answers.participant_id
        AND sp.user_id = (select auth.uid())
    )
  );

-- session_participants
DROP POLICY IF EXISTS "Users can view participants in their sessions" ON public.session_participants;
CREATE POLICY "Users can view participants in their sessions"
  ON public.session_participants FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR public.is_session_host(session_id)
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "Hosts can delete participants in their sessions" ON public.session_participants;
CREATE POLICY "Hosts can delete participants in their sessions"
  ON public.session_participants FOR DELETE TO authenticated
  USING (public.is_session_host(session_id));

DROP POLICY IF EXISTS "Participants can update their own data" ON public.session_participants;
CREATE POLICY "Participants can update their own data"
  ON public.session_participants FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "Students can join sessions" ON public.session_participants;
CREATE POLICY "Students can join sessions"
  ON public.session_participants FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())
    AND (select public.get_my_role()) = 'student'
  );

-- quiz_sessions
DROP POLICY IF EXISTS "Teachers can update their own sessions" ON public.quiz_sessions;
CREATE POLICY "Teachers can update their own sessions"
  ON public.quiz_sessions FOR UPDATE TO authenticated
  USING (host_id = (select auth.uid()))
  WITH CHECK (host_id = (select auth.uid()));

DROP POLICY IF EXISTS "Teachers can delete their own sessions" ON public.quiz_sessions;
CREATE POLICY "Teachers can delete their own sessions"
  ON public.quiz_sessions FOR DELETE TO authenticated
  USING (host_id = (select auth.uid()));

-- quiz_assignments
DROP POLICY IF EXISTS "users_view_assignments" ON public.quiz_assignments;
CREATE POLICY "users_view_assignments"
  ON public.quiz_assignments FOR SELECT TO authenticated
  USING (
    teacher_id = (select auth.uid())
    OR student_id = (select auth.uid())
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "teachers_update_assignments" ON public.quiz_assignments;
CREATE POLICY "teachers_update_assignments"
  ON public.quiz_assignments FOR UPDATE TO authenticated
  USING (teacher_id = (select auth.uid()))
  WITH CHECK (teacher_id = (select auth.uid()));

DROP POLICY IF EXISTS "teachers_delete_assignments" ON public.quiz_assignments;
CREATE POLICY "teachers_delete_assignments"
  ON public.quiz_assignments FOR DELETE TO authenticated
  USING (teacher_id = (select auth.uid()));

DROP POLICY IF EXISTS "students_update_own_assignments" ON public.quiz_assignments;
CREATE POLICY "students_update_own_assignments"
  ON public.quiz_assignments FOR UPDATE TO authenticated
  USING (student_id = (select auth.uid()))
  WITH CHECK (student_id = (select auth.uid()));

DROP POLICY IF EXISTS "teachers_create_assignments" ON public.quiz_assignments;
CREATE POLICY "teachers_create_assignments"
  ON public.quiz_assignments FOR INSERT TO authenticated
  WITH CHECK (
    teacher_id = (select auth.uid())
    AND ((select public.is_approved_teacher()) OR (select public.is_superadmin()))
  );

-- assignment_answers
DROP POLICY IF EXISTS "users_view_answers" ON public.assignment_answers;
CREATE POLICY "users_view_answers"
  ON public.assignment_answers FOR SELECT TO authenticated
  USING (
    (select public.is_superadmin())
    OR EXISTS (
      SELECT 1 FROM public.quiz_assignments qa
      WHERE qa.id = public.assignment_answers.assignment_id
        AND (qa.student_id = (select auth.uid()) OR qa.teacher_id = (select auth.uid()))
    )
  );

DROP POLICY IF EXISTS "students_insert_answers" ON public.assignment_answers;
CREATE POLICY "students_insert_answers"
  ON public.assignment_answers FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.quiz_assignments qa
      WHERE qa.id = public.assignment_answers.assignment_id
        AND qa.student_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "students_update_answers" ON public.assignment_answers;
CREATE POLICY "students_update_answers"
  ON public.assignment_answers FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quiz_assignments qa
      WHERE qa.id = public.assignment_answers.assignment_id
        AND qa.student_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.quiz_assignments qa
      WHERE qa.id = public.assignment_answers.assignment_id
        AND qa.student_id = (select auth.uid())
    )
  );

-- quiz_folders
DROP POLICY IF EXISTS "Teachers can view their own folders" ON public.quiz_folders;
CREATE POLICY "Teachers can view their own folders"
  ON public.quiz_folders FOR SELECT TO authenticated
  USING (created_by = (select auth.uid()));

DROP POLICY IF EXISTS "Teachers can create folders" ON public.quiz_folders;
CREATE POLICY "Teachers can create folders"
  ON public.quiz_folders FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (select auth.uid())
    AND ((select public.is_approved_teacher()) OR (select public.is_superadmin()))
  );

DROP POLICY IF EXISTS "Teachers can update their own folders" ON public.quiz_folders;
CREATE POLICY "Teachers can update their own folders"
  ON public.quiz_folders FOR UPDATE TO authenticated
  USING (created_by = (select auth.uid()))
  WITH CHECK (created_by = (select auth.uid()));

DROP POLICY IF EXISTS "Teachers can delete their own folders" ON public.quiz_folders;
CREATE POLICY "Teachers can delete their own folders"
  ON public.quiz_folders FOR DELETE TO authenticated
  USING (created_by = (select auth.uid()));

-- Refresh planner statistics after index changes
ANALYZE public.quizzes;
ANALYZE public.questions;
ANALYZE public.quiz_sessions;
ANALYZE public.session_participants;
ANALYZE public.quiz_answers;
ANALYZE public.quiz_assignments;
ANALYZE public.assignment_answers;
ANALYZE public.users;
ANALYZE public.vocab_battle_matches;
ANALYZE public.vocab_battle_missed_words;
