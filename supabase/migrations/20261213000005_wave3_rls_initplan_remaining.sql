-- Wave 3 Performance Migration: Wrap remaining 55 cold/secondary table RLS policies
-- with (SELECT auth.<fn>()) InitPlan so Postgres evaluates auth context once per query
-- instead of once per scanned row. Exact semantic preservation of every live policy.

-- assignment_submissions :: students_create_submissions (INSERT)
DROP POLICY IF EXISTS "students_create_submissions" ON public.assignment_submissions;
CREATE POLICY "students_create_submissions"
  ON public.assignment_submissions
  FOR INSERT
  TO authenticated
  WITH CHECK ((student_id = (SELECT auth.uid())))
;

-- assignment_submissions :: students_update_own_submissions (UPDATE)
DROP POLICY IF EXISTS "students_update_own_submissions" ON public.assignment_submissions;
CREATE POLICY "students_update_own_submissions"
  ON public.assignment_submissions
  FOR UPDATE
  TO authenticated
  USING ((student_id = (SELECT auth.uid())))
;

-- assignment_submissions :: students_view_own_submissions (SELECT)
DROP POLICY IF EXISTS "students_view_own_submissions" ON public.assignment_submissions;
CREATE POLICY "students_view_own_submissions"
  ON public.assignment_submissions
  FOR SELECT
  TO authenticated
  USING ((student_id = (SELECT auth.uid())))
;

-- assignment_submissions :: teachers_view_submissions (SELECT)
DROP POLICY IF EXISTS "teachers_view_submissions" ON public.assignment_submissions;
CREATE POLICY "teachers_view_submissions"
  ON public.assignment_submissions
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM assignments a
  WHERE ((a.id = assignment_submissions.assignment_id) AND (a.teacher_id = (SELECT auth.uid()))))))
;

-- assignments :: Teachers can manage their assignments (ALL)
DROP POLICY IF EXISTS "Teachers can manage their assignments" ON public.assignments;
CREATE POLICY "Teachers can manage their assignments"
  ON public.assignments
  FOR ALL
  TO authenticated
  USING ((teacher_id = (SELECT auth.uid())))
  WITH CHECK ((teacher_id = (SELECT auth.uid())))
;

-- categories :: Superadmin manages categories (ALL)
DROP POLICY IF EXISTS "Superadmin manages categories" ON public.categories;
CREATE POLICY "Superadmin manages categories"
  ON public.categories
  FOR ALL
  TO public
  USING ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (SELECT auth.uid())) AND (u.role = 'superadmin'::text)))))
;

-- categories :: Teacher manages categories (ALL)
DROP POLICY IF EXISTS "Teacher manages categories" ON public.categories;
CREATE POLICY "Teacher manages categories"
  ON public.categories
  FOR ALL
  TO public
  USING ((created_by = (SELECT auth.uid())))
;

-- folder_items :: teachers_delete_folder_items (DELETE)
DROP POLICY IF EXISTS "teachers_delete_folder_items" ON public.folder_items;
CREATE POLICY "teachers_delete_folder_items"
  ON public.folder_items
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM folders f
  WHERE ((f.id = folder_items.folder_id) AND (f.teacher_id = (SELECT auth.uid()))))))
;

-- folder_items :: teachers_insert_folder_items (INSERT)
DROP POLICY IF EXISTS "teachers_insert_folder_items" ON public.folder_items;
CREATE POLICY "teachers_insert_folder_items"
  ON public.folder_items
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM folders f
  WHERE ((f.id = folder_items.folder_id) AND (f.teacher_id = (SELECT auth.uid()))))))
;

-- folder_items :: teachers_view_folder_items (SELECT)
DROP POLICY IF EXISTS "teachers_view_folder_items" ON public.folder_items;
CREATE POLICY "teachers_view_folder_items"
  ON public.folder_items
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM folders f
  WHERE ((f.id = folder_items.folder_id) AND (f.teacher_id = (SELECT auth.uid()))))))
;

-- folders :: Teachers can manage their folders (ALL)
DROP POLICY IF EXISTS "Teachers can manage their folders" ON public.folders;
CREATE POLICY "Teachers can manage their folders"
  ON public.folders
  FOR ALL
  TO authenticated
  USING ((teacher_id = (SELECT auth.uid())))
  WITH CHECK ((teacher_id = (SELECT auth.uid())))
;

