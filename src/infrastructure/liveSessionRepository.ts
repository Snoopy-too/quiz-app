import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../supabaseClient";
import type { Database, Json } from "./database.types";
import { calculateSpeedPoints } from "../domain/scoring";

export type LiveSessionRow = Database["public"]["Tables"]["quiz_sessions"]["Row"];
export type LiveQuizRow = Database["public"]["Tables"]["quizzes"]["Row"];
export type LiveThemeRow = Database["public"]["Tables"]["themes"]["Row"];
export type SessionParticipantRow = Database["public"]["Tables"]["session_participants"]["Row"];
export type QuizAnswerRow = Database["public"]["Tables"]["quiz_answers"]["Row"];

export interface QuestionOption {
  text?: string;
  image_url?: string | null;
  is_correct?: boolean;
}

export interface StudentSessionQuestion {
  id: string;
  quiz_id: string;
  question_text: string;
  question_type: string | null;
  options: QuestionOption[];
  time_limit: number;
  points: number;
  order_index: number | null;
  image_url: string | null;
  video_url: string | null;
  gif_url: string | null;
}

export interface TeamMeta {
  id: string;
  name: string;
  team_code: string | null;
  is_shared_device: boolean | null;
}

export interface TeamLobbyInfo {
  name: string;
  team_code: string | null;
  is_shared_device: boolean | null;
  members: string[];
}

export interface TeamLobbySnapshot {
  teamMeta: TeamMeta;
  teamInfo: TeamLobbyInfo;
}

export interface SubmitLiveAnswerInput {
  sessionId: string;
  participantId: string;
  questionId: string;
  originalOptionIndex: number;
  timeTaken: number;
  selectedOption: QuestionOption | undefined;
  timeRemaining: number;
  timeLimit: number;
  basePoints: number;
  isSurvey: boolean;
}

export interface SubmitLiveAnswerResult {
  isCorrect: boolean;
  pointsEarned: number;
  newScore: number | null;
  scoreDelta: number | null;
  correctOptionIndex: number | null;
}

export interface SubscribeStudentSessionInput {
  sessionId: string;
  teamId?: string | null;
  onSessionUpdate: (session: LiveSessionRow) => void;
  onTeamMemberChange?: () => void;
  onStatusChange?: (status: string) => void;
}

interface RawQuestionRecord {
  id: string;
  quiz_id?: string;
  question_text: string;
  question_type?: string | null;
  options?: Json | QuestionOption[] | null;
  time_limit?: number | null;
  points?: number | null;
  order_index?: number | null;
  image_url?: string | null;
  video_url?: string | null;
  gif_url?: string | null;
}

interface SubmitLiveAnswerRpcRow {
  is_correct?: boolean | null;
  points_earned?: number | null;
  new_score?: number | null;
  correct_option_index?: number | null;
}

function normalizeOptions(rawOptions: Json | QuestionOption[] | null | undefined): QuestionOption[] {
  if (!Array.isArray(rawOptions)) return [];
  return rawOptions.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return {};
    }
    const obj = item as Record<string, unknown>;
    return {
      text: typeof obj.text === "string" ? obj.text : undefined,
      image_url: typeof obj.image_url === "string" ? obj.image_url : null,
      is_correct: typeof obj.is_correct === "boolean" ? obj.is_correct : undefined,
    };
  });
}

function normalizeQuestion(row: RawQuestionRecord, fallbackQuizId: string): StudentSessionQuestion {
  return {
    id: row.id,
    quiz_id: row.quiz_id ?? fallbackQuizId,
    question_text: row.question_text,
    question_type: row.question_type ?? null,
    options: normalizeOptions(row.options),
    time_limit: typeof row.time_limit === "number" ? row.time_limit : 30,
    points: typeof row.points === "number" ? row.points : 100,
    order_index: typeof row.order_index === "number" ? row.order_index : null,
    image_url: row.image_url ?? null,
    video_url: row.video_url ?? null,
    gif_url: row.gif_url ?? null,
  };
}

/**
 * Loads a live session row using an array query to avoid PostgreSQL `mode` column `.single()` conflicts.
 */
export async function fetchSessionById(sessionId: string): Promise<LiveSessionRow | null> {
  const { data, error } = await supabase
    .from("quiz_sessions")
    .select("*")
    .eq("id", sessionId);

  if (error) {
    throw error;
  }

  return data && data.length > 0 ? data[0] : null;
}

/**
 * Loads a quiz row using an array query to avoid PostgREST 406 `.single()` failures.
 */
export async function fetchQuizById(quizId: string): Promise<LiveQuizRow | null> {
  const { data, error } = await supabase
    .from("quizzes")
    .select("*")
    .eq("id", quizId);

  if (error) {
    throw error;
  }

  return data && data.length > 0 ? data[0] : null;
}

