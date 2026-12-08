import { describe, it, expect } from "vitest";
import {
  buildVocabBattleReportView,
  computeStudentBattleSummary,
  extractVocabListOptions,
  filterMatchesByTimeframe,
  getMatchVocabListKey,
  sortStudentBattleStats,
  sortTopMissedWords,
} from "../domain/vocabBattle/analytics";
import type {
  VocabBattleMatchRecord,
  VocabBattleMissedWordRow,
} from "../domain/vocabBattle/types";

function makeMatch(overrides: Partial<VocabBattleMatchRecord> = {}): VocabBattleMatchRecord {
  return {
    id: "m-1",
    pin: "ABCD",
    teacher_id: "teacher-1",
    school_id: "school-1",
    vocab_list_id: "list-1",
    vocab_list_title: "Chapter 4 Organs",
    game_mode: "battleship",
    host_id: "stu-a",
    host_name: "Alice",
    guest_id: "stu-b",
    guest_name: "Bob",
    status: "completed",
    settings_snapshot: {
      torpedoTravelSeconds: 12,
      shipHealth: 5,
      defenseOptionCount: 12,
      items: [{ id: "p-1", ja: "肝炎", en: "hepatitis" }],
    },
    live_state: null,
    winner_id: "stu-a",
    host_hp_remaining: 4,
    guest_hp_remaining: 0,
    host_shots_fired: 10,
    guest_shots_fired: 8,
    host_intercepts: 7,
    guest_intercepts: 3,
    host_duds: 1,
    guest_duds: 4,
    total_turns: 18,
    rematch_of_id: null,
    created_at: "2026-12-08T10:00:00.000Z",
    started_at: "2026-12-08T10:01:00.000Z",
    completed_at: "2026-12-08T10:05:00.000Z",
    ...overrides,
  };
}

function makeMissedWord(
  overrides: Partial<VocabBattleMissedWordRow> = {},
): VocabBattleMissedWordRow {
  return {
    id: "mw-1",
    match_id: "m-1",
    teacher_id: "teacher-1",
    vocab_list_id: "list-1",
    defender_id: "stu-b",
    attacker_id: "stu-a",
    pair_id: "p-1",
    ja_text: "肝炎",
    en_text: "hepatitis",
    dud_attempts: 2,
    created_at: "2026-12-08T10:04:00.000Z",
    ...overrides,
  };
}