-- participants :: teachers_view_session_participants (SELECT)
DROP POLICY IF EXISTS "teachers_view_session_participants" ON public.participants;
CREATE POLICY "teachers_view_session_participants"
  ON public.participants
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM sessions s
  WHERE ((s.id = participants.session_id) AND (s.teacher_id = (SELECT auth.uid()))))))
;

-- participants :: users_join_as_participant (INSERT)
DROP POLICY IF EXISTS "users_join_as_participant" ON public.participants;
CREATE POLICY "users_join_as_participant"
  ON public.participants
  FOR INSERT
  TO authenticated
  WITH CHECK ((user_id = (SELECT auth.uid())))
;

-- participants :: users_update_own_participation (UPDATE)
DROP POLICY IF EXISTS "users_update_own_participation" ON public.participants;
CREATE POLICY "users_update_own_participation"
  ON public.participants
  FOR UPDATE
  TO authenticated
  USING ((user_id = (SELECT auth.uid())))
;

-- participants :: users_view_own_participation (SELECT)
DROP POLICY IF EXISTS "users_view_own_participation" ON public.participants;
CREATE POLICY "users_view_own_participation"
  ON public.participants
  FOR SELECT
  TO authenticated
  USING ((user_id = (SELECT auth.uid())))
;

-- questions :: Teachers can create questions for their quizzes (INSERT)
DROP POLICY IF EXISTS "Teachers can create questions for their quizzes" ON public.questions;
CREATE POLICY "Teachers can create questions for their quizzes"
  ON public.questions
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = questions.quiz_id) AND (quizzes.created_by = (SELECT auth.uid()))))))
;

-- questions :: Teachers can delete questions for their quizzes (DELETE)
DROP POLICY IF EXISTS "Teachers can delete questions for their quizzes" ON public.questions;
CREATE POLICY "Teachers can delete questions for their quizzes"
  ON public.questions
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = questions.quiz_id) AND (quizzes.created_by = (SELECT auth.uid()))))))
;

-- questions :: Teachers can update questions for their quizzes (UPDATE)
DROP POLICY IF EXISTS "Teachers can update questions for their quizzes" ON public.questions;
CREATE POLICY "Teachers can update questions for their quizzes"
  ON public.questions
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = questions.quiz_id) AND (quizzes.created_by = (SELECT auth.uid()))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = questions.quiz_id) AND (quizzes.created_by = (SELECT auth.uid()))))))
;

-- questions :: Teachers can view questions for their quizzes (SELECT)
DROP POLICY IF EXISTS "Teachers can view questions for their quizzes" ON public.questions;
CREATE POLICY "Teachers can view questions for their quizzes"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = questions.quiz_id) AND (quizzes.created_by = (SELECT auth.uid()))))))
;

-- questions :: teachers_can_manage_questions (ALL)
DROP POLICY IF EXISTS "teachers_can_manage_questions" ON public.questions;
CREATE POLICY "teachers_can_manage_questions"
  ON public.questions
  FOR ALL
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = questions.quiz_id) AND (quizzes.created_by = (SELECT auth.uid()))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = questions.quiz_id) AND (quizzes.created_by = (SELECT auth.uid()))))))
;

-- questions :: teachers_can_view_public_quiz_questions (SELECT)
DROP POLICY IF EXISTS "teachers_can_view_public_quiz_questions" ON public.questions;
CREATE POLICY "teachers_can_view_public_quiz_questions"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = questions.quiz_id) AND (quizzes.is_public = true)))) AND (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.role = ANY (ARRAY['teacher'::text, 'superadmin'::text])))))))
;

-- quiz_results :: Students view own results (SELECT)
DROP POLICY IF EXISTS "Students view own results" ON public.quiz_results;
CREATE POLICY "Students view own results"
  ON public.quiz_results
  FOR SELECT
  TO public
  USING ((user_id = (SELECT auth.uid())))
;

-- quiz_results :: Superadmin views all results (SELECT)
DROP POLICY IF EXISTS "Superadmin views all results" ON public.quiz_results;
CREATE POLICY "Superadmin views all results"
  ON public.quiz_results
  FOR SELECT
  TO public
  USING ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (SELECT auth.uid())) AND (u.role = 'superadmin'::text)))))
;

-- quiz_results :: Teacher views results of their quizzes (SELECT)
DROP POLICY IF EXISTS "Teacher views results of their quizzes" ON public.quiz_results;
CREATE POLICY "Teacher views results of their quizzes"
  ON public.quiz_results
  FOR SELECT
  TO public
  USING ((quiz_id IN ( SELECT q.id
   FROM quizzes q
  WHERE (q.created_by = (SELECT auth.uid())))))
