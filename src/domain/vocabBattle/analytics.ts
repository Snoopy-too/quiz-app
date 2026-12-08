import type {
  MatchmakingTimeframe,
  MissedWordSortKey,
  SortDirection,
  StudentBattleSortKey,
} from "../../schemas/vocabBattle";
import type { VocabBattleMatchRecord, VocabBattleMissedWordRow } from "./types";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface VocabListFilterOption {
  key: string;
  id: string | null;
  title: string;
  matchCount: number;
}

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
  losses: number;
  draws: number;
  winRatePct: number;
  shotsFired: number;
  intercepts: number;
  interceptRatePct: number;
  duds: number;
  missedCount: number;
  avgHpRatio: number;
}

export interface StudentAggregateWithDefenseMisses {
  stats: StudentBattleAggregate;
  defenseMisses: number;
}

export interface VocabBattleSummaryStats {
  totalMatches: number;
  totalShotsFired: number;
  totalIntercepts: number;
  avgInterceptRatePct: number;
  totalMissedWords: number;
}

export interface VocabBattleReportView {
  matches: VocabBattleMatchRecord[];
  missedWords: VocabBattleMissedWordRow[];
  topMissedWords: TopMissedWordSummary[];
  studentStats: StudentBattleAggregate[];
  summary: VocabBattleSummaryStats;
}

export interface StudentPersonalBattleSummary {
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  intercepts: number;
  missedCount: number;
}

/**
 * Resolves a stable grouping key for a match's vocabulary list, preserving
 * matches whose original vocab list was later deleted (`vocab_list_id === null`).
 */
export function getMatchVocabListKey(
  match: Pick<VocabBattleMatchRecord, "vocab_list_id" | "vocab_list_title">,
): string {
  if (match.vocab_list_id && match.vocab_list_id.trim().length > 0) {
    return match.vocab_list_id;
  }
  return `deleted::${match.vocab_list_title}`;
}

/**
 * Extracts distinct vocabulary list filter options in first-seen order
 * (most recently played first when matches are sorted descending).
 */
export function extractVocabListOptions(
  matches: readonly VocabBattleMatchRecord[],
): VocabListFilterOption[] {
  const seen = new Map<string, VocabListFilterOption>();
  for (const m of matches) {
    const key = getMatchVocabListKey(m);
    const existing = seen.get(key);
    if (existing) {
      existing.matchCount += 1;
    } else {
      seen.set(key, {
        key,
        id: m.vocab_list_id,
        title: m.vocab_list_title,
        matchCount: 1,
      });
    }
  }
  return Array.from(seen.values());
}

/** Filters matches by vocabulary list key (`"all"` returns all matches). */
export function filterMatchesByVocabList(
  matches: readonly VocabBattleMatchRecord[],
  listKey: string,
): VocabBattleMatchRecord[] {
  if (!listKey || listKey === "all") {
    return [...matches];
  }
  return matches.filter((m) => getMatchVocabListKey(m) === listKey);
}

/** Filters matches to the requested recency timeframe relative to `now`. */
export function filterMatchesByTimeframe(
  matches: readonly VocabBattleMatchRecord[],
  timeframe: MatchmakingTimeframe,
  now: Date = new Date(),
): VocabBattleMatchRecord[] {
  if (timeframe === "all") {
    return [...matches];
  }

  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const cutoff7d = now.getTime() - 7 * MS_PER_DAY;
  const cutoff30d = now.getTime() - 30 * MS_PER_DAY;

  return matches.filter((m) => {
    const rawDate = m.completed_at ?? m.created_at;
    const ts = Date.parse(rawDate);
    if (!Number.isFinite(ts)) return false;

    if (timeframe === "today") {
      return ts >= startOfDay && ts < endOfDay;
    }
    if (timeframe === "7d") {
      return ts >= cutoff7d;
    }
    return ts >= cutoff30d;
  });
}

interface MutableStudentAccumulator {
  studentId: string;
  studentName: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  shotsFired: number;
  intercepts: number;
  duds: number;
  missedCount: number;
  hpRatioSum: number;
  damageTakenSum: number;
}

/**
 * Aggregates per-student battle stats and defense misses across a slice of matches
 * and their matching missed-word rows.
 */
