import { supabase } from "../supabaseClient";
import type { Database, Json } from "./database.types";
import { broadcastTeacherBattleSettingsChanged } from "./vocabBattleRealtime";
import {
  BattleSettingsSnapshotSchema,
  LiveBattleStateSchema,
  TeacherBattleSettingsSchema,
  VocabListInputSchema,
  VocabPairSchema,
  type BattleSettingsSnapshot,
  type LiveBattleState,
  type MissedWordRecord,
  type TeacherBattleSettingsInput,
  type VocabListInput,
  type VocabPair,
} from "../schemas/vocabBattle";
import type {
  StudyModeId,
  TeacherBattleSettingsRecord,
  VocabBattleMatchRecord,
  VocabBattleMissedWordRow,
  VocabListRecord,
} from "../domain/vocabBattle/types";

type VocabListRow = Database["public"]["Tables"]["vocab_lists"]["Row"];
type TeacherSettingsRow = Database["public"]["Tables"]["teacher_battle_settings"]["Row"];
type MatchRow = Database["public"]["Tables"]["vocab_battle_matches"]["Row"];
type MissedWordRow = Database["public"]["Tables"]["vocab_battle_missed_words"]["Row"];

function parseVocabItems(raw: Json): VocabPair[] {
  if (!Array.isArray(raw)) return [];
  const parsed: VocabPair[] = [];
  for (const item of raw) {
    const res = VocabPairSchema.safeParse(item);
    if (res.success) {
      parsed.push(res.data);
    }
  }
  return parsed;
}

function mapVocabListRow(row: VocabListRow, authorName?: string | null): VocabListRecord {
  return {
    id: row.id,
    created_by: row.created_by,
    school_id: row.school_id,
    title: row.title,
    description: row.description,
    items: parseVocabItems(row.items),
    item_count: row.item_count,
    is_shared_school: row.is_shared_school,
    source_list_id: row.source_list_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    author_name: authorName ?? null,
  };
}

function mapTeacherSettingsRow(row: TeacherSettingsRow): TeacherBattleSettingsRecord {
  return {
    teacher_id: row.teacher_id,
    active_vocab_list_id: row.active_vocab_list_id,
    game_mode: (row.game_mode === "battleship" ? "battleship" : "battleship") as StudyModeId,
    torpedo_travel_seconds: row.torpedo_travel_seconds,
    ship_health: row.ship_health,
    defense_option_count: row.defense_option_count,
    mode_options:
      row.mode_options && typeof row.mode_options === "object" && !Array.isArray(row.mode_options)
        ? (row.mode_options as Record<string, unknown>)
        : {},
    updated_at: row.updated_at,
  };
}

export function mapMatchRow(row: MatchRow): VocabBattleMatchRecord {
  const snapshotParsed = BattleSettingsSnapshotSchema.safeParse(row.settings_snapshot);
  const snapshot: BattleSettingsSnapshot = snapshotParsed.success
    ? snapshotParsed.data
    : {
        torpedoTravelSeconds: 12,
        shipHealth: 5,
        defenseOptionCount: 12,
        items: [],
      };

  const liveParsed = row.live_state ? LiveBattleStateSchema.safeParse(row.live_state) : null;
  const liveState: LiveBattleState | null = liveParsed?.success ? liveParsed.data : null;

  const status =
    row.status === "waiting" ||
    row.status === "active" ||
    row.status === "completed" ||
    row.status === "cancelled"
      ? row.status
      : "waiting";

  return {
    id: row.id,
    pin: row.pin,
    teacher_id: row.teacher_id,
    school_id: row.school_id,
    vocab_list_id: row.vocab_list_id,
    vocab_list_title: row.vocab_list_title,
    game_mode: row.game_mode,
    host_id: row.host_id,
    host_name: row.host_name,
    guest_id: row.guest_id,
    guest_name: row.guest_name,
    status,
    settings_snapshot: snapshot,
    live_state: liveState,
    winner_id: row.winner_id,
    host_hp_remaining: row.host_hp_remaining,
    guest_hp_remaining: row.guest_hp_remaining,
    host_shots_fired: row.host_shots_fired,
    guest_shots_fired: row.guest_shots_fired,
    host_intercepts: row.host_intercepts,
    guest_intercepts: row.guest_intercepts,
    host_duds: row.host_duds,
    guest_duds: row.guest_duds,
    total_turns: row.total_turns,
    rematch_of_id: row.rematch_of_id,
    created_at: row.created_at,
    started_at: row.started_at,
    completed_at: row.completed_at,
  };
}

