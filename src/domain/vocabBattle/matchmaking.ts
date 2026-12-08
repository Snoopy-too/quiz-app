import {
  MatchmakingOptionsSchema,
  type MatchmakingOptionsInput,
} from "../../schemas/vocabBattle";
import {
  aggregateStudentBattleDetails,
  filterMatchesByTimeframe,
} from "./analytics";
import type { VocabBattleMatchRecord, VocabBattleMissedWordRow } from "./types";

export interface StudentMatchmakingProfile {
  studentId: string;
  studentName: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  winRatePct: number;
  intercepts: number;
  missedCount: number;
  interceptRatePct: number;
  avgHpRatio: number;
  skillScore: number;
}

export type MatchQualityTier = "great" | "good" | "fair";

export interface RecommendedPair {
  pairNumber: number;
  studentA: StudentMatchmakingProfile;
  studentB: StudentMatchmakingProfile;
  skillGap: number;
  quality: MatchQualityTier;
  priorMeetings: number;
  wasMostRecentOpponent: boolean;
}

export interface MatchmakingRecommendation {
  profiles: StudentMatchmakingProfile[];
  pairs: RecommendedPair[];
  unpairedStudent: StudentMatchmakingProfile | null;
  suggestedTrioPairNumber: number | null;
  summary: {
    totalStudents: number;
    pairCount: number;
    avgSkillGap: number;
    freshPairCount: number;
    repeatPairCount: number;
  };
}

export interface PerformanceRatingSummary {
  profiles: StudentMatchmakingProfile[];
  meetingsCount: Map<string, number>;
  lastOpponentByStudent: Map<string, string>;
}

/** Returns a canonical unordered key for two student IDs. */
export function canonicalPairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}::${idB}` : `${idB}::${idA}`;
}

/**
 * Computes a Laplace-smoothed composite skill score (0..100) from:
 * - defense accuracy (45%): (intercepts + 1) / (intercepts + defenseMisses + 2)
 * - win record (35%): (wins + 0.5 * draws + 0.5) / (matchesPlayed + 1)
 * - remaining ship HP ratio (20%): avgHpRatio clamped to [0, 1]
 */
export function computeStudentSkillScore(params: {
  matchesPlayed: number;
  wins: number;
  draws: number;
  intercepts: number;
  defenseMisses: number;
  avgHpRatio: number;
}): number {
  const smoothedDefense =
    (params.intercepts + 1) / (params.intercepts + params.defenseMisses + 2);
  const smoothedWin =
    (params.wins + 0.5 * params.draws + 0.5) / (params.matchesPlayed + 1);
  const hpSurvival = Math.min(1, Math.max(0, params.avgHpRatio));
  const raw = (0.45 * smoothedDefense + 0.35 * smoothedWin + 0.2 * hpSurvival) * 100;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

/**
 * Computes student skill profiles and head-to-head history across a match slice.
 * Matches are processed chronologically so `lastOpponentByStudent` reflects each
 * student's actual most recent duel regardless of input sort order.
 */
export function computeStudentPerformanceRatings(
  matches: readonly VocabBattleMatchRecord[],
  missedWords: readonly VocabBattleMissedWordRow[],
): PerformanceRatingSummary {
  const aggregates = aggregateStudentBattleDetails(matches, missedWords);

  const profiles: StudentMatchmakingProfile[] = aggregates
    .map(({ stats, defenseMisses }) => ({
      studentId: stats.studentId,
      studentName: stats.studentName,
      matchesPlayed: stats.matchesPlayed,
      wins: stats.wins,
      losses: stats.losses,
      draws: stats.draws,
      winRatePct: stats.winRatePct,
      intercepts: stats.intercepts,
      missedCount: stats.missedCount,
      interceptRatePct: stats.interceptRatePct,
      avgHpRatio: stats.avgHpRatio,
      skillScore: computeStudentSkillScore({
        matchesPlayed: stats.matchesPlayed,
        wins: stats.wins,
        draws: stats.draws,
        intercepts: stats.intercepts,
        defenseMisses,
        avgHpRatio: stats.avgHpRatio,
      }),
    }))
    .sort(
      (a, b) =>
        b.skillScore - a.skillScore ||
        a.studentName.localeCompare(b.studentName) ||
        a.studentId.localeCompare(b.studentId),
    );

  const chronological = [...matches].sort((a, b) => {
    const tsA = Date.parse(a.completed_at ?? a.created_at) || 0;
    const tsB = Date.parse(b.completed_at ?? b.created_at) || 0;
    return tsA - tsB || a.id.localeCompare(b.id);
  });

  const meetingsCount = new Map<string, number>();
  const lastOpponentByStudent = new Map<string, string>();

  for (const m of chronological) {
    if (!m.guest_id || m.guest_id === m.host_id) continue;
    const key = canonicalPairKey(m.host_id, m.guest_id);
    meetingsCount.set(key, (meetingsCount.get(key) ?? 0) + 1);
    lastOpponentByStudent.set(m.host_id, m.guest_id);
    lastOpponentByStudent.set(m.guest_id, m.host_id);
  }

  return { profiles, meetingsCount, lastOpponentByStudent };
}

function classifyMatchQuality(skillGap: number): MatchQualityTier {
  if (skillGap <= 10) return "great";
  if (skillGap <= 22) return "good";
  return "fair";
}

function deterministicPairJitter(idA: string, idB: string, shuffleSeed: number): number {
  if (shuffleSeed <= 0) return 0;
  const input = `${canonicalPairKey(idA, idB)}::${shuffleSeed}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const normalized = (hash >>> 0) / 0xffffffff;
  return normalized * 6;
}

