import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { supabase } from "../supabaseClient";
import type { Database } from "./database.types";
import {
  retryWithBackoff,
  withTimeout,
  type SessionParticipantWithTeam,
  type SessionTeamInfo,
  type SessionTeamRosterMember,
} from "../domain/sessionTeams";

export type QuizSessionRow = Database["public"]["Tables"]["quiz_sessions"]["Row"];
export type QuizSessionUpdate = Database["public"]["Tables"]["quiz_sessions"]["Update"];
export type QuizRow = Database["public"]["Tables"]["quizzes"]["Row"];
export type QuestionRow = Database["public"]["Tables"]["questions"]["Row"];
export type QuizAnswerRow = Database["public"]["Tables"]["quiz_answers"]["Row"];
export type ThemeRow = Database["public"]["Tables"]["themes"]["Row"];
type SessionParticipantInsert = Database["public"]["Tables"]["session_participants"]["Insert"];
type SessionParticipantRow = Database["public"]["Tables"]["session_participants"]["Row"];

export interface TeacherSessionBundle {
  session: QuizSessionRow | null;
  quiz: QuizRow | null;
  questions: QuestionRow[];
  participants: SessionParticipantWithTeam[];
}

export interface QuestionResultAnswer extends QuizAnswerRow {
  session_participants?: {
    users?: {
      name?: string | null;
    } | null;
  } | null;
}

export interface SessionSyncState {
  current_question_index: number | null;
  status: string;
}

export interface TeacherSessionRealtimeHandlers {
  onParticipantChange: (payload: RealtimePostgresChangesPayload<SessionParticipantRow>) => void;
  onQuizAnswerInsert: (payload: RealtimePostgresChangesPayload<QuizAnswerRow>) => void;
  onSessionUpdate: (payload: RealtimePostgresChangesPayload<QuizSessionRow>) => void;
  onStatusChange?: (status: string) => void;
}

function isSchemaOrRelationError(error: {
  code?: string | null;
  message?: string | null;
  details?: string | null;
}): boolean {
  if (
    error.code &&
    (String(error.code).startsWith("PGRST") || error.code === "42703" || error.code === "42P01")
  ) {
    return true;
  }
  return /relationship|column|teams/i.test(`${error.message || ""} ${error.details || ""}`);
}

/**
 * Fetches participants for a session and batch-hydrates `team_members` and any
 * missing `teams` metadata without N+1 queries.
 */
