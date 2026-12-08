import { describe, it, expect } from "vitest";
import {
  computeStudentPerformanceRatings,
  formatMatchupsAsText,
  recommendBalancedMatchups,
} from "../domain/vocabBattle/matchmaking";
import type {
  VocabBattleMatchRecord,
  VocabBattleMissedWordRow,
} from "../domain/vocabBattle/types";

let matchSeq = 0;

function makeMatch(params: {
  hostId: string;
  hostName: string;
  guestId: string;
  guestName: string;
  winnerId: string | null;
  hostHp?: number;
  guestHp?: number;
  hostIntercepts?: number;
  guestIntercepts?: number;
  shipHealth?: number;
  vocabListId?: string | null;
  vocabListTitle?: string;
  completedAt?: string;
}): VocabBattleMatchRecord {
  matchSeq += 1;
  return {
    id: `match-${matchSeq}`,
    pin: "ABCD",
    teacher_id: "teacher-1",
    school_id: "school-1",
    vocab_list_id: params.vocabListId ?? "list-1",
    vocab_list_title: params.vocabListTitle ?? "Organs",
    game_mode: "battleship",
    host_id: params.hostId,
    host_name: params.hostName,
    guest_id: params.guestId,
    guest_name: params.guestName,
    status: "completed",
    settings_snapshot: {
      torpedoTravelSeconds: 12,
      shipHealth: params.shipHealth ?? 5,
      defenseOptionCount: 12,
      items: [{ id: "p-1", ja: "心臓", en: "heart" }],
    },
    live_state: null,
    winner_id: params.winnerId,
    host_hp_remaining: params.hostHp ?? 3,
    guest_hp_remaining: params.guestHp ?? 2,
    host_shots_fired: 10,
    guest_shots_fired: 10,
    host_intercepts: params.hostIntercepts ?? 8,
    guest_intercepts: params.guestIntercepts ?? 8,
    host_duds: 0,
    guest_duds: 0,
    total_turns: 20,
    rematch_of_id: null,
    created_at: params.completedAt ?? "2026-12-08T10:00:00.000Z",
    started_at: params.completedAt ?? "2026-12-08T10:01:00.000Z",
    completed_at: params.completedAt ?? "2026-12-08T10:05:00.000Z",
  };
}

function makeMissed(
  matchId: string,
  defenderId: string,
  attackerId: string,
  count: number,
  vocabListId = "list-1",
): VocabBattleMissedWordRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `${matchId}-${defenderId}-${idx}`,
    match_id: matchId,
    teacher_id: "teacher-1",
    vocab_list_id: vocabListId,
    defender_id: defenderId,
    attacker_id: attackerId,
    pair_id: `p-${idx + 1}`,
    ja_text: `語${idx}`,
    en_text: `word-${idx}`,
    dud_attempts: 1,
    created_at: "2026-12-08T10:03:00.000Z",
  }));
}