function popcount(n: number): number {
  let count = 0;
  let v = n;
  while (v !== 0) {
    v &= v - 1;
    count += 1;
  }
  return count;
}

interface EvenMatchingResult {
  pairs: Array<[number, number]>;
  totalCost: number;
}

function solveExactBitmaskDp(
  subset: readonly number[],
  fullCost: Float64Array,
  totalCount: number,
): EvenMatchingResult {
  const m = subset.length;
  const size = 1 << m;
  const dp = new Float64Array(size).fill(Infinity);
  const partnerOfLowest = new Int16Array(size).fill(-1);
  dp[0] = 0;

  for (let mask = 1; mask < size; mask++) {
    if ((popcount(mask) & 1) !== 0) continue;

    let i = 0;
    while ((mask & (1 << i)) === 0) {
      i += 1;
    }

    const gi = subset[i];
    for (let j = i + 1; j < m; j++) {
      if ((mask & (1 << j)) === 0) continue;
      const gj = subset[j];
      const prev = mask ^ (1 << i) ^ (1 << j);
      const candidate = dp[prev] + fullCost[gi * totalCount + gj];
      if (candidate < dp[mask]) {
        dp[mask] = candidate;
        partnerOfLowest[mask] = j;
      }
    }
  }

  const pairs: Array<[number, number]> = [];
  let mask = size - 1;
  while (mask !== 0) {
    let i = 0;
    while ((mask & (1 << i)) === 0) {
      i += 1;
    }
    const j = partnerOfLowest[mask];
    pairs.push([subset[i], subset[j]]);
    mask ^= (1 << i) ^ (1 << j);
  }

  return { pairs, totalCost: dp[size - 1] };
}

