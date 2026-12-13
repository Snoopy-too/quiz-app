/**
 * Canonical quiz scoring formulas matching server-side `validate_and_correct_answer`
 * and `submit_live_answer` / `submit_assignment_answer` RPCs.
 */

export interface ScoreCalculationInput {
  isCorrect: boolean;
  timeRemaining: number;
  timeLimit: number;
  basePoints: number;
  isSurvey?: boolean;
}

/**
 * Computes total points for a live quiz answer:
 * - Survey questions or incorrect answers always earn 0.
 * - Correct answers earn `basePoints + floor((clampedTimeRemaining / safeTimeLimit) * basePoints)`.
 */
export function calculateSpeedPoints({
  isCorrect,
  timeRemaining,
  timeLimit,
  basePoints,
  isSurvey = false,
}: ScoreCalculationInput): number {
  if (isSurvey || !isCorrect) return 0;

  const safeBase = Number.isFinite(basePoints) && basePoints > 0 ? Math.floor(basePoints) : 0;
  if (safeBase === 0) return 0;

  const safeLimit = Number.isFinite(timeLimit) && timeLimit > 0 ? timeLimit : 30;
  const clampedRemaining = Math.max(0, Math.min(safeLimit, Number.isFinite(timeRemaining) ? timeRemaining : 0));
  const timeBonus = Math.floor((clampedRemaining / safeLimit) * safeBase);

  return safeBase + timeBonus;
}

/**
 * Computes total points for an assigned (self-paced) quiz answer.
 * Matches server-side `submit_assignment_answer` (base points only, no live speed timer bonus).
 */
export function calculateAssignmentPoints(
  isCorrect: boolean,
  basePoints: number,
  isSurvey = false,
): number {
  if (isSurvey || !isCorrect) return 0;
  return Number.isFinite(basePoints) && basePoints > 0 ? Math.floor(basePoints) : 0;
}