;

-- quiz_shares :: Teachers can share their quizzes (INSERT)
DROP POLICY IF EXISTS "Teachers can share their quizzes" ON public.quiz_shares;
CREATE POLICY "Teachers can share their quizzes"
  ON public.quiz_shares
  FOR INSERT
  TO authenticated
  WITH CHECK (((shared_by = (SELECT auth.uid())) AND (EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.id = quiz_shares.quiz_id) AND (quizzes.created_by = (SELECT auth.uid())))))))
;

-- quiz_shares :: Teachers can view quizzes shared with them (SELECT)
DROP POLICY IF EXISTS "Teachers can view quizzes shared with them" ON public.quiz_shares;
CREATE POLICY "Teachers can view quizzes shared with them"
  ON public.quiz_shares
  FOR SELECT
  TO authenticated
  USING (((shared_with = (SELECT auth.uid())) OR (shared_by = (SELECT auth.uid()))))
;

-- quizzes :: Superadmin manages all quizzes (ALL)
DROP POLICY IF EXISTS "Superadmin manages all quizzes" ON public.quizzes;
CREATE POLICY "Superadmin manages all quizzes"
  ON public.quizzes
  FOR ALL
  TO public
  USING ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (SELECT auth.uid())) AND (u.role = 'superadmin'::text)))))
;

-- quizzes :: Teacher owns quizzes (ALL)
DROP POLICY IF EXISTS "Teacher owns quizzes" ON public.quizzes;
CREATE POLICY "Teacher owns quizzes"
  ON public.quizzes
  FOR ALL
  TO public
  USING ((created_by = (SELECT auth.uid())))
;

-- quizzes :: students_can_view_active_quizzes (SELECT)
DROP POLICY IF EXISTS "students_can_view_active_quizzes" ON public.quizzes;
CREATE POLICY "students_can_view_active_quizzes"
  ON public.quizzes
  FOR SELECT
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.role = 'student'::text)))) AND (EXISTS ( SELECT 1
   FROM (quiz_sessions
     JOIN session_participants ON ((session_participants.session_id = quiz_sessions.id)))
  WHERE ((quiz_sessions.quiz_id = quizzes.id) AND (session_participants.user_id = (SELECT auth.uid())))))))
;

-- quizzes :: students_can_view_assigned_quizzes (SELECT)
DROP POLICY IF EXISTS "students_can_view_assigned_quizzes" ON public.quizzes;
CREATE POLICY "students_can_view_assigned_quizzes"
  ON public.quizzes
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM quiz_assignments
  WHERE ((quiz_assignments.quiz_id = quizzes.id) AND (quiz_assignments.student_id = (SELECT auth.uid()))))))
;

-- quizzes :: teachers_can_delete_their_quizzes (DELETE)
DROP POLICY IF EXISTS "teachers_can_delete_their_quizzes" ON public.quizzes;
CREATE POLICY "teachers_can_delete_their_quizzes"
  ON public.quizzes
  FOR DELETE
  TO authenticated
  USING ((created_by = (SELECT auth.uid())))
;

-- quizzes :: teachers_can_update_their_quizzes (UPDATE)
DROP POLICY IF EXISTS "teachers_can_update_their_quizzes" ON public.quizzes;
CREATE POLICY "teachers_can_update_their_quizzes"
  ON public.quizzes
  FOR UPDATE
  TO authenticated
  USING ((created_by = (SELECT auth.uid())))
  WITH CHECK ((created_by = (SELECT auth.uid())))
;

-- schools :: Superadmins can delete schools (DELETE)
DROP POLICY IF EXISTS "Superadmins can delete schools" ON public.schools;
CREATE POLICY "Superadmins can delete schools"
  ON public.schools
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.role = 'superadmin'::text)))))
;

-- schools :: Superadmins can insert schools (INSERT)
DROP POLICY IF EXISTS "Superadmins can insert schools" ON public.schools;
CREATE POLICY "Superadmins can insert schools"
  ON public.schools
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.role = 'superadmin'::text)))))
;

-- schools :: Superadmins can update schools (UPDATE)
DROP POLICY IF EXISTS "Superadmins can update schools" ON public.schools;
CREATE POLICY "Superadmins can update schools"
  ON public.schools
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.role = 'superadmin'::text)))))
;

