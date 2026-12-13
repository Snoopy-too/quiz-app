import { createClient } from "@supabase/supabase-js";
import { supabase } from "../supabaseClient";
import type { Database } from "./database.types";
import { chunkIds } from "../domain/studentSelection";
import {
  batchLinkStudentsSchema,
  batchUnlinkStudentsSchema,
  type BatchLinkStudentsInput,
  type BatchUnlinkStudentsInput,
} from "../schemas/studentManagement";

export type StudentRow = Database["public"]["Tables"]["users"]["Row"];
type UserInsert = Database["public"]["Tables"]["users"]["Insert"];
type UserUpdate = Database["public"]["Tables"]["users"]["Update"];

const DEFAULT_BATCH_SIZE = 100;

export class StudentRepositoryError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "StudentRepositoryError";
    this.code = code;
  }
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; message?: unknown };
  if (record.code === "42501" || record.code === "PERMISSION_DENIED") return true;
  return typeof record.message === "string" && record.message.includes("policy");
}

export interface BatchUnlinkResult {
  unlinkedCount: number;
}

export interface BatchLinkResult {
  linkedCount: number;
}

export interface UpdateStudentAccountPayload {
  targetUserId: string;
  name: string;
  studentId: string;
  password?: string | null;
}

export interface CreateStudentAccountInput {
  name: string;
  email: string;
  studentId?: string;
  password: string;
  teacherId: string;
  schoolId?: string | null;
}

export interface RecentQuizParticipation {
  id: string;
  score: number | null;
  joined_at: string | null;
  quiz_sessions: {
    id: string;
    quiz_id: string;
    created_at: string | null;
    quizzes: { title: string | null } | null;
  } | null;
}

export interface StudentPerformanceSummary {
  totalQuizzes: number;
  totalScore: number;
  accuracy: string | number;
  recentQuizzes: RecentQuizParticipation[];
}

export interface TeacherStudentsRealtimeHandlers {
  onInsert?: (student: StudentRow) => void;
  onUpdate?: (student: StudentRow) => void;
  onStatusChange?: (status: string) => void;
}

export function buildTeacherStudentsOrFilter(
  teacherId: string,
  schoolId?: string | null,
): string {
  return schoolId
    ? `teacher_id.eq.${teacherId},and(teacher_id.is.null,school_id.eq.${schoolId})`
    : `teacher_id.eq.${teacherId}`;
}

/**
 * Fetches all students assigned to the teacher plus unlinked students
 * belonging to the teacher's school (if `schoolId` is set).
 */
export async function fetchStudentsForTeacher(
  teacherId: string,
  schoolId?: string | null,
): Promise<StudentRow[]> {
  const orFilter = buildTeacherStudentsOrFilter(teacherId, schoolId);
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("role", "student")
    .or(orFilter)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  return data ?? [];
}

/**
 * Lightweight count query used by the visibility-gated fallback poll when
 * Realtime is not yet subscribed.
 */
export async function fetchStudentCountForTeacher(
  teacherId: string,
  schoolId?: string | null,
): Promise<number | null> {
  const orFilter = buildTeacherStudentsOrFilter(teacherId, schoolId);
  const { count, error } = await supabase
    .from("users")
    .select("id", { count: "exact", head: true })
    .eq("role", "student")
    .or(orFilter);

  if (error) {
    return null;
  }

  return count;
}

/**
 * Loads quiz participation counts grouped by `user_id` for the given students.
 */
export async function fetchStudentParticipationStats(
  studentIds: readonly string[],
): Promise<Record<string, number>> {
  if (studentIds.length === 0) {
    return {};
  }

  const { data, error } = await supabase
    .from("session_participants")
    .select("user_id")
    .in("user_id", [...studentIds]);

  if (error || !data) {
    return {};
  }

  const counts: Record<string, number> = {};
  for (const row of data) {
    counts[row.user_id] = (counts[row.user_id] || 0) + 1;
  }
  return counts;
}

export async function linkSingleStudent(
  studentId: string,
  teacherId: string,
): Promise<void> {
  const payload: UserUpdate = { teacher_id: teacherId };
  const { error } = await supabase
    .from("users")
    .update(payload)
    .eq("id", studentId);

  if (error) {
    throw error;
  }
}