function mapMissedWordRow(row: MissedWordRow): VocabBattleMissedWordRow {
  return {
    id: row.id,
    match_id: row.match_id,
    teacher_id: row.teacher_id,
    vocab_list_id: row.vocab_list_id,
    defender_id: row.defender_id,
    attacker_id: row.attacker_id,
    pair_id: row.pair_id,
    ja_text: row.ja_text,
    en_text: row.en_text,
    dud_attempts: row.dud_attempts,
    created_at: row.created_at,
  };
}

// ============================================================================
// Teacher Vocab Lists
// ============================================================================

export async function fetchTeacherVocabLists(teacherId: string): Promise<VocabListRecord[]> {
  const { data, error } = await supabase
    .from("vocab_lists")
    .select("*")
    .eq("created_by", teacherId)
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => mapVocabListRow(row));
}

export async function fetchSchoolSharedVocabLists(
  schoolId: string | null | undefined,
  excludeTeacherId: string,
): Promise<VocabListRecord[]> {
  if (!schoolId) return [];

  const { data, error } = await supabase
    .from("vocab_lists")
    .select("*, users!vocab_lists_created_by_fkey(name)")
    .eq("school_id", schoolId)
    .eq("is_shared_school", true)
    .neq("created_by", excludeTeacherId)
    .order("updated_at", { ascending: false });

  if (error) {
    // Fallback without join if FK alias differs
    const fallback = await supabase
      .from("vocab_lists")
      .select("*")
      .eq("school_id", schoolId)
      .eq("is_shared_school", true)
      .neq("created_by", excludeTeacherId)
      .order("updated_at", { ascending: false });
    if (fallback.error) throw fallback.error;
    return (fallback.data ?? []).map((row) => mapVocabListRow(row));
  }

  return (data ?? []).map((row) => {
    const authorRecord = (row as unknown as { users?: { name?: string | null } | null }).users;
    return mapVocabListRow(row, authorRecord?.name ?? null);
  });
}

export async function createVocabList(params: {
  teacherId: string;
  schoolId: string | null;
  input: VocabListInput;
  sourceListId?: string | null;
}): Promise<VocabListRecord> {
  const validated = VocabListInputSchema.parse(params.input);

  const { data, error } = await supabase
    .from("vocab_lists")
    .insert({
      created_by: params.teacherId,
      school_id: params.schoolId,
      title: validated.title,
      description: validated.description || null,
      items: validated.items as unknown as Json,
      is_shared_school: validated.is_shared_school,
      source_list_id: params.sourceListId ?? null,
    })
    .select("*")
    .single();

  if (error) throw error;
  return mapVocabListRow(data);
}

export async function updateVocabList(params: {
  listId: string;
  input: VocabListInput;
}): Promise<VocabListRecord> {
  const validated = VocabListInputSchema.parse(params.input);

  const { data, error } = await supabase
    .from("vocab_lists")
    .update({
      title: validated.title,
      description: validated.description || null,
      items: validated.items as unknown as Json,
      is_shared_school: validated.is_shared_school,
    })
    .eq("id", params.listId)
    .select("*")
    .single();

  if (error) throw error;
  return mapVocabListRow(data);
}

export async function deleteVocabList(listId: string): Promise<void> {
  const { error } = await supabase.from("vocab_lists").delete().eq("id", listId);
  if (error) throw error;
}

export async function importSharedVocabList(params: {
  sourceList: VocabListRecord;
  teacherId: string;
  schoolId: string | null;
}): Promise<VocabListRecord> {
  const clonedItems = params.sourceList.items.slice(0, 50).map((item, idx) => ({
    id: `imp-${Date.now().toString(36)}-${idx}`,
    ja: item.ja,
    en: item.en,
  }));

  return createVocabList({
    teacherId: params.teacherId,
    schoolId: params.schoolId,
    sourceListId: params.sourceList.id,
    input: {
      title: params.sourceList.title,
      description: params.sourceList.description ?? "",
      is_shared_school: false,
      items: clonedItems,
    },
  });
}

// ============================================================================
// Teacher Battle Settings & Student Preview
// ============================================================================