/**
 * Fetches student-safe session questions via `get_student_session_questions` RPC
 * (strips `is_correct`), falling back to `questions` table if RPC is not deployed.
 */
export async function fetchStudentQuestions(
  sessionId: string,
  quizId: string,
): Promise<StudentSessionQuestion[]> {
  const rpcRes = await supabase.rpc("get_student_session_questions", {
    p_session_id: sessionId,
  });

  if (!rpcRes.error) {
    return (rpcRes.data ?? []).map((row) => normalizeQuestion(row, quizId));
  }

  if (rpcRes.error.code === "42883" || rpcRes.error.code === "PGRST202") {
    const fallback = await supabase
      .from("questions")
      .select("*")
      .eq("quiz_id", quizId)
      .order("order_index", { ascending: true });

    if (fallback.error) {
      throw fallback.error;
    }

    return (fallback.data ?? []).map((row) => normalizeQuestion(row, quizId));
  }

  throw rpcRes.error;
}

/**
 * Loads an optional quiz theme by ID; returns null on missing or errored theme.
 */
export async function fetchThemeById(themeId: string): Promise<LiveThemeRow | null> {
  const { data, error } = await supabase
    .from("themes")
    .select("*")
    .eq("id", themeId);

  if (error || !data || data.length === 0) {
    return null;
  }

  return data[0];
}

/**
 * Looks up an existing participant row for `(sessionId, userId)`.
 */
export async function fetchParticipantRow(
  sessionId: string,
  userId: string,
): Promise<SessionParticipantRow | null> {
  const { data, error } = await supabase
    .from("session_participants")
    .select("*")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("[StudentQuiz] Error checking participant:", error);
  }

  return data ?? null;
}

/**
 * Inserts a new participant row for a student joining a live quiz session.
 */
