import type {
  LiveBattleState,
  PlayerRole,
  VocabBattleMatchRecord,
} from "./types";

function areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Compares two LiveBattleState snapshots for gameplay equivalence, ignoring
 * local-only monotonic clock timestamps (e.g., dudCooldownUntilMs).
 */
export function areBattleStatesEquivalent(
  a: LiveBattleState,
  b: LiveBattleState,
): boolean {
  return (
    a.seq === b.seq &&
    a.phase === b.phase &&
    a.attackerRole === b.attackerRole &&
    a.attackerStreak === b.attackerStreak &&
    a.turnSwitchedByStreakCap === b.turnSwitchedByStreakCap &&
    a.hostHp === b.hostHp &&
    a.guestHp === b.guestHp &&
    a.hostShotsFired === b.hostShotsFired &&
    a.guestShotsFired === b.guestShotsFired &&
    a.hostIntercepts === b.hostIntercepts &&
    a.guestIntercepts === b.guestIntercepts &&
    a.hostDuds === b.hostDuds &&
    a.guestDuds === b.guestDuds &&
    a.totalTurns === b.totalTurns &&
    a.winnerRole === b.winnerRole &&
    a.finishReason === b.finishReason &&
    a.activeShot?.shotId === b.activeShot?.shotId &&
    a.activeShot?.pairId === b.activeShot?.pairId &&
    a.activeShot?.dudAttempts === b.activeShot?.dudAttempts &&
    a.lastMissedPair?.pairId === b.lastMissedPair?.pairId &&
    areStringArraysEqual(a.hostAmmoIds, b.hostAmmoIds) &&
    areStringArraysEqual(a.guestAmmoIds, b.guestAmmoIds)
  );
}

/**
 * Deterministic reconciliation rule deciding whether `local` should adopt
 * `remote` received from a peer or persisted database checkpoint.
 *
 * Guarantees convergence without ping-pong oscillation on equal-seq forks:
 * 1. Never regress out of "finished".
 * 2. Higher `seq` wins.
 * 3. On equal `seq` divergence (e.g., defender intercept racing attacker watchdog
 *    timeout on the same shot), higher total intercepts wins so a legitimate
 *    intercept overrides a speculative watchdog hit.
 * 4. Remaining equal-seq ties break deterministically: DB > host > guest.
 */
export function shouldAdoptSyncedState(
  local: LiveBattleState,
  remote: LiveBattleState,
  remoteSource: PlayerRole | "db",
  myRole: PlayerRole,
): boolean {
  if (areBattleStatesEquivalent(local, remote)) {
    return false;
  }

  if (local.phase === "finished" && remote.phase !== "finished") {
    return false;
  }

  if (remote.phase === "finished" && local.phase !== "finished") {
    return remote.seq >= local.seq || remoteSource === "db";
  }

  if (remote.seq > local.seq) {
    return true;
  }

  if (remote.seq < local.seq) {
    return false;
  }

  // Equal-seq split-brain tie-breakers
  const localTotalIntercepts = local.hostIntercepts + local.guestIntercepts;
  const remoteTotalIntercepts = remote.hostIntercepts + remote.guestIntercepts;
  if (remoteTotalIntercepts !== localTotalIntercepts) {
    return remoteTotalIntercepts > localTotalIntercepts;
  }

  if (remoteSource === "db") {
    return true;
  }

  return remoteSource === "host" && myRole === "guest";
}

/**
 * Normalizes a completed database match record into a terminal LiveBattleState.
 */
export function deriveCompletedBattleState(
  match: VocabBattleMatchRecord,
  baseState: LiveBattleState,
): LiveBattleState {
  const finalHostHp = match.host_hp_remaining ?? baseState.hostHp;
  const finalGuestHp = match.guest_hp_remaining ?? baseState.guestHp;
  const derivedWinnerRole: PlayerRole | null =
    match.winner_id === match.host_id
      ? "host"
      : match.winner_id === match.guest_id
        ? "guest"
        : null;

  return {
    ...baseState,
    phase: "finished",
    hostHp: finalHostHp,
    guestHp: finalGuestHp,
    hostShotsFired: match.host_shots_fired,
    guestShotsFired: match.guest_shots_fired,
    hostIntercepts: match.host_intercepts,
    guestIntercepts: match.guest_intercepts,
    hostDuds: match.host_duds,
    guestDuds: match.guest_duds,
    totalTurns: match.total_turns,
    activeShot: null,
    winnerRole: derivedWinnerRole,
    finishReason:
      baseState.finishReason ??
      (finalHostHp <= 0 || finalGuestHp <= 0 ? "ship_sunk" : "ammo_depleted"),
  };
}

/**
 * Restores an interrupted in-flight shot persisted in the DB back into
 * `attack_select`, refunding the word pair to the attacker's rack.
 */
export function sanitizeInterruptedFlightState(state: LiveBattleState): LiveBattleState {
  if (state.phase !== "torpedo_in_flight") {
    return state;
  }

  const restoredPairId = state.activeShot?.pairId;
  const hostAmmoIds =
    restoredPairId &&
    state.attackerRole === "host" &&
    !state.hostAmmoIds.includes(restoredPairId)
      ? [...state.hostAmmoIds, restoredPairId]
      : state.hostAmmoIds;
  const guestAmmoIds =
    restoredPairId &&
    state.attackerRole === "guest" &&
    !state.guestAmmoIds.includes(restoredPairId)
      ? [...state.guestAmmoIds, restoredPairId]
      : state.guestAmmoIds;

  return {
    ...state,
    phase: "attack_select",
    hostAmmoIds,
    guestAmmoIds,
    activeShot: null,
  };
}