export async function fetchTeacherBattleSettings(
  teacherId: string,
): Promise<TeacherBattleSettingsRecord | null> {
  const { data, error } = await supabase
    .from("teacher_battle_settings")
    .select("*")
    .eq("teacher_id", teacherId)
    .maybeSingle();

  if (error) throw error;
  return data ? mapTeacherSettingsRow(data) : null;
}

export async function upsertTeacherBattleSettings(
  teacherId: string,
  input: TeacherBattleSettingsInput,
): Promise<TeacherBattleSettingsRecord> {
  const validated = TeacherBattleSettingsSchema.parse(input);

  const { data, error } = await supabase
    .from("teacher_battle_settings")
    .upsert(
      {
        teacher_id: teacherId,
        active_vocab_list_id: validated.active_vocab_list_id,
        game_mode: validated.game_mode,
        torpedo_travel_seconds: validated.torpedo_travel_seconds,
        ship_health: validated.ship_health,
        defense_option_count: validated.defense_option_count,
      },
      { onConflict: "teacher_id" },
    )
    .select("*")
    .single();

  if (error) throw error;
  void broadcastTeacherBattleSettingsChanged(teacherId);
  return mapTeacherSettingsRow(data);
}

export interface ActiveTeacherBattlePreview {
  listId: string;
  listTitle: string;
  wordCount: number;
  torpedoTravelSeconds: number;
  shipHealth: number;
  defenseOptionCount: number;
}

export async function fetchActiveTeacherBattlePreview(
  teacherId: string | null | undefined,
): Promise<ActiveTeacherBattlePreview | null> {
  if (!teacherId) return null;

  const { data: settings, error: settingsErr } = await supabase
    .from("teacher_battle_settings")
    .select("*")
    .eq("teacher_id", teacherId)
    .maybeSingle();

  if (settingsErr) throw settingsErr;
  if (!settings || !settings.active_vocab_list_id) return null;

  const { data: list, error: listErr } = await supabase
    .from("vocab_lists")
    .select("id, title, item_count")
    .eq("id", settings.active_vocab_list_id)
    .maybeSingle();

  if (listErr) throw listErr;
  if (!list || (list.item_count ?? 0) < 1) return null;

  return {
    listId: list.id,
    listTitle: list.title,
    wordCount: list.item_count ?? 0,
    torpedoTravelSeconds: settings.torpedo_travel_seconds,
    shipHealth: settings.ship_health,
    defenseOptionCount: settings.defense_option_count,
  };
}

// ============================================================================
// Match Lifecycle & Checkpoints
// ============================================================================

export async function createBattleMatch(): Promise<VocabBattleMatchRecord> {
  const { data, error } = await supabase.rpc("create_vocab_battle_match");
  if (error) throw error;
  return mapMatchRow(data);
}

export async function joinBattleMatch(pin: string): Promise<VocabBattleMatchRecord> {
  const { data, error } = await supabase.rpc("join_vocab_battle_match", {
    p_pin: pin.trim().toUpperCase(),
  });
  if (error) throw error;
  return mapMatchRow(data);
}

export async function createBattleRematch(
  previousMatchId: string,
): Promise<VocabBattleMatchRecord> {
  const { data, error } = await supabase.rpc("create_vocab_battle_rematch", {
    p_previous_match_id: previousMatchId,
  });
  if (error) throw error;
  return mapMatchRow(data);
}