export async function unlinkSingleStudent(studentId: string): Promise<void> {
  const payload: UserUpdate = { teacher_id: null };
  const { error } = await supabase
    .from("users")
    .update(payload)
    .eq("id", studentId);

  if (error) {
    throw error;
  }
}

export async function approveStudentAccount(studentId: string): Promise<StudentRow[]> {
  const payload: UserUpdate = { approved: true };
  const { data, error } = await supabase
    .from("users")
    .update(payload)
    .eq("id", studentId)
    .select();

  if (error) {
    if (isPermissionDeniedError(error)) {
      throw new StudentRepositoryError("PERMISSION_DENIED", error.message);
    }
    throw error;
  }

  // RLS silently blocks updates — empty data means the policy rejected it.
  if (!data || data.length === 0) {
    throw new StudentRepositoryError("PERMISSION_DENIED", "Permission denied");
  }

  return data;
}

export async function rejectStudentAccount(studentId: string): Promise<StudentRow[]> {
  const payload: UserUpdate = { approved: false };
  const { data, error } = await supabase
    .from("users")
    .update(payload)
    .eq("id", studentId)
    .select();

  if (error) {
    throw error;
  }

  if (!data || data.length === 0) {
    throw new StudentRepositoryError("PERMISSION_DENIED", "Permission denied");
  }

  return data;
}

export async function deleteStudentAccountRpc(studentId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_student_account", {
    target_user_id: studentId,
  });

  if (error) {
    throw error;
  }
}

export async function updateStudentAccountRpc(
  payload: UpdateStudentAccountPayload,
): Promise<void> {
  const { error } = await supabase.rpc("update_student_account", {
    target_user_id: payload.targetUserId,
    new_name: payload.name,
    new_student_id: payload.studentId,
    ...(payload.password ? { new_password: payload.password } : {}),
  });

  if (error) {
    throw error;
  }
}

/**
 * Creates a student auth user with an ephemeral non-persisting Supabase client
 * so the teacher's active session is never overwritten, then inserts the profile
 * using the teacher's authenticated JWT.
 */
export async function createStudentAccountViaSignup(
  input: CreateStudentAccountInput,
): Promise<{ id: string; name: string; email: string }> {
  const { data: existingUser, error: existingUserError } = await supabase
    .from("users")
    .select("id")
    .eq("email", input.email)
    .maybeSingle();

  if (existingUserError && existingUserError.code !== "PGRST116") {
    throw existingUserError;
  }

  if (existingUser) {
    throw new StudentRepositoryError("EMAIL_EXISTS", "Email already exists");
  }

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? "") as string;
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? "") as string;

  const tempSupabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { data: signUpData, error: signUpError } = await tempSupabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: {
        name: input.name,
        role: "student",
        teacher_id: input.teacherId,
      },
    },
  });

  if (signUpError) {
    throw signUpError;
  }

  const newUser = signUpData?.user;
  if (!newUser) {
    throw new StudentRepositoryError("NO_USER_CREATED", "No user returned from signup");
  }

  const profilePayload: UserInsert = {
    id: newUser.id,
    name: input.name,
    email: input.email,
    role: "student",
    student_id: input.studentId || null,
    teacher_id: input.teacherId,
    school_id: input.schoolId || null,
    approved: true,
    verified: true,
  };

  const { error: profileError } = await supabase.from("users").upsert([profilePayload]);
  if (profileError) {
    throw profileError;
  }

  return { id: newUser.id, name: input.name, email: input.email };
}