describe("vocabBattle matchmaking", () => {
  it("ranks a strong student with high defense above a weak student with inflated wins", () => {
    // StrongA goes 1-2 vs EliteB but intercepts ~90% with high surviving HP
    const m1 = makeMatch({
      hostId: "strong-a",
      hostName: "StrongA",
      guestId: "elite-b",
      guestName: "EliteB",
      winnerId: "elite-b",
      hostHp: 3,
      guestHp: 4,
      hostIntercepts: 18,
      guestIntercepts: 20,
      completedAt: "2026-12-08T10:00:00.000Z",
    });
    const m2 = makeMatch({
      hostId: "strong-a",
      hostName: "StrongA",
      guestId: "elite-b",
      guestName: "EliteB",
      winnerId: "elite-b",
      hostHp: 4,
      guestHp: 5,
      hostIntercepts: 19,
      guestIntercepts: 22,
      completedAt: "2026-12-08T10:10:00.000Z",
    });
    const m3 = makeMatch({
      hostId: "strong-a",
      hostName: "StrongA",
      guestId: "elite-b",
      guestName: "EliteB",
      winnerId: "strong-a",
      hostHp: 4,
      guestHp: 2,
      hostIntercepts: 17,
      guestIntercepts: 15,
      completedAt: "2026-12-08T10:20:00.000Z",
    });

    // WeakC goes 2-1 vs WeakD but only intercepts ~50% with low HP
    const m4 = makeMatch({
      hostId: "weak-c",
      hostName: "WeakC",
      guestId: "weak-d",
      guestName: "WeakD",
      winnerId: "weak-c",
      hostHp: 1,
      guestHp: 0,
      hostIntercepts: 5,
      guestIntercepts: 4,
      completedAt: "2026-12-08T10:00:00.000Z",
    });
    const m5 = makeMatch({
      hostId: "weak-c",
      hostName: "WeakC",
      guestId: "weak-d",
      guestName: "WeakD",
      winnerId: "weak-c",
      hostHp: 1,
      guestHp: 0,
      hostIntercepts: 5,
      guestIntercepts: 3,
      completedAt: "2026-12-08T10:10:00.000Z",
    });
    const m6 = makeMatch({
      hostId: "weak-c",
      hostName: "WeakC",
      guestId: "weak-d",
      guestName: "WeakD",
      winnerId: "weak-d",
      hostHp: 0,
      guestHp: 1,
      hostIntercepts: 4,
      guestIntercepts: 6,
      completedAt: "2026-12-08T10:20:00.000Z",
    });

    const matches = [m1, m2, m3, m4, m5, m6];
    const missed = [
      ...makeMissed(m1.id, "strong-a", "elite-b", 2),
      ...makeMissed(m2.id, "strong-a", "elite-b", 1),
      ...makeMissed(m3.id, "elite-b", "strong-a", 3),
      ...makeMissed(m4.id, "weak-c", "weak-d", 4),
      ...makeMissed(m4.id, "weak-d", "weak-c", 5),
      ...makeMissed(m5.id, "weak-c", "weak-d", 4),
      ...makeMissed(m5.id, "weak-d", "weak-c", 5),
      ...makeMissed(m6.id, "weak-c", "weak-d", 5),
      ...makeMissed(m6.id, "weak-d", "weak-c", 4),
    ];

    const { profiles } = computeStudentPerformanceRatings(matches, missed);
    const strongA = profiles.find((p) => p.studentId === "strong-a")!;
    const weakC = profiles.find((p) => p.studentId === "weak-c")!;

    expect(strongA.skillScore).toBeGreaterThan(weakC.skillScore);
  });

  it("breaks up repeat seat-neighbor mismatch pairings and balances peers by skill", () => {
    // Desk pair 1: Strong1 repeatedly crushes Weak1 (3 times)
    // Desk pair 2: Strong2 repeatedly crushes Weak2 (3 times)
    const matches: VocabBattleMatchRecord[] = [];
    const missed: VocabBattleMissedWordRow[] = [];

    for (let r = 0; r < 3; r++) {
      const m1 = makeMatch({
        hostId: "strong-1",
        hostName: "Strong1",
        guestId: "weak-1",
        guestName: "Weak1",
        winnerId: "strong-1",
        hostHp: 5,
        guestHp: 0,
        hostIntercepts: 14,
        guestIntercepts: 3,
        completedAt: `2026-12-08T10:0${r}:00.000Z`,
      });
      const m2 = makeMatch({
        hostId: "strong-2",
        hostName: "Strong2",
        guestId: "weak-2",
        guestName: "Weak2",
        winnerId: "strong-2",
        hostHp: 5,
        guestHp: 0,
        hostIntercepts: 14,
        guestIntercepts: 3,
        completedAt: `2026-12-08T10:0${r}:00.000Z`,
      });
      matches.push(m1, m2);
      missed.push(
        ...makeMissed(m1.id, "weak-1", "strong-1", 5),
        ...makeMissed(m2.id, "weak-2", "strong-2", 5),
      );
    }

    const rec = recommendBalancedMatchups({
      matches,
      missedWords: missed,
      options: { avoidRepeats: true },
    });

    expect(rec.pairs).toHaveLength(2);
    const pairIds = rec.pairs.map((p) =>
      [p.studentA.studentId, p.studentB.studentId].sort().join("::"),
    );
    expect(pairIds).toContain("strong-1::strong-2");
    expect(pairIds).toContain("weak-1::weak-2");
    expect(rec.summary.freshPairCount).toBe(2);
    expect(rec.summary.avgSkillGap).toBe(0);
  });

  it("respects avoidRepeats toggle when two equal-skill partners have played recently", () => {
    // 4 equal-tier students: A played B twice, C played D twice
    const m1 = makeMatch({
      hostId: "stu-a",
      hostName: "Alice",
      guestId: "stu-b",
      guestName: "Bob",
      winnerId: "stu-a",
      hostHp: 3,
      guestHp: 2,
      hostIntercepts: 10,
      guestIntercepts: 10,
      completedAt: "2026-12-08T10:00:00.000Z",
    });
    const m2 = makeMatch({
      hostId: "stu-c",
      hostName: "Carol",
      guestId: "stu-d",
      guestName: "Dave",
      winnerId: "stu-c",
      hostHp: 3,
      guestHp: 2,
      hostIntercepts: 10,
      guestIntercepts: 10,
      completedAt: "2026-12-08T10:00:00.000Z",
    });

    const withAvoid = recommendBalancedMatchups({
      matches: [m1, m2],
      missedWords: [],
      options: { avoidRepeats: true },
    });
    expect(withAvoid.summary.freshPairCount).toBe(2);
    expect(withAvoid.pairs.every((p) => p.priorMeetings === 0)).toBe(true);

    const withoutAvoid = recommendBalancedMatchups({
      matches: [m1, m2],
      missedWords: [],
      options: { avoidRepeats: false },
    });
    // Without repeat penalty, Alice and Carol (both 1-0 winners) have 0 skill gap and pair together;
    // Bob and Dave (both 0-1) pair together too!
    expect(withoutAvoid.pairs).toHaveLength(2);
    expect(withoutAvoid.summary.avgSkillGap).toBe(0);
  });

  it("handles odd student counts with a 3-player rotation suggestion and formats plain text", () => {
    const matches = [
      makeMatch({
        hostId: "s1",
        hostName: "S1",
        guestId: "s2",
        guestName: "S2",
        winnerId: "s1",
        hostHp: 5,
        guestHp: 0,
        hostIntercepts: 15,
        guestIntercepts: 10,
      }),
      makeMatch({
        hostId: "s3",
        hostName: "S3",
        guestId: "s4",
        guestName: "S4",
        winnerId: "s3",
        hostHp: 4,
        guestHp: 1,
        hostIntercepts: 11,
        guestIntercepts: 8,
      }),
      makeMatch({
        hostId: "s5",
        hostName: "S5",
        guestId: "s2",
        guestName: "S2",
        winnerId: "s2",
        hostHp: 1,
        guestHp: 3,
        hostIntercepts: 4,
        guestIntercepts: 11,
      }),
    ];

    const rec = recommendBalancedMatchups({ matches, missedWords: [] });
    expect(rec.profiles).toHaveLength(5);
    expect(rec.pairs).toHaveLength(2);
    expect(rec.unpairedStudent).not.toBeNull();
    expect(rec.suggestedTrioPairNumber).toBeGreaterThanOrEqual(1);
    expect(rec.suggestedTrioPairNumber).toBeLessThanOrEqual(2);

    const usedIds = new Set<string>();
    for (const p of rec.pairs) {
      expect(p.studentA.studentId).not.toBe(p.studentB.studentId);
      usedIds.add(p.studentA.studentId);
      usedIds.add(p.studentB.studentId);
    }
    usedIds.add(rec.unpairedStudent!.studentId);
    expect(usedIds.size).toBe(5);

    const text = formatMatchupsAsText(rec, "Vocab Battle Matchups — Organs");
    expect(text).toContain("Vocab Battle Matchups — Organs");
    expect(text).toContain("1.");
    expect(text).toContain("2.");
    expect(text).toContain(rec.unpairedStudent!.studentName);
  });

  it("solves large classes (> 14 students) via multi-start 2-opt without duplicates or missing students", () => {
    // 20 students (tests > 14 heuristic path) and 21 students (odd > 14 path)
    const matches: VocabBattleMatchRecord[] = [];
    for (let i = 0; i < 20; i += 2) {
      matches.push(
        makeMatch({
          hostId: `stu-${i + 1}`,
          hostName: `Student ${String(i + 1).padStart(2, "0")}`,
          guestId: `stu-${i + 2}`,
          guestName: `Student ${String(i + 2).padStart(2, "0")}`,
          winnerId: `stu-${i + 1}`,
          hostHp: 5 - (i % 4),
          guestHp: 0,
          hostIntercepts: 10 + i,
          guestIntercepts: 5 + (i % 6),
        }),
      );
    }

    const evenRec = recommendBalancedMatchups({ matches, missedWords: [] });
    expect(evenRec.pairs).toHaveLength(10);
    expect(evenRec.unpairedStudent).toBeNull();
    const seenEven = new Set<string>();
    for (const p of evenRec.pairs) {
      seenEven.add(p.studentA.studentId);
      seenEven.add(p.studentB.studentId);
    }
    expect(seenEven.size).toBe(20);

    // Add 21st student
    matches.push(
      makeMatch({
        hostId: "stu-21",
        hostName: "Student 21",
        guestId: "stu-1",
        guestName: "Student 01",
        winnerId: "stu-1",
        hostHp: 2,
        guestHp: 4,
        hostIntercepts: 9,
        guestIntercepts: 12,
      }),
    );

    const oddRec = recommendBalancedMatchups({ matches, missedWords: [] });
    expect(oddRec.pairs).toHaveLength(10);
    expect(oddRec.unpairedStudent).not.toBeNull();
    const seenOdd = new Set<string>([oddRec.unpairedStudent!.studentId]);
    for (const p of oddRec.pairs) {
      seenOdd.add(p.studentA.studentId);
      seenOdd.add(p.studentB.studentId);
    }
    expect(seenOdd.size).toBe(21);
  });

  it("supports excluding absent students, timeframe filtering, deterministic shuffle seeds, and edge cases", () => {
    const emptyRec = recommendBalancedMatchups({ matches: [], missedWords: [] });
    expect(emptyRec.pairs).toEqual([]);
    expect(emptyRec.unpairedStudent).toBeNull();

    const now = new Date(2026, 11, 9, 15, 0, 0);
    const matches = [
      makeMatch({
        hostId: "a",
        hostName: "Alice",
        guestId: "b",
        guestName: "Bob",
        winnerId: "a",
        completedAt: new Date(2026, 11, 9, 10, 0, 0).toISOString(),
      }),
      makeMatch({
        hostId: "c",
        hostName: "Carol",
        guestId: "d",
        guestName: "Dave",
        winnerId: "c",
        completedAt: new Date(2026, 9, 1, 10, 0, 0).toISOString(),
      }),
    ];

    // Timeframe "today" excludes Carol & Dave
    const todayRec = recommendBalancedMatchups({
      matches,
      missedWords: [],
      options: { timeframe: "today" },
      now,
    });
    expect(todayRec.pairs).toHaveLength(1);
    expect([todayRec.pairs[0].studentA.studentId, todayRec.pairs[0].studentB.studentId].sort()).toEqual([
      "a",
      "b",
    ]);

    // Excluding Bob leaves 3 students -> 1 pair + 1 unpaired
    const absentRec = recommendBalancedMatchups({
      matches,
      missedWords: [],
      options: { includedStudentIds: ["a", "c", "d"] },
    });
    expect(absentRec.pairs).toHaveLength(1);
    expect(absentRec.unpairedStudent).not.toBeNull();
    expect(absentRec.profiles.map((p) => p.studentId)).not.toContain("b");

    // Deterministic shuffleSeed
    const shuffleRun1 = recommendBalancedMatchups({
      matches,
      missedWords: [],
      options: { shuffleSeed: 42 },
    });
    const shuffleRun2 = recommendBalancedMatchups({
      matches,
      missedWords: [],
      options: { shuffleSeed: 42 },
    });
    expect(shuffleRun1.pairs.map((p) => [p.studentA.studentId, p.studentB.studentId])).toEqual(
      shuffleRun2.pairs.map((p) => [p.studentA.studentId, p.studentB.studentId]),
    );
  });
});