-- sessions :: participants_view_sessions (SELECT)
DROP POLICY IF EXISTS "participants_view_sessions" ON public.sessions;
CREATE POLICY "participants_view_sessions"
  ON public.sessions
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM participants p
  WHERE ((p.session_id = sessions.id) AND (p.user_id = (SELECT auth.uid()))))))
;

-- sessions :: teachers_manage_sessions (ALL)
DROP POLICY IF EXISTS "teachers_manage_sessions" ON public.sessions;
CREATE POLICY "teachers_manage_sessions"
  ON public.sessions
  FOR ALL
  TO authenticated
  USING ((teacher_id = (SELECT auth.uid())))
  WITH CHECK ((teacher_id = (SELECT auth.uid())))
;

-- team_members :: creators_can_add_team_members (INSERT)
DROP POLICY IF EXISTS "creators_can_add_team_members" ON public.team_members;
CREATE POLICY "creators_can_add_team_members"
  ON public.team_members
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM teams
  WHERE ((teams.id = team_members.team_id) AND (teams.creator_id = (SELECT auth.uid()))))))
;

-- team_members :: creators_can_remove_team_members (DELETE)
DROP POLICY IF EXISTS "creators_can_remove_team_members" ON public.team_members;
CREATE POLICY "creators_can_remove_team_members"
  ON public.team_members
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM teams
  WHERE ((teams.id = team_members.team_id) AND (teams.creator_id = (SELECT auth.uid()))))))
;

-- team_members :: hosts_can_view_team_members_in_their_sessions (SELECT)
DROP POLICY IF EXISTS "hosts_can_view_team_members_in_their_sessions" ON public.team_members;
CREATE POLICY "hosts_can_view_team_members_in_their_sessions"
  ON public.team_members
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM ((teams
     JOIN session_participants sp ON ((sp.team_id = teams.id)))
     JOIN quiz_sessions qs ON ((qs.id = sp.session_id)))
  WHERE ((team_members.team_id = teams.id) AND (qs.host_id = (SELECT auth.uid()))))))
;

-- team_members :: students_can_view_team_members (SELECT)
DROP POLICY IF EXISTS "students_can_view_team_members" ON public.team_members;
CREATE POLICY "students_can_view_team_members"
  ON public.team_members
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (teams
     JOIN users ON ((users.id = (SELECT auth.uid()))))
  WHERE ((teams.id = team_members.team_id) AND (users.teacher_id = teams.teacher_id) AND (users.role = 'student'::text)))))
;

-- team_members :: teachers_can_view_team_members (SELECT)
DROP POLICY IF EXISTS "teachers_can_view_team_members" ON public.team_members;
CREATE POLICY "teachers_can_view_team_members"
  ON public.team_members
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (teams
     JOIN users ON ((users.id = (SELECT auth.uid()))))
  WHERE ((teams.id = team_members.team_id) AND (users.id = teams.teacher_id) AND (users.role = ANY (ARRAY['teacher'::text, 'superadmin'::text]))))))
;

-- teams :: creators_can_delete_teams (DELETE)
DROP POLICY IF EXISTS "creators_can_delete_teams" ON public.teams;
CREATE POLICY "creators_can_delete_teams"
  ON public.teams
  FOR DELETE
  TO authenticated
  USING ((creator_id = (SELECT auth.uid())))
;

-- teams :: creators_can_update_teams (UPDATE)
DROP POLICY IF EXISTS "creators_can_update_teams" ON public.teams;
CREATE POLICY "creators_can_update_teams"
  ON public.teams
  FOR UPDATE
  TO authenticated
  USING ((creator_id = (SELECT auth.uid())))
  WITH CHECK ((creator_id = (SELECT auth.uid())))
;

-- teams :: hosts_can_view_teams_in_their_sessions (SELECT)
DROP POLICY IF EXISTS "hosts_can_view_teams_in_their_sessions" ON public.teams;
CREATE POLICY "hosts_can_view_teams_in_their_sessions"
  ON public.teams
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (session_participants sp
     JOIN quiz_sessions qs ON ((qs.id = sp.session_id)))
  WHERE ((sp.team_id = teams.id) AND (qs.host_id = (SELECT auth.uid()))))))
;