export function aggregateStudentBattleDetails(
  matches: readonly VocabBattleMatchRecord[],
  missedWords: readonly VocabBattleMissedWordRow[],
): StudentAggregateWithDefenseMisses[] {
  const matchIdSet = new Set(matches.map((m) => m.id));
  const studentMissedCounts = new Map<string, number>();

  for (const row of missedWords) {
    if (!matchIdSet.has(row.match_id)) continue;
    studentMissedCounts.set(
      row.defender_id,
      (studentMissedCounts.get(row.defender_id) ?? 0) + 1,
    );
  }

  const studentMap = new Map<string, MutableStudentAccumulator>();

  const ensureStudent = (studentId: string, studentName: string): MutableStudentAccumulator => {
    let entry = studentMap.get(studentId);
    if (!entry) {
      entry = {
        studentId,
        studentName: studentName || "Student",
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        shotsFired: 0,
        intercepts: 0,
        duds: 0,
        missedCount: studentMissedCounts.get(studentId) ?? 0,
        hpRatioSum: 0,
        damageTakenSum: 0,
      };
      studentMap.set(studentId, entry);
    } else if ((!entry.studentName || entry.studentName === "Student") && studentName) {
      entry.studentName = studentName;
    }
    return entry;
  };

  const recordParticipant = (params: {
    studentId: string;
    studentName: string;
    winnerId: string | null;
    isDraw: boolean;
    shotsFired: number;
    intercepts: number;
    duds: number;
    hpRemaining: number | null;
    shipHealth: number;
  }) => {
    const acc = ensureStudent(params.studentId, params.studentName);
    acc.matchesPlayed += 1;
    if (params.winnerId === params.studentId) {
      acc.wins += 1;
    } else if (!params.isDraw) {
      acc.losses += 1;
    } else {
      acc.draws += 1;
    }

    acc.shotsFired += params.shotsFired;
    acc.intercepts += params.intercepts;
    acc.duds += params.duds;

    const effectiveHp = params.hpRemaining ?? params.shipHealth * 0.5;
    const hpRatio = Math.min(1, Math.max(0, effectiveHp / params.shipHealth));
    acc.hpRatioSum += hpRatio;
    if (params.hpRemaining !== null) {
      acc.damageTakenSum += Math.max(0, params.shipHealth - params.hpRemaining);
    }
  };

  for (const m of matches) {
    const isDraw = m.winner_id === null;
    const shipHealth = Math.max(1, m.settings_snapshot.shipHealth || 5);

    recordParticipant({
      studentId: m.host_id,
      studentName: m.host_name,
      winnerId: m.winner_id,
      isDraw,
      shotsFired: m.host_shots_fired,
      intercepts: m.host_intercepts,
      duds: m.host_duds,
      hpRemaining: m.host_hp_remaining,
      shipHealth,
    });

    if (m.guest_id) {
      recordParticipant({
        studentId: m.guest_id,
        studentName: m.guest_name ?? "Student",
        winnerId: m.winner_id,
        isDraw,
        shotsFired: m.guest_shots_fired,
        intercepts: m.guest_intercepts,
        duds: m.guest_duds,
        hpRemaining: m.guest_hp_remaining,
        shipHealth,
      });
    }
  }

  return Array.from(studentMap.values()).map((acc) => {
    const defenseMisses = Math.max(acc.missedCount, acc.damageTakenSum);
    const defenseAttempts = acc.intercepts + defenseMisses;
    const interceptRatePct =
      defenseAttempts > 0 ? Math.round((acc.intercepts / defenseAttempts) * 100) : 0;
    const winRatePct =
      acc.matchesPlayed > 0 ? Math.round((acc.wins / acc.matchesPlayed) * 100) : 0;
    const avgHpRatio = acc.matchesPlayed > 0 ? acc.hpRatioSum / acc.matchesPlayed : 0;

    return {
      stats: {
        studentId: acc.studentId,
        studentName: acc.studentName,
        matchesPlayed: acc.matchesPlayed,
        wins: acc.wins,
        losses: acc.losses,
        draws: acc.draws,
        winRatePct,
        shotsFired: acc.shotsFired,
        intercepts: acc.intercepts,
        interceptRatePct,
        duds: acc.duds,
        missedCount: acc.missedCount,
        avgHpRatio,
      },
      defenseMisses,
    };
  });
}

/**
 * Builds the complete teacher report view for all matches or a single vocab list,
 * scoping KPIs, missed words, student records, and recent matches consistently.
 */