export async function fetchSessionParticipantsWithTeams(
  sessionId: string,
  fallbackParticipants: SessionParticipantWithTeam[] = [],
): Promise<SessionParticipantWithTeam[]> {
  let rawRows: SessionParticipantWithTeam[] | null = null;

  const primaryResult = await supabase
    .from("session_participants")
    .select("*, users(name, avatar_url), teams(id, name, team_name, is_shared_device)")
    .eq("session_id", sessionId)
    .order("score", { ascending: false });

  if (primaryResult.error) {
    console.error("[TeacherControl] Error loading participants:", primaryResult.error);

    if (!isSchemaOrRelationError(primaryResult.error)) {
      console.warn("[TeacherControl] Transient error loading participants — preserving current list");
      return fallbackParticipants;
    }

    const fallbackResult = await supabase
      .from("session_participants")
      .select("*, users(name, avatar_url)")
      .eq("session_id", sessionId)
      .order("score", { ascending: false });

    if (fallbackResult.error) {
      console.error("[TeacherControl] Fallback query also failed:", fallbackResult.error);
      return fallbackParticipants;
    }

    rawRows = (fallbackResult.data ?? []) as unknown as SessionParticipantWithTeam[];
  } else {
    rawRows = (primaryResult.data ?? []) as unknown as SessionParticipantWithTeam[];
  }

  const teamEntries = rawRows.filter((p) => p.is_team_entry === true && Boolean(p.team_id));
  const teamMembersMap = new Map<string, SessionTeamRosterMember[]>();
  const fallbackTeamsMap = new Map<string, SessionTeamInfo>();

  if (teamEntries.length > 0) {
    const teamIds = [...new Set(teamEntries.map((p) => p.team_id as string))];
    const missingTeamIds = [
      ...new Set(teamEntries.filter((p) => !p.teams).map((p) => p.team_id as string)),
    ];

    const [membersRes, missingTeamsRes] = await Promise.all([
      supabase.from("team_members").select("team_id, student_id, users(name)").in("team_id", teamIds),
      missingTeamIds.length > 0
        ? supabase
            .from("teams")
            .select("id, name, team_name, is_shared_device")
            .in("id", missingTeamIds)
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (membersRes.data) {
      for (const member of membersRes.data as unknown as SessionTeamRosterMember[]) {
        if (!member.team_id) continue;
        const list = teamMembersMap.get(member.team_id) ?? [];
        list.push(member);
        teamMembersMap.set(member.team_id, list);
      }
    }

    if (missingTeamsRes.data) {
      for (const team of missingTeamsRes.data as unknown as SessionTeamInfo[]) {
        if (team.id) {
          fallbackTeamsMap.set(team.id, team);
        }
      }
    }
  }

  return rawRows.map((participant) => {
    if (participant.is_team_entry === true && participant.team_id) {
      const teamMembers = teamMembersMap.get(participant.team_id);
      return {
        ...participant,
        teams: participant.teams || fallbackTeamsMap.get(participant.team_id) || null,
        ...(teamMembers ? { teamMembers } : {}),
      };
    }
    return participant;
  });
}

/**
 * Fetches the session header and parallelizes quiz metadata, questions, and participants.
 * Avoids `.single()` on `quiz_sessions` / `quizzes` for PostgreSQL `mode` and mock compatibility.
 */
export async function fetchTeacherSessionBundle(sessionId: string): Promise<TeacherSessionBundle> {
  const { data: sessionData, error: sessionError } = await supabase
    .from("quiz_sessions")
    .select("*")
    .eq("id", sessionId);

  if (sessionError) throw sessionError;

  const session = sessionData && sessionData.length > 0 ? sessionData[0] : null;
  if (!session) {
    return { session: null, quiz: null, questions: [], participants: [] };
  }

  const [quizRes, questionsRes, participants] = await Promise.all([
    supabase.from("quizzes").select("*").eq("id", session.quiz_id),
    supabase
      .from("questions")
      .select("*")
      .eq("quiz_id", session.quiz_id)
      .order("order_index", { ascending: true }),
    fetchSessionParticipantsWithTeams(sessionId),
  ]);

  if (quizRes.error) throw quizRes.error;
  if (questionsRes.error) throw questionsRes.error;

  const quiz = quizRes.data && quizRes.data.length > 0 ? quizRes.data[0] : null;
  const questions = questionsRes.data ?? [];

  return { session, quiz, questions, participants };
}

/**
 * Fetches live answers for the currently active question.
 */
export async function fetchLiveQuestionAnswers(
  sessionId: string,
  questionId: string,
): Promise<QuizAnswerRow[] | null> {
  const { data, error } = await supabase
    .from("quiz_answers")
    .select("*")
    .eq("session_id", sessionId)
    .eq("question_id", questionId);

  if (error) {
    console.error("[TeacherControl] Error loading live answers:", error);
    return null;
  }

  return data ?? [];
}

/**
 * Fetches question results joined with participant user names, with timeout and optional retry.
 */
export async function fetchQuestionResultsAnswers(
  sessionId: string,
  questionId: string,
  { retry = true }: { retry?: boolean } = {},
): Promise<QuestionResultAnswer[]> {
  const runFetch = async () => {
    const { data, error } = await withTimeout(
      supabase
        .from("quiz_answers")
        .select("*, session_participants(users(name))")
        .eq("session_id", sessionId)
        .eq("question_id", questionId),
      8000,
    );
    if (error) throw error;
    return (data ?? []) as unknown as QuestionResultAnswer[];
  };

  return retry ? retryWithBackoff(runFetch) : runFetch();
}

/**
 * Fetches a theme by ID using list-select for mock compatibility.
 */
export async function fetchThemeById(themeId: string): Promise<ThemeRow | null> {
  const { data, error } = await supabase.from("themes").select("*").eq("id", themeId);
  if (error || !data || data.length === 0) {
    return null;
  }
  return data[0];
}

/**
 * Fetches minimal session state for fallback heal polling.
 */
export async function fetchSessionSyncState(sessionId: string): Promise<SessionSyncState | null> {
  const { data } = await supabase
    .from("quiz_sessions")
    .select("current_question_index, status")
    .eq("id", sessionId)
    .single();
  return data ?? null;
}

/**
 * Fetches the session row to verify host access prior to starting the quiz.
 */
export async function fetchSessionForStart(sessionId: string) {
  return supabase.from("quiz_sessions").select("*").eq("id", sessionId).single();
}

/**
 * Reads the latest `current_question_index` directly from the database.
 */
export async function fetchCurrentQuestionIndex(sessionId: string): Promise<number | null> {
  const { data } = await supabase
    .from("quiz_sessions")
    .select("current_question_index")
    .eq("id", sessionId)
    .single();
  return data?.current_question_index ?? null;
}

/**
 * Updates a `quiz_sessions` row, optionally returning selected rows.
 */
export async function updateQuizSessionRow(
  sessionId: string,
  payload: QuizSessionUpdate,
  { select = false }: { select?: boolean } = {},
) {
  const query = supabase.from("quiz_sessions").update(payload).eq("id", sessionId);
  return select ? query.select() : query;
}

/**
 * Attributes shared-device team scores to all teammates in a single batch read + single upsert.
 */
export async function attributeSharedDeviceScores(sessionId: string): Promise<void> {
  try {
    const { data: teamParticipants, error: fetchError } = await supabase
      .from("session_participants")
      .select(
        `
        id,
        score,
        user_id,
        team_id,
        teams!inner(id, is_shared_device)
      `,
      )
      .eq("session_id", sessionId)
      .eq("is_team_entry", true);

    if (fetchError) {
      console.warn("[TeacherControl] Error fetching team participants:", fetchError);
      return;
    }

    const typedParticipants = (teamParticipants ?? []) as unknown as Array<{
      id: string;
      score: number | null;
      user_id: string;
      team_id: string | null;
      teams?: { id: string; is_shared_device: boolean | null } | null;
    }>;

    const sharedParticipants = typedParticipants.filter(
      (p) => Boolean(p.teams?.is_shared_device) && Boolean(p.team_id),
    );
    if (sharedParticipants.length === 0) return;

    const sharedTeamIds = [...new Set(sharedParticipants.map((p) => p.team_id as string))];
    const { data: allTeamMembers, error: membersError } = await supabase
      .from("team_members")
      .select("team_id, student_id")
      .in("team_id", sharedTeamIds);

    if (membersError) {
      console.warn("[TeacherControl] Error fetching team members:", membersError);
      return;
    }

    if (!allTeamMembers || allTeamMembers.length === 0) return;

    const membersByTeam = new Map<string, string[]>();
    for (const member of allTeamMembers) {
      if (!member.team_id || !member.student_id) continue;
      const list = membersByTeam.get(member.team_id) ?? [];
      list.push(member.student_id);
      membersByTeam.set(member.team_id, list);
    }

    const upsertRowsByUserId = new Map<string, SessionParticipantInsert>();
    for (const participant of sharedParticipants) {
      if (!participant.team_id) continue;
      const memberIds = membersByTeam.get(participant.team_id) ?? [];
      for (const studentId of memberIds) {
        if (studentId === participant.user_id) continue;
        upsertRowsByUserId.set(studentId, {
          session_id: sessionId,
          user_id: studentId,
          team_id: participant.team_id,
          is_team_entry: true,
          score: participant.score,
        });
      }
    }

    const upsertRows = Array.from(upsertRowsByUserId.values());
    if (upsertRows.length === 0) return;

    const { error: upsertError } = await supabase
      .from("session_participants")
      .upsert(upsertRows, { onConflict: "session_id,user_id" });

    if (upsertError) {
      console.warn("[TeacherControl] Error attributing scores to team members:", upsertError);
    }
  } catch (attrError) {
    console.warn("[TeacherControl] Shared device attribution failed:", attrError);
  }
}

/**
 * Invokes the optional legacy `cleanup_session_teams` RPC without breaking strict Database typing.
 */
export async function triggerLegacyTeamCleanup(sessionId: string): Promise<void> {
  try {
    await (
      supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<unknown>
    )("cleanup_session_teams", { p_session_id: sessionId });
  } catch (cleanupError) {
    console.warn("[TeacherControl] Team cleanup failed (function might be missing):", cleanupError);
  }
}

/**
 * Subscribes to the single multiplexed teacher Realtime channel for a session.
 */
export function subscribeToTeacherSession(
  sessionId: string,
  handlers: TeacherSessionRealtimeHandlers,
): () => void {
  const channel = supabase
    .channel(`teacher-session-${sessionId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "session_participants",
        filter: `session_id=eq.${sessionId}`,
      },
      (payload) => {
        handlers.onParticipantChange(
          payload as unknown as RealtimePostgresChangesPayload<SessionParticipantRow>,
        );
      },
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "quiz_answers",
        filter: `session_id=eq.${sessionId}`,
      },
      (payload) => {
        handlers.onQuizAnswerInsert(
          payload as unknown as RealtimePostgresChangesPayload<QuizAnswerRow>,
        );
      },
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "quiz_sessions",
        filter: `id=eq.${sessionId}`,
      },
      (payload) => {
        handlers.onSessionUpdate(
          payload as unknown as RealtimePostgresChangesPayload<QuizSessionRow>,
        );
      },
    )
    .subscribe((status) => {
      handlers.onStatusChange?.(status);
      if (status === "CHANNEL_ERROR") {
        console.error("[TeacherControl] Error subscribing to session realtime channel");
      }
    });

  return () => {
    supabase.removeChannel(channel);
  };
}