-- teams :: students_can_create_teams (INSERT)
DROP POLICY IF EXISTS "students_can_create_teams" ON public.teams;
CREATE POLICY "students_can_create_teams"
  ON public.teams
  FOR INSERT
  TO authenticated
  WITH CHECK (((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.role = 'student'::text)))) AND ((creator_id IS NULL) OR (creator_id = (SELECT auth.uid())))))
;

-- teams :: students_can_view_teacher_teams (SELECT)
DROP POLICY IF EXISTS "students_can_view_teacher_teams" ON public.teams;
CREATE POLICY "students_can_view_teacher_teams"
  ON public.teams
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.teacher_id = teams.teacher_id) AND (users.role = 'student'::text)))))
;

-- teams :: teachers_can_view_their_teams (SELECT)
DROP POLICY IF EXISTS "teachers_can_view_their_teams" ON public.teams;
CREATE POLICY "teachers_can_view_their_teams"
  ON public.teams
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.role = ANY (ARRAY['teacher'::text, 'superadmin'::text])) AND (users.id = teams.teacher_id)))))
;

-- teams :: users_can_view_their_teams (SELECT)
DROP POLICY IF EXISTS "users_can_view_their_teams" ON public.teams;
CREATE POLICY "users_can_view_their_teams"
  ON public.teams
  FOR SELECT
  TO authenticated
  USING (((creator_id = (SELECT auth.uid())) OR (teacher_id IN ( SELECT users.teacher_id
   FROM users
  WHERE (users.id = (SELECT auth.uid())))) OR ((session_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM quiz_sessions
  WHERE ((quiz_sessions.id = teams.session_id) AND ((quiz_sessions.host_id = (SELECT auth.uid())) OR (EXISTS ( SELECT 1
           FROM session_participants
          WHERE ((session_participants.session_id = quiz_sessions.id) AND (session_participants.user_id = (SELECT auth.uid()))))))))))))
;

-- themes :: Anyone can view themes (SELECT)
DROP POLICY IF EXISTS "Anyone can view themes" ON public.themes;
CREATE POLICY "Anyone can view themes"
  ON public.themes
  FOR SELECT
  TO public
  USING (((created_by IS NULL) OR (created_by = (SELECT auth.uid())) OR (EXISTS ( SELECT 1
   FROM quizzes
  WHERE ((quizzes.theme_id = themes.id) AND (quizzes.is_public = true)))) OR (EXISTS ( SELECT 1
   FROM ((quizzes
     JOIN quiz_sessions ON ((quiz_sessions.quiz_id = quizzes.id)))
     JOIN session_participants ON ((session_participants.session_id = quiz_sessions.id)))
  WHERE ((quizzes.theme_id = themes.id) AND (session_participants.user_id = (SELECT auth.uid())))))))
;

-- themes :: Teachers can create their own themes (INSERT)
DROP POLICY IF EXISTS "Teachers can create their own themes" ON public.themes;
CREATE POLICY "Teachers can create their own themes"
  ON public.themes
  FOR INSERT
  TO public
  WITH CHECK ((((SELECT auth.uid()) = created_by) AND (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (SELECT auth.uid())) AND (users.role = 'teacher'::text))))))
;

-- themes :: Teachers can delete their own themes (DELETE)
DROP POLICY IF EXISTS "Teachers can delete their own themes" ON public.themes;
CREATE POLICY "Teachers can delete their own themes"
  ON public.themes
  FOR DELETE
  TO public
  USING ((((SELECT auth.uid()) = created_by) AND (created_by IS NOT NULL)))
;

-- themes :: Teachers can update their own themes (UPDATE)
DROP POLICY IF EXISTS "Teachers can update their own themes" ON public.themes;
CREATE POLICY "Teachers can update their own themes"
  ON public.themes
  FOR UPDATE
  TO public
  USING ((((SELECT auth.uid()) = created_by) AND (created_by IS NOT NULL)))
;

-- user_achievements :: teachers_view_student_achievements (SELECT)
DROP POLICY IF EXISTS "teachers_view_student_achievements" ON public.user_achievements;
CREATE POLICY "teachers_view_student_achievements"
  ON public.user_achievements
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = user_achievements.user_id) AND (u.teacher_id = (SELECT auth.uid()))))))
;

-- user_achievements :: users_view_own_achievements (SELECT)
DROP POLICY IF EXISTS "users_view_own_achievements" ON public.user_achievements;
CREATE POLICY "users_view_own_achievements"
  ON public.user_achievements
  FOR SELECT
  TO authenticated
  USING ((user_id = (SELECT auth.uid())))
;