export function buildVocabBattleReportView(
  matches: readonly VocabBattleMatchRecord[],
  missedWords: readonly VocabBattleMissedWordRow[],
  listKey: string = "all",
): VocabBattleReportView {
  const filteredMatches = filterMatchesByVocabList(matches, listKey);
  const matchIdSet = new Set(filteredMatches.map((m) => m.id));
  const filteredMissedWords = missedWords.filter((row) => matchIdSet.has(row.match_id));

  const missedMap = new Map<string, TopMissedWordSummary>();
  for (const row of filteredMissedWords) {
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

  let totalShotsFired = 0;
  let totalIntercepts = 0;
  for (const m of filteredMatches) {
    totalShotsFired += m.host_shots_fired + m.guest_shots_fired;
    totalIntercepts += m.host_intercepts + m.guest_intercepts;
  }

  const topMissedWords = Array.from(missedMap.values()).sort(
    (a, b) =>
      b.missCount - a.missCount ||
      b.totalDudAttempts - a.totalDudAttempts ||
      a.jaText.localeCompare(b.jaText),
  );

  const studentStats = aggregateStudentBattleDetails(filteredMatches, filteredMissedWords)
    .map((entry) => entry.stats)
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        b.winRatePct - a.winRatePct ||
        b.matchesPlayed - a.matchesPlayed ||
        a.studentName.localeCompare(b.studentName),
    );

  const avgInterceptRatePct =
    totalShotsFired > 0 ? Math.round((totalIntercepts / totalShotsFired) * 100) : 0;

  return {
    matches: filteredMatches,
    missedWords: filteredMissedWords,
    topMissedWords,
    studentStats,
    summary: {
      totalMatches: filteredMatches.length,
      totalShotsFired,
      totalIntercepts,
      avgInterceptRatePct,
      totalMissedWords: filteredMissedWords.length,
    },
  };
}

/** Sorts student battle performance rows without mutating the input array. */
export function sortStudentBattleStats(
  stats: readonly StudentBattleAggregate[],
  key: StudentBattleSortKey,
  direction: SortDirection,
): StudentBattleAggregate[] {
  const dir = direction === "asc" ? 1 : -1;
  return [...stats].sort((a, b) => {
    let primary = 0;
    if (key === "studentName") {
      primary = a.studentName.localeCompare(b.studentName) * dir;
    } else {
      primary = (a[key] - b[key]) * dir;
    }
    if (primary !== 0) return primary;

    return (
      b.wins - a.wins ||
      a.losses - b.losses ||
      a.studentName.localeCompare(b.studentName) ||
      a.studentId.localeCompare(b.studentId)
    );
  });
}

/** Sorts missed vocabulary words without mutating the input array. */
export function sortTopMissedWords(
  words: readonly TopMissedWordSummary[],
  key: MissedWordSortKey,
  direction: SortDirection,
): TopMissedWordSummary[] {
  const dir = direction === "asc" ? 1 : -1;
  return [...words].sort((a, b) => {
    let primary = 0;
    if (key === "jaText" || key === "enText") {
      primary = a[key].localeCompare(b[key]) * dir;
    } else {
      primary = (a[key] - b[key]) * dir;
    }
    if (primary !== 0) return primary;

    return (
      b.missCount - a.missCount ||
      b.totalDudAttempts - a.totalDudAttempts ||
      a.jaText.localeCompare(b.jaText)
    );
  });
}

/** Computes a single student's summary counts including wins, losses, and draws. */
export function computeStudentBattleSummary(
  matches: readonly VocabBattleMatchRecord[],
  missedRows: readonly VocabBattleMissedWordRow[],
  studentId: string,
): StudentPersonalBattleSummary {
  let totalMatches = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let intercepts = 0;

  for (const m of matches) {
    const isHost = m.host_id === studentId;
    const isGuest = m.guest_id === studentId;
    if (!isHost && !isGuest) continue;

    totalMatches += 1;
    if (m.winner_id === studentId) {
      wins += 1;
    } else if (m.winner_id === null) {
      draws += 1;
    } else {
      losses += 1;
    }

    if (isHost) {
      intercepts += m.host_intercepts;
    } else {
      intercepts += m.guest_intercepts;
    }
  }

  const missedCount = missedRows.filter((r) => r.defender_id === studentId).length;

  return {
    totalMatches,
    wins,
    losses,
    draws,
    intercepts,
    missedCount,
  };
}