function refineWithTwoOpt(
  initialPairs: Array<[number, number]>,
  fullCost: Float64Array,
  totalCount: number,
): EvenMatchingResult {
  const pairs = initialPairs.map(([a, b]): [number, number] => [a, b]);
  const maxPasses = 50;

  for (let pass = 0; pass < maxPasses; pass++) {
    let improved = false;
    for (let p = 0; p < pairs.length; p++) {
      for (let q = p + 1; q < pairs.length; q++) {
        const [a, b] = pairs[p];
        const [c, d] = pairs[q];
        const currentCost = fullCost[a * totalCount + b] + fullCost[c * totalCount + d];
        const option1 = fullCost[a * totalCount + c] + fullCost[b * totalCount + d];
        const option2 = fullCost[a * totalCount + d] + fullCost[b * totalCount + c];

        if (option1 < currentCost - 1e-9 && option1 <= option2) {
          pairs[p] = [a, c];
          pairs[q] = [b, d];
          improved = true;
        } else if (option2 < currentCost - 1e-9) {
          pairs[p] = [a, d];
          pairs[q] = [b, c];
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  let totalCost = 0;
  for (const [a, b] of pairs) {
    totalCost += fullCost[a * totalCount + b];
  }
  return { pairs, totalCost };
}

function solveMultiStartHeuristic(
  subset: readonly number[],
  fullCost: Float64Array,
  totalCount: number,
): EvenMatchingResult {
  const m = subset.length;

  // Start 1: Adjacent pairs in skill-sorted order
  const adjacentStart: Array<[number, number]> = [];
  for (let i = 0; i < m; i += 2) {
    adjacentStart.push([subset[i], subset[i + 1]]);
  }

  // Start 2: Greedy minimum-cost edges
  const edges: Array<{ u: number; v: number; cost: number }> = [];
  for (let i = 0; i < m; i++) {
    for (let j = i + 1; j < m; j++) {
      const u = subset[i];
      const v = subset[j];
      edges.push({ u, v, cost: fullCost[u * totalCount + v] });
    }
  }
  edges.sort((a, b) => a.cost - b.cost);

  const usedGreedy = new Set<number>();
  const greedyStart: Array<[number, number]> = [];
  for (const edge of edges) {
    if (usedGreedy.has(edge.u) || usedGreedy.has(edge.v)) continue;
    usedGreedy.add(edge.u);
    usedGreedy.add(edge.v);
    greedyStart.push([edge.u, edge.v]);
  }

  // Start 3: Most-constrained vertices first (highest average partner cost)
  const avgCostByVertex = subset.map((u) => {
    let sum = 0;
    for (const v of subset) {
      if (u !== v) sum += fullCost[u * totalCount + v];
    }
    return { u, avgCost: sum / Math.max(1, m - 1) };
  });
  avgCostByVertex.sort((a, b) => b.avgCost - a.avgCost);

  const usedConstrained = new Set<number>();
  const constrainedStart: Array<[number, number]> = [];
  for (const { u } of avgCostByVertex) {
    if (usedConstrained.has(u)) continue;
    let bestV = -1;
    let bestEdgeCost = Infinity;
    for (const v of subset) {
      if (v === u || usedConstrained.has(v)) continue;
      const c = fullCost[u * totalCount + v];
      if (c < bestEdgeCost) {
        bestEdgeCost = c;
        bestV = v;
      }
    }
    if (bestV !== -1) {
      usedConstrained.add(u);
      usedConstrained.add(bestV);
      constrainedStart.push([u, bestV]);
    }
  }

  const candidates = [adjacentStart, greedyStart, constrainedStart].map((start) =>
    refineWithTwoOpt(start, fullCost, totalCount),
  );
  candidates.sort((a, b) => a.totalCost - b.totalCost);
  return candidates[0];
}

function solveEvenMatching(
  subset: readonly number[],
  fullCost: Float64Array,
  totalCount: number,
): EvenMatchingResult {
  if (subset.length <= 14) {
    return solveExactBitmaskDp(subset, fullCost, totalCount);
  }
  return solveMultiStartHeuristic(subset, fullCost, totalCount);
}

/**
 * Generates globally balanced pair-work matchmaking recommendations from completed
 * Vocab Battle results, preferring close skill scores and non-repeat opponents.
 */
export function recommendBalancedMatchups(params: {
  matches: readonly VocabBattleMatchRecord[];
  missedWords: readonly VocabBattleMissedWordRow[];
  options?: MatchmakingOptionsInput;
  now?: Date;
}): MatchmakingRecommendation {
  const opts = MatchmakingOptionsSchema.parse(params.options ?? {});
  const scopedMatches = filterMatchesByTimeframe(params.matches, opts.timeframe, params.now);
  const { profiles: allProfiles, meetingsCount, lastOpponentByStudent } =
    computeStudentPerformanceRatings(scopedMatches, params.missedWords);

  const includedSet = opts.includedStudentIds ? new Set(opts.includedStudentIds) : null;
  const eligible = includedSet
    ? allProfiles.filter((p) => includedSet.has(p.studentId))
    : [...allProfiles];

  if (eligible.length < 2) {
    return {
      profiles: eligible,
      pairs: [],
      unpairedStudent: eligible[0] ?? null,
      suggestedTrioPairNumber: null,
      summary: {
        totalStudents: eligible.length,
        pairCount: 0,
        avgSkillGap: 0,
        freshPairCount: 0,
        repeatPairCount: 0,
      },
    };
  }

  const n = eligible.length;
  const costMatrix = new Float64Array(n * n);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = eligible[i];
      const b = eligible[j];
      const diff = Math.abs(a.skillScore - b.skillScore);
      const skillPenalty = diff + 0.02 * diff * diff;
      const meetings = meetingsCount.get(canonicalPairKey(a.studentId, b.studentId)) ?? 0;
      const isMostRecent =
        lastOpponentByStudent.get(a.studentId) === b.studentId ||
        lastOpponentByStudent.get(b.studentId) === a.studentId;
      const repeatPenalty = opts.avoidRepeats
        ? meetings * 28 + (isMostRecent ? 18 : 0)
        : 0;
      const jitter = deterministicPairJitter(a.studentId, b.studentId, opts.shuffleSeed);
      const cost = skillPenalty + repeatPenalty + jitter;
      costMatrix[i * n + j] = cost;
      costMatrix[j * n + i] = cost;
    }
  }

  let rawPairs: Array<[number, number]> = [];
  let unpairedIdx: number | null = null;

  if (n % 2 === 0) {
    const indices = Array.from({ length: n }, (_, idx) => idx);
    rawPairs = solveEvenMatching(indices, costMatrix, n).pairs;
  } else {
    let bestScore = Infinity;
    let bestUnpaired = 0;
    let bestPairs: Array<[number, number]> = [];

    for (let u = 0; u < n; u++) {
      const remaining: number[] = [];
      let nearestNeighborGap = Infinity;

      for (let v = 0; v < n; v++) {
        if (v === u) continue;
        remaining.push(v);
        const gap = Math.abs(eligible[u].skillScore - eligible[v].skillScore);
        if (gap < nearestNeighborGap) {
          nearestNeighborGap = gap;
        }
      }

      const matching = solveEvenMatching(remaining, costMatrix, n);
      const candidateScore =
        matching.totalCost +
        nearestNeighborGap * 0.5 -
        Math.min(5, eligible[u].matchesPlayed) * 0.3;

      if (candidateScore < bestScore) {
        bestScore = candidateScore;
        bestUnpaired = u;
        bestPairs = matching.pairs;
      }
    }

    unpairedIdx = bestUnpaired;
    rawPairs = bestPairs;
  }

  const orderedPairsRaw = rawPairs
    .map(([idxA, idxB]) => {
      const pA = eligible[idxA];
      const pB = eligible[idxB];
      const aFirst =
        pA.skillScore > pB.skillScore ||
        (pA.skillScore === pB.skillScore &&
          (pA.studentName.localeCompare(pB.studentName) < 0 ||
            (pA.studentName === pB.studentName && pA.studentId.localeCompare(pB.studentId) <= 0)));
      return aFirst ? ([pA, pB] as const) : ([pB, pA] as const);
    })
    .sort((pair1, pair2) => {
      const avg1 = (pair1[0].skillScore + pair1[1].skillScore) / 2;
      const avg2 = (pair2[0].skillScore + pair2[1].skillScore) / 2;
      return (
        avg2 - avg1 ||
        pair2[0].skillScore - pair1[0].skillScore ||
        pair1[0].studentName.localeCompare(pair2[0].studentName)
      );
    });

  const pairs: RecommendedPair[] = orderedPairsRaw.map(([studentA, studentB], idx) => {
    const skillGap = Math.abs(studentA.skillScore - studentB.skillScore);
    const priorMeetings =
      meetingsCount.get(canonicalPairKey(studentA.studentId, studentB.studentId)) ?? 0;
    const wasMostRecentOpponent =
      lastOpponentByStudent.get(studentA.studentId) === studentB.studentId ||
      lastOpponentByStudent.get(studentB.studentId) === studentA.studentId;

    return {
      pairNumber: idx + 1,
      studentA,
      studentB,
      skillGap,
      quality: classifyMatchQuality(skillGap),
      priorMeetings,
      wasMostRecentOpponent,
    };
  });

  const unpairedStudent = unpairedIdx !== null ? eligible[unpairedIdx] : null;
  let suggestedTrioPairNumber: number | null = null;

  if (unpairedStudent && pairs.length > 0) {
    let bestTrioScore = Infinity;
    for (const pair of pairs) {
      const avgPairSkill = (pair.studentA.skillScore + pair.studentB.skillScore) / 2;
      const repeatWithPair = opts.avoidRepeats
        ? ((meetingsCount.get(
            canonicalPairKey(unpairedStudent.studentId, pair.studentA.studentId),
          ) ?? 0) +
            (meetingsCount.get(
              canonicalPairKey(unpairedStudent.studentId, pair.studentB.studentId),
            ) ?? 0)) *
          10
        : 0;
      const score = Math.abs(unpairedStudent.skillScore - avgPairSkill) + repeatWithPair;
      if (score < bestTrioScore) {
        bestTrioScore = score;
        suggestedTrioPairNumber = pair.pairNumber;
      }
    }
  }

  const totalGap = pairs.reduce((acc, p) => acc + p.skillGap, 0);
  const avgSkillGap = pairs.length > 0 ? Math.round((totalGap / pairs.length) * 10) / 10 : 0;
  const freshPairCount = pairs.filter((p) => p.priorMeetings === 0).length;
  const repeatPairCount = pairs.length - freshPairCount;

  return {
    profiles: eligible,
    pairs,
    unpairedStudent,
    suggestedTrioPairNumber,
    summary: {
      totalStudents: eligible.length,
      pairCount: pairs.length,
      avgSkillGap,
      freshPairCount,
      repeatPairCount,
    },
  };
}

export interface FormatMatchupsLabels {
  vs?: string;
  trioLine?: (studentName: string, pairNumber: number) => string;
}

/** Formats recommended matchups into clean, copy-ready plain text for classroom callouts. */
export function formatMatchupsAsText(
  recommendation: MatchmakingRecommendation,
  headerTitle: string,
  labels: FormatMatchupsLabels = {},
): string {
  const vs = labels.vs ?? "vs";
  const trioLine =
    labels.trioLine ??
    ((name: string, pairNum: number) =>
      `3-Player Rotation: ${name} -> join Match #${pairNum}`);

  const lines: string[] = [headerTitle];
  for (const pair of recommendation.pairs) {
    lines.push(`${pair.pairNumber}. ${pair.studentA.studentName} ${vs} ${pair.studentB.studentName}`);
  }

  if (recommendation.unpairedStudent && recommendation.suggestedTrioPairNumber !== null) {
    lines.push(
      trioLine(
        recommendation.unpairedStudent.studentName,
        recommendation.suggestedTrioPairNumber,
      ),
    );
  }

  return lines.join("\n");
}