describe("vocabBattle analytics", () => {
  it("computes wins, losses, draws, winRatePct, interceptRatePct, and scopes by vocab list", () => {
    const matches: VocabBattleMatchRecord[] = [
      // List 1: Alice beats Bob
      makeMatch({
        id: "m-1",
        vocab_list_id: "list-1",
        vocab_list_title: "Organs",
        host_id: "stu-a",
        host_name: "Alice",
        guest_id: "stu-b",
        guest_name: "Bob",
        winner_id: "stu-a",
        host_hp_remaining: 4,
        guest_hp_remaining: 0,
        host_shots_fired: 10,
        guest_shots_fired: 8,
        host_intercepts: 7,
        guest_intercepts: 5,
        host_duds: 0,
        guest_duds: 3,
      }),
      // List 1: Draw between Alice and Carol
      makeMatch({
        id: "m-2",
        vocab_list_id: "list-1",
        vocab_list_title: "Organs",
        host_id: "stu-a",
        host_name: "Alice",
        guest_id: "stu-c",
        guest_name: "Carol",
        winner_id: null,
        host_hp_remaining: 3,
        guest_hp_remaining: 3,
        host_shots_fired: 6,
        guest_shots_fired: 6,
        host_intercepts: 4,
        guest_intercepts: 4,
        host_duds: 1,
        guest_duds: 1,
      }),
      // Deleted list (vocab_list_id = null): Bob beats Carol
      makeMatch({
        id: "m-3",
        vocab_list_id: null,
        vocab_list_title: "Archived List",
        host_id: "stu-b",
        host_name: "Bob",
        guest_id: "stu-c",
        guest_name: "Carol",
        winner_id: "stu-b",
        host_hp_remaining: 5,
        guest_hp_remaining: 0,
        host_shots_fired: 7,
        guest_shots_fired: 5,
        host_intercepts: 5,
        guest_intercepts: 2,
      }),
    ];

    const missedWords: VocabBattleMissedWordRow[] = [
      makeMissedWord({ id: "mw-1", match_id: "m-1", defender_id: "stu-b", ja_text: "肝炎", en_text: "hepatitis", dud_attempts: 2 }),
      makeMissedWord({ id: "mw-2", match_id: "m-1", defender_id: "stu-a", ja_text: "肺炎", en_text: "pneumonia", dud_attempts: 1 }),
      makeMissedWord({ id: "mw-3", match_id: "m-2", defender_id: "stu-c", ja_text: "肝炎", en_text: "hepatitis", dud_attempts: 3 }),
      makeMissedWord({
        id: "mw-4",
        match_id: "m-3",
        vocab_list_id: null,
        defender_id: "stu-c",
        ja_text: "胃潰瘍",
        en_text: "gastric ulcer",
        dud_attempts: 4,
      }),
    ];

    const options = extractVocabListOptions(matches);
    expect(options).toEqual([
      { key: "list-1", id: "list-1", title: "Organs", matchCount: 2 },
      { key: "deleted::Archived List", id: null, title: "Archived List", matchCount: 1 },
    ]);
    expect(getMatchVocabListKey(matches[2])).toBe("deleted::Archived List");

    const allView = buildVocabBattleReportView(matches, missedWords, "all");
    expect(allView.summary.totalMatches).toBe(3);
    expect(allView.summary.totalMissedWords).toBe(4);
    expect(allView.summary.totalShotsFired).toBe(42);
    expect(allView.summary.totalIntercepts).toBe(27);

    for (const st of allView.studentStats) {
      expect(st.wins + st.losses + st.draws).toBe(st.matchesPlayed);
    }

    const aliceAll = allView.studentStats.find((s) => s.studentId === "stu-a")!;
    expect(aliceAll).toMatchObject({
      matchesPlayed: 2,
      wins: 1,
      losses: 0,
      draws: 1,
      winRatePct: 50,
      intercepts: 11,
      missedCount: 1,
    });
    // Alice lost 1 HP in m-1 and 2 HP in m-2 (3 defense misses, 11 intercepts -> 11/14 = 79%)
    expect(aliceAll.interceptRatePct).toBe(79);

    // Filter to List 1 only: Carol's loss and missed word in m-3 must be excluded
    const list1View = buildVocabBattleReportView(matches, missedWords, "list-1");
    expect(list1View.summary).toMatchObject({
      totalMatches: 2,
      totalShotsFired: 30,
      totalIntercepts: 20,
      totalMissedWords: 3,
    });
    expect(list1View.topMissedWords.map((w) => w.jaText)).toEqual(["肝炎", "肺炎"]);
    expect(list1View.topMissedWords[0]).toMatchObject({ missCount: 2, totalDudAttempts: 5 });

    const bobList1 = list1View.studentStats.find((s) => s.studentId === "stu-b")!;
    expect(bobList1).toMatchObject({
      matchesPlayed: 1,
      wins: 0,
      losses: 1,
      draws: 0,
      winRatePct: 0,
      missedCount: 1,
    });

    // Filter to deleted list using its synthetic key
    const deletedView = buildVocabBattleReportView(matches, missedWords, "deleted::Archived List");
    expect(deletedView.summary.totalMatches).toBe(1);
    expect(deletedView.summary.totalMissedWords).toBe(1);
    expect(deletedView.topMissedWords[0].jaText).toBe("胃潰瘍");
  });

  it("sorts student battle stats ascending and descending across every column without mutating input", () => {
    const matches: VocabBattleMatchRecord[] = [
      makeMatch({
        id: "m-1",
        host_id: "stu-z",
        host_name: "Zoe",
        guest_id: "stu-a",
        guest_name: "Amy",
        winner_id: "stu-z",
        host_intercepts: 12,
        guest_intercepts: 4,
        host_duds: 3,
        guest_duds: 1,
      }),
      makeMatch({
        id: "m-2",
        host_id: "stu-z",
        host_name: "Zoe",
        guest_id: "stu-m",
        guest_name: "Mia",
        winner_id: null,
        host_intercepts: 8,
        guest_intercepts: 9,
        host_duds: 2,
        guest_duds: 0,
      }),
      makeMatch({
        id: "m-3",
        host_id: "stu-a",
        host_name: "Amy",
        guest_id: "stu-m",
        guest_name: "Mia",
        winner_id: "stu-a",
        host_intercepts: 10,
        guest_intercepts: 5,
        host_duds: 0,
        guest_duds: 4,
      }),
    ];
    const missed: VocabBattleMissedWordRow[] = [
      makeMissedWord({ id: "mw-1", match_id: "m-1", defender_id: "stu-a" }),
      makeMissedWord({ id: "mw-2", match_id: "m-3", defender_id: "stu-m" }),
      makeMissedWord({ id: "mw-3", match_id: "m-3", defender_id: "stu-m" }),
    ];

    const { studentStats } = buildVocabBattleReportView(matches, missed, "all");
    const snapshot = studentStats.map((s) => s.studentId);

    expect(sortStudentBattleStats(studentStats, "studentName", "asc").map((s) => s.studentName)).toEqual([
      "Amy",
      "Mia",
      "Zoe",
    ]);
    expect(sortStudentBattleStats(studentStats, "studentName", "desc").map((s) => s.studentName)).toEqual([
      "Zoe",
      "Mia",
      "Amy",
    ]);
    expect(sortStudentBattleStats(studentStats, "losses", "desc")[0].studentName).toBe("Amy"); // 1 loss (tie break: Mia also 1, Zoe 0)
    expect(sortStudentBattleStats(studentStats, "losses", "asc")[0].studentName).toBe("Zoe"); // 0 losses
    expect(sortStudentBattleStats(studentStats, "draws", "desc").slice(0, 2).map((s) => s.draws)).toEqual([1, 1]);
    expect(sortStudentBattleStats(studentStats, "wins", "asc")[0].studentName).toBe("Mia"); // 0 wins
    expect(sortStudentBattleStats(studentStats, "winRatePct", "desc").map((s) => s.winRatePct)).toEqual([
      50, 50, 0,
    ]);
    expect(sortStudentBattleStats(studentStats, "intercepts", "desc").map((s) => s.intercepts)).toEqual([
      20, 14, 14,
    ]);
    expect(sortStudentBattleStats(studentStats, "duds", "desc").map((s) => s.studentName)).toEqual([
      "Zoe",
      "Mia",
      "Amy",
    ]);
    expect(sortStudentBattleStats(studentStats, "missedCount", "desc").map((s) => s.missedCount)).toEqual([
      2, 1, 0,
    ]);
    expect(sortStudentBattleStats(studentStats, "matchesPlayed", "asc")).toHaveLength(3);

    // Input array untouched
    expect(studentStats.map((s) => s.studentId)).toEqual(snapshot);
  });

  it("sorts missed vocabulary words across Japanese, English, misses, and dud taps", () => {
    const matches = [makeMatch({ id: "m-1" })];
    const missed: VocabBattleMissedWordRow[] = [
      makeMissedWord({ id: "1", match_id: "m-1", ja_text: "虫垂炎", en_text: "appendicitis", dud_attempts: 5 }),
      makeMissedWord({ id: "2", match_id: "m-1", ja_text: "肝炎", en_text: "hepatitis", dud_attempts: 1 }),
      makeMissedWord({ id: "3", match_id: "m-1", ja_text: "肝炎", en_text: "hepatitis", dud_attempts: 2 }),
      makeMissedWord({ id: "4", match_id: "m-1", ja_text: "肺炎", en_text: "pneumonia", dud_attempts: 9 }),
    ];

    const { topMissedWords } = buildVocabBattleReportView(matches, missed, "all");

    expect(sortTopMissedWords(topMissedWords, "missCount", "desc").map((w) => w.enText)).toEqual([
      "hepatitis",
      "pneumonia",
      "appendicitis",
    ]);
    expect(sortTopMissedWords(topMissedWords, "missCount", "asc")[0].missCount).toBe(1);
    expect(sortTopMissedWords(topMissedWords, "totalDudAttempts", "desc")[0].enText).toBe("pneumonia");
    expect(sortTopMissedWords(topMissedWords, "enText", "asc").map((w) => w.enText)).toEqual([
      "appendicitis",
      "hepatitis",
      "pneumonia",
    ]);
    expect(sortTopMissedWords(topMissedWords, "jaText", "desc").map((w) => w.jaText)).toEqual([
      "虫垂炎",
      "肺炎",
      "肝炎",
    ]);
  });

  it("filters matches by timeframe and computes individual student summary", () => {
    const now = new Date(2026, 11, 9, 15, 0, 0);
    const matches: VocabBattleMatchRecord[] = [
      makeMatch({ id: "today", completed_at: new Date(2026, 11, 9, 9, 0, 0).toISOString(), winner_id: "stu-a" }),
      makeMatch({ id: "three-days", completed_at: new Date(2026, 11, 6, 12, 0, 0).toISOString(), winner_id: "stu-b" }),
      makeMatch({ id: "twenty-days", completed_at: new Date(2026, 10, 19, 12, 0, 0).toISOString(), winner_id: null }),
      makeMatch({ id: "old", completed_at: new Date(2026, 9, 1, 12, 0, 0).toISOString(), winner_id: "stu-a" }),
    ];

    expect(filterMatchesByTimeframe(matches, "all", now).map((m) => m.id)).toEqual([
      "today",
      "three-days",
      "twenty-days",
      "old",
    ]);
    expect(filterMatchesByTimeframe(matches, "today", now).map((m) => m.id)).toEqual(["today"]);
    expect(filterMatchesByTimeframe(matches, "7d", now).map((m) => m.id)).toEqual([
      "today",
      "three-days",
    ]);
    expect(filterMatchesByTimeframe(matches, "30d", now).map((m) => m.id)).toEqual([
      "today",
      "three-days",
      "twenty-days",
    ]);

    const missedRows = [
      makeMissedWord({ id: "mw-1", match_id: "today", defender_id: "stu-a" }),
      makeMissedWord({ id: "mw-2", match_id: "three-days", defender_id: "stu-b" }),
    ];

    const summary = computeStudentBattleSummary(matches, missedRows, "stu-a");
    expect(summary).toEqual({
      totalMatches: 4,
      wins: 2,
      losses: 1,
      draws: 1,
      intercepts: 28,
      missedCount: 1,
    });
  });
});