export async function fetchStudentPerformanceDetails(
  studentId: string,
): Promise<StudentPerformanceSummary> {
  try {
    const { data: participations, error: partError } = await supabase
      .from("session_participants")
      .select(`
        id,
        score,
        joined_at,
        quiz_sessions!inner(
          id,
          quiz_id,
          created_at,
          quizzes(title)
        )
      `)
      .eq("user_id", studentId)
      .order("joined_at", { ascending: false });

    if (partError) throw partError;

    const participantRows = (participations ?? []) as RecentQuizParticipation[];
    const participantIds = participantRows.map((p) => p.id);

    const { data: answers, error: ansError } =
      participantIds.length > 0
        ? await supabase
            .from("quiz_answers")
            .select("is_correct, points_earned")
            .in("participant_id", participantIds)
        : { data: [], error: null };

    if (ansError) throw ansError;

    const totalQuizzes = participantRows.length;
    const totalScore = participantRows.reduce((sum, p) => sum + (p.score || 0), 0);
    const correctAnswers = answers?.filter((a) => a.is_correct).length || 0;
    const totalAnswers = answers?.length || 0;
    const accuracy = totalAnswers > 0 ? ((correctAnswers / totalAnswers) * 100).toFixed(1) : 0;

    return {
      totalQuizzes,
      totalScore,
      accuracy,
      recentQuizzes: participantRows.slice(0, 5),
    };
  } catch (err) {
    console.error("Error fetching student performance:", err);
    return {
      totalQuizzes: 0,
      totalScore: 0,
      accuracy: 0,
      recentQuizzes: [],
    };
  }
}

/**
 * Subscribes to Realtime INSERT and UPDATE events on `users` scoped to a teacher.
 * Returns an idempotent teardown callback using `supabase.removeChannel` when available.
 */
export function subscribeToTeacherStudents(
  teacherId: string,
  handlers: TeacherStudentsRealtimeHandlers,
): () => void {
  const channel = supabase
    .channel(`manage-students-realtime-${teacherId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "users",
        filter: `teacher_id=eq.${teacherId}`,
      },
      (payload) => {
        const newStudent = payload.new as StudentRow;
        if (newStudent?.role !== "student") return;
        handlers.onInsert?.(newStudent);
      },
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "users",
        filter: `teacher_id=eq.${teacherId}`,
      },
      (payload) => {
        const updatedStudent = payload.new as StudentRow;
        if (updatedStudent?.role !== "student") return;
        if (updatedStudent.teacher_id !== teacherId) return;
        handlers.onUpdate?.(updatedStudent);
      },
    )
    .subscribe((status) => {
      handlers.onStatusChange?.(status);
    });

  return () => {
    if (typeof supabase.removeChannel === "function") {
      supabase.removeChannel(channel);
    } else {
      (channel as { unsubscribe?: () => void })?.unsubscribe?.();
    }
  };
}

/**
 * Unlinks a batch of students from a teacher in chunks so large selections
 * stay within PostgREST query-length limits.
 *
 * Intentionally avoids `.select()` on the update to prevent PostgreSQL
 * UPDATE...RETURNING SELECT-RLS rejections when a teacher or student lacks a
 * school_id.
 */
export async function unlinkStudentsBatch(
  input: BatchUnlinkStudentsInput,
  batchSize = DEFAULT_BATCH_SIZE,
): Promise<BatchUnlinkResult> {
  const parsed = batchUnlinkStudentsSchema.parse(input);
  const chunks = chunkIds(parsed.studentIds, batchSize);
  const payload: UserUpdate = { teacher_id: null };

  let unlinkedCount = 0;

  for (const idChunk of chunks) {
    const { error } = await supabase
      .from("users")
      .update(payload)
      .in("id", idChunk)
      .eq("teacher_id", parsed.teacherId)
      .eq("role", "student");

    if (error) {
      throw error;
    }

    unlinkedCount += idChunk.length;
  }

  return { unlinkedCount };
}

/**
 * Links a batch of currently unlinked students to a teacher in chunks.
 *
 * Scopes updates to `teacher_id IS NULL` and `role = 'student'` (and `school_id`
 * when present) so students already assigned to another teacher or belonging to
 * another school are never overwritten.
 */
export async function linkStudentsBatch(
  input: BatchLinkStudentsInput,
  batchSize = DEFAULT_BATCH_SIZE,
): Promise<BatchLinkResult> {
  const parsed = batchLinkStudentsSchema.parse(input);
  const chunks = chunkIds(parsed.studentIds, batchSize);
  const payload: UserUpdate = { teacher_id: parsed.teacherId };

  let linkedCount = 0;

  for (const idChunk of chunks) {
    let query = supabase
      .from("users")
      .update(payload)
      .in("id", idChunk)
      .is("teacher_id", null)
      .eq("role", "student");

    if (parsed.schoolId) {
      query = query.eq("school_id", parsed.schoolId);
    }

    const { error } = await query;

    if (error) {
      throw error;
    }

    linkedCount += idChunk.length;
  }

  return { linkedCount };
}