export async function fetchBattleMatchById(
  matchId: string,
): Promise<VocabBattleMatchRecord | null> {
  const { data, error } = await supabase
    .from("vocab_battle_matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();

  if (error) throw error;
  return data ? mapMatchRow(data) : null;
}

export async function fetchStudentActiveBattleMatch(
  studentId: string,
): Promise<VocabBattleMatchRecord | null> {
  const cutoffIso = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("vocab_battle_matches")
    .select("*")
    .or(`host_id.eq.${studentId},guest_id.eq.${studentId}`)
    .in("status", ["waiting", "active"])
    .gte("created_at", cutoffIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data ? mapMatchRow(data) : null;
}

export async function cancelBattleMatch(matchId: string): Promise<void> {
  const { error } = await supabase
    .from("vocab_battle_matches")
    .update({ status: "cancelled" })
    .eq("id", matchId)
    .in("status", ["waiting", "active"]);

  if (error) throw error;
}

export async function checkpointBattleMatchState(
  matchId: string,
  liveState: LiveBattleState,
): Promise<void> {
  const { error } = await supabase
    .from("vocab_battle_matches")
    .update({
      live_state: liveState as unknown as Json,
      host_hp_remaining: liveState.hostHp,
      guest_hp_remaining: liveState.guestHp,
      host_shots_fired: liveState.hostShotsFired,
      guest_shots_fired: liveState.guestShotsFired,
      host_intercepts: liveState.hostIntercepts,
      guest_intercepts: liveState.guestIntercepts,
      host_duds: liveState.hostDuds,
      guest_duds: liveState.guestDuds,
      total_turns: liveState.totalTurns,
    })
    .eq("id", matchId)
    .eq("status", "active");

  if (error) {
    console.warn("[VocabBattle] Failed to checkpoint match state:", error.message);
  }
}

export async function completeBattleMatch(params: {
  matchId: string;
  winnerId: string | null;
  liveState: LiveBattleState;
}): Promise<VocabBattleMatchRecord> {
  const { liveState } = params;
  const { data, error } = await supabase.rpc("finalize_vocab_battle_match", {
    p_match_id: params.matchId,
    // Postgres accepts NULL for a Draw; generated RPC args type non-default UUID params as string.
    p_winner_id: params.winnerId as unknown as string,
    p_host_hp: liveState.hostHp,
    p_guest_hp: liveState.guestHp,
    p_host_shots: liveState.hostShotsFired,
    p_guest_shots: liveState.guestShotsFired,
    p_host_intercepts: liveState.hostIntercepts,
    p_guest_intercepts: liveState.guestIntercepts,
    p_host_duds: liveState.hostDuds,
    p_guest_duds: liveState.guestDuds,
    p_total_turns: liveState.totalTurns,
    p_missed_words: liveState.missedWords as unknown as Json,
  });

  if (error) throw error;
  return mapMatchRow(data);
}

// ============================================================================
// Reporting Queries (Teacher Reports & Student Results)
// ============================================================================

export interface TopMissedWordSummary {
  key: string;
  pairId: string;
  jaText: string;
  enText: string;
  vocabListId: string | null;
  missCount: number;
  totalDudAttempts: number;
}

export interface StudentBattleAggregate {
  studentId: string;
  studentName: string;
  matchesPlayed: number;
  wins: number;
  shotsFired: number;
  intercepts: number;
  duds: number;
  missedCount: number;
}

export interface TeacherVocabBattleReport {
  matches: VocabBattleMatchRecord[];
  missedWords: VocabBattleMissedWordRow[];
  topMissedWords: TopMissedWordSummary[];
  studentStats: StudentBattleAggregate[];
  summary: {
    totalMatches: number;
    totalShotsFired: number;
    totalIntercepts: number;
    avgInterceptRatePct: number;
    totalMissedWords: number;
  };
}

export async function fetchTeacherVocabBattleReport(
  teacherId: string,
): Promise<TeacherVocabBattleReport> {
  const [matchesRes, missedRes] = await Promise.all([
    supabase
      .from("vocab_battle_matches")
      .select("*")
      .eq("teacher_id", teacherId)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(200),
    supabase
      .from("vocab_battle_missed_words")
      .select("*")
      .eq("teacher_id", teacherId)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  if (matchesRes.error) throw matchesRes.error;
  if (missedRes.error) throw missedRes.error;

  const matches = (matchesRes.data ?? []).map(mapMatchRow);
  const missedWords = (missedRes.data ?? []).map(mapMissedWordRow);

  const missedMap = new Map<string, TopMissedWordSummary>();
  const studentMissedCounts = new Map<string, number>();

  for (const row of missedWords) {
    studentMissedCounts.set(
      row.defender_id,
      (studentMissedCounts.get(row.defender_id) ?? 0) + 1,
    );
    const key = `${row.vocab_list_id ?? "none"}::${row.ja_text}::${row.en_text}`;
    const existing = missedMap.get(key);
    if (existing) {
      existing.missCount += 1;
      existing.totalDudAttempts += row.dud_attempts;
    } else {
      missedMap.set(key, {
        key,
        pairId: row.pair_id,
        jaText: row.ja_text,
        enText: row.en_text,
        vocabListId: row.vocab_list_id,
        missCount: 1,
        totalDudAttempts: row.dud_attempts,
      });
    }
  }

  const studentMap = new Map<string, StudentBattleAggregate>();
  let totalShotsFired = 0;
  let totalIntercepts = 0;

  const ensureStudent = (studentId: string, studentName: string) => {
    let entry = studentMap.get(studentId);
    if (!entry) {
      entry = {
        studentId,
        studentName: studentName || "Student",
        matchesPlayed: 0,
        wins: 0,
        shotsFired: 0,
        intercepts: 0,
        duds: 0,
        missedCount: studentMissedCounts.get(studentId) ?? 0,
      };
      studentMap.set(studentId, entry);
    }
    return entry;
  };

  for (const m of matches) {
    totalShotsFired += m.host_shots_fired + m.guest_shots_fired;
    totalIntercepts += m.host_intercepts + m.guest_intercepts;

    const hostAgg = ensureStudent(m.host_id, m.host_name);
    hostAgg.matchesPlayed += 1;
    hostAgg.shotsFired += m.host_shots_fired;
    hostAgg.intercepts += m.host_intercepts;
    hostAgg.duds += m.host_duds;
    if (m.winner_id === m.host_id) hostAgg.wins += 1;

    if (m.guest_id) {
      const guestAgg = ensureStudent(m.guest_id, m.guest_name ?? "Student");
      guestAgg.matchesPlayed += 1;
      guestAgg.shotsFired += m.guest_shots_fired;
      guestAgg.intercepts += m.guest_intercepts;
      guestAgg.duds += m.guest_duds;
      if (m.winner_id === m.guest_id) guestAgg.wins += 1;
    }
  }

  const topMissedWords = Array.from(missedMap.values()).sort((a, b) => b.missCount - a.missCount);
  const studentStats = Array.from(studentMap.values()).sort(
    (a, b) => b.matchesPlayed - a.matchesPlayed || b.wins - a.wins,
  );
  const avgInterceptRatePct =
    totalShotsFired > 0 ? Math.round((totalIntercepts / totalShotsFired) * 100) : 0;

  return {
    matches,
    missedWords,
    topMissedWords,
    studentStats,
    summary: {
      totalMatches: matches.length,
      totalShotsFired,
      totalIntercepts,
      avgInterceptRatePct,
      totalMissedWords: missedWords.length,
    },
  };
}

export interface StudentVocabBattleHistory {
  matches: VocabBattleMatchRecord[];
  missedWordsByMatchId: Record<string, MissedWordRecord[] | VocabBattleMissedWordRow[]>;
  missedRowsByMatchId: Record<string, VocabBattleMissedWordRow[]>;
  summary: {
    totalMatches: number;
    wins: number;
    intercepts: number;
    missedCount: number;
  };
}

export async function fetchStudentVocabBattleHistory(
  studentId: string,
): Promise<StudentVocabBattleHistory> {
  const [matchesRes, missedRes] = await Promise.all([
    supabase
      .from("vocab_battle_matches")
      .select("*")
      .or(`host_id.eq.${studentId},guest_id.eq.${studentId}`)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(100),
    supabase
      .from("vocab_battle_missed_words")
      .select("*")
      .or(`defender_id.eq.${studentId},attacker_id.eq.${studentId}`)
      .order("created_at", { ascending: false })
      .limit(300),
  ]);

  if (matchesRes.error) throw matchesRes.error;
  if (missedRes.error) throw missedRes.error;

  const matches = (matchesRes.data ?? []).map(mapMatchRow);
  const missedRows = (missedRes.data ?? []).map(mapMissedWordRow);
  const missedRowsByMatchId: Record<string, VocabBattleMissedWordRow[]> = {};

  for (const row of missedRows) {
    if (!missedRowsByMatchId[row.match_id]) {
      missedRowsByMatchId[row.match_id] = [];
    }
    missedRowsByMatchId[row.match_id].push(row);
  }

  let wins = 0;
  let intercepts = 0;
  for (const m of matches) {
    if (m.winner_id === studentId) wins += 1;
    if (m.host_id === studentId) intercepts += m.host_intercepts;
    else if (m.guest_id === studentId) intercepts += m.guest_intercepts;
  }

  const missedByStudent = missedRows.filter((r) => r.defender_id === studentId).length;

  return {
    matches,
    missedWordsByMatchId: missedRowsByMatchId,
    missedRowsByMatchId,
    summary: {
      totalMatches: matches.length,
      wins,
      intercepts,
      missedCount: missedByStudent,
    },
  };
}