export async function createParticipantRow(
  sessionId: string,
  userId: string,
): Promise<SessionParticipantRow> {
  const { data, error } = await supabase
    .from("session_participants")
    .insert([
      {
        session_id: sessionId,
        user_id: userId,
        score: 0,
      },
    ])
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Checks whether the student already submitted an answer for the active question on rejoin.
 */
export async function fetchInitialRejoinAnswer(
  sessionId: string,
  participantId: string,
  questionId: string,
): Promise<QuizAnswerRow | null> {
  const { data, error } = await supabase
    .from("quiz_answers")
    .select("*")
    .eq("session_id", sessionId)
    .eq("participant_id", participantId)
    .eq("question_id", questionId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data ?? null;
}

/**
 * Loads team lobby info, reusing cached team metadata after the initial fetch.
 */
export async function fetchTeamLobbySnapshot(
  teamId: string,
  cachedMeta: TeamMeta | null = null,
  fallbackMemberName = "Student",
): Promise<TeamLobbySnapshot | null> {
  const hasCachedMeta = Boolean(cachedMeta && cachedMeta.id === teamId);
  let teamData: TeamMeta | null = hasCachedMeta ? cachedMeta : null;
  let membersData: Array<{ id: string; student_id: string | null; users: unknown }> | null = null;
  let memErr: unknown = null;

  if (!hasCachedMeta) {
    const [teamRes, membersRes] = await Promise.all([
      supabase
        .from("teams")
        .select("id, name, team_code, is_shared_device")
        .eq("id", teamId)
        .maybeSingle(),
      supabase
        .from("team_members")
        .select("id, student_id, users(name)")
        .eq("team_id", teamId),
    ]);

    if (teamRes.error || !teamRes.data) {
      return null;
    }

    teamData = teamRes.data;
    membersData = membersRes.data;
    memErr = membersRes.error;
  } else {
    const membersRes = await supabase
      .from("team_members")
      .select("id, student_id, users(name)")
      .eq("team_id", teamId);
    membersData = membersRes.data;
    memErr = membersRes.error;
  }

  if (memErr || !teamData) {
    return null;
  }

  const members = (membersData ?? []).map((member) => {
    const userRel = member.users as { name?: string | null } | Array<{ name?: string | null }> | null;
    const name = Array.isArray(userRel) ? userRel[0]?.name : userRel?.name;
    return name || fallbackMemberName;
  });

  return {
    teamMeta: teamData,
    teamInfo: {
      name: teamData.name,
      team_code: teamData.team_code,
      is_shared_device: teamData.is_shared_device,
      members,
    },
  };
}

/**
 * Submits a live quiz answer via `submit_live_answer` RPC, with legacy fallback
 * using canonical `calculateSpeedPoints` scoring if the RPC is absent.
 */
export async function submitLiveAnswer({
  sessionId,
  participantId,
  questionId,
  originalOptionIndex,
  timeTaken,
  selectedOption,
  timeRemaining,
  timeLimit,
  basePoints,
  isSurvey,
}: SubmitLiveAnswerInput): Promise<SubmitLiveAnswerResult> {
  const { data: rpcResult, error: rpcError } = await supabase.rpc("submit_live_answer", {
    p_session_id: sessionId,
    p_participant_id: participantId,
    p_question_id: questionId,
    p_selected_option_index: originalOptionIndex,
    p_time_taken: timeTaken,
  });

  if (rpcError) {
    if (rpcError.code === "42883" || rpcError.code === "PGRST202") {
      const isCorrect = isSurvey ? false : Boolean(selectedOption?.is_correct);
      const points = calculateSpeedPoints({
        isCorrect,
        timeRemaining,
        timeLimit,
        basePoints,
        isSurvey,
      });

      const { error: answerError } = await supabase.from("quiz_answers").insert([
        {
          session_id: sessionId,
          participant_id: participantId,
          question_id: questionId,
          selected_option_index: originalOptionIndex,
          is_correct: isCorrect,
          points_earned: points,
          time_taken: timeTaken,
        },
      ]);

      if (answerError) {
        throw answerError;
      }

      if (!isSurvey && points > 0) {
        const { data: newScore, error: incError } = await supabase.rpc(
          "increment_participant_score",
          { p_participant_id: participantId, p_delta: points },
        );

        if (incError) {
          console.error("[StudentQuiz] increment RPC failed:", incError.message);
          return {
            isCorrect,
            pointsEarned: points,
            newScore: null,
            scoreDelta: points,
            correctOptionIndex: null,
          };
        }

        return {
          isCorrect,
          pointsEarned: points,
          newScore: typeof newScore === "number" ? newScore : null,
          scoreDelta: typeof newScore === "number" ? null : points,
          correctOptionIndex: null,
        };
      }

      return {
        isCorrect,
        pointsEarned: points,
        newScore: null,
        scoreDelta: null,
        correctOptionIndex: null,
      };
    }

    throw rpcError;
  }

  const res = (Array.isArray(rpcResult) ? rpcResult[0] : rpcResult) as SubmitLiveAnswerRpcRow | null;
  const serverIsCorrect = isSurvey ? false : Boolean(res?.is_correct);
  const serverPoints = isSurvey
    ? 0
    : typeof res?.points_earned === "number"
      ? res.points_earned
      : 0;

  return {
    isCorrect: serverIsCorrect,
    pointsEarned: serverPoints,
    newScore: typeof res?.new_score === "number" ? res.new_score : null,
    scoreDelta: null,
    correctOptionIndex:
      !isSurvey && typeof res?.correct_option_index === "number"
        ? res.correct_option_index
        : null,
  };
}

/**
 * Fetches the authoritative correct option index when entering `showing_results`.
 */
export async function fetchQuestionCorrectAnswer(
  sessionId: string,
  questionId: string,
): Promise<number | null> {
  const { data, error } = await supabase.rpc("get_session_question_answer", {
    p_session_id: sessionId,
    p_question_id: questionId,
  });

  if (error || typeof data !== "number") {
    return null;
  }

  return data;
}

/**
 * Counts the number of correct answers recorded for a participant in a session.
 */
export async function fetchParticipantCorrectCount(
  sessionId: string,
  participantId: string,
): Promise<number> {
  const { count, error } = await supabase
    .from("quiz_answers")
    .select("id", { count: "exact" })
    .eq("session_id", sessionId)
    .eq("participant_id", participantId)
    .eq("is_correct", true);

  if (error) {
    throw error;
  }

  return count ?? 0;
}

/**
 * Subscribes to a single Realtime channel for session updates and optional team member changes.
 * Returns a cleanup function calling `supabase.removeChannel` with a safe unsubscribe fallback.
 */
export function subscribeToStudentSession({
  sessionId,
  teamId,
  onSessionUpdate,
  onTeamMemberChange,
  onStatusChange,
}: SubscribeStudentSessionInput): () => void {
  let sessionChannel: RealtimeChannel = supabase
    .channel(`student-session-${sessionId}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "quiz_sessions",
        filter: `id=eq.${sessionId}`,
      },
      (payload) => {
        if (payload.new) {
          onSessionUpdate(payload.new as LiveSessionRow);
        }
      },
    );

  if (teamId) {
    sessionChannel = sessionChannel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "team_members",
        filter: `team_id=eq.${teamId}`,
      },
      () => {
        onTeamMemberChange?.();
      },
    );
  }

  sessionChannel.subscribe((status) => {
    onStatusChange?.(status);
    if (status === "CHANNEL_ERROR") {
      console.error("[StudentQuiz] Error subscribing to session channel");
    }
  });

  return () => {
    if (typeof supabase.removeChannel === "function") {
      void supabase.removeChannel(sessionChannel);
    } else {
      sessionChannel?.unsubscribe?.();
    }
  };
}
