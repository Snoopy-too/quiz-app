import type {
  LiveBattleState,
  MissedWordRecord,
  PlayerRole,
  VocabPair,
} from "../../schemas/vocabBattle";

export const MAX_CONSECUTIVE_SHOTS = 3;
export const DUD_COOLDOWN_MS = 1500;
export const LEARNING_PAUSE_MS = 2500;
export const SHIP_SINKING_DURATION_MS = 4600;

export function normalizeEnglish(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function getOtherRole(role: PlayerRole): PlayerRole {
  return role === "host" ? "guest" : "host";
}

export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Selects the defense choice subset for an incoming torpedo:
 * - defenseOptionCount === 0 means show ALL pairs in the list (shuffled).
 * - Otherwise shows min(defenseOptionCount, items.length) choices, always
 *   including the target pair plus distinct distractors, freshly shuffled.
 */
export function buildDefenseOptions(
  items: readonly VocabPair[],
  targetPairId: string,
  defenseOptionCount: number,
  rng: () => number = Math.random,
): VocabPair[] {
  const target = items.find((item) => item.id === targetPairId);
  if (!target) {
    return shuffleArray(items, rng);
  }

  if (defenseOptionCount === 0 || items.length <= defenseOptionCount) {
    return shuffleArray(items, rng);
  }

  const desiredCount = Math.max(2, Math.min(defenseOptionCount, items.length));
  const targetNormalized = normalizeEnglish(target.en);
  const candidates = shuffleArray(
    items.filter((item) => item.id !== target.id),
    rng,
  );

  const selectedDistractors: VocabPair[] = [];
  const usedNormalized = new Set<string>([targetNormalized]);

  // First pass: prefer distractors with distinct English meanings
  for (const candidate of candidates) {
    if (selectedDistractors.length >= desiredCount - 1) break;
    const norm = normalizeEnglish(candidate.en);
    if (!usedNormalized.has(norm)) {
      usedNormalized.add(norm);
      selectedDistractors.push(candidate);
    }
  }

  // Second pass: if list has duplicate English words, top up remaining slots
  if (selectedDistractors.length < desiredCount - 1) {
    const chosenIds = new Set(selectedDistractors.map((d) => d.id));
    for (const candidate of candidates) {
      if (selectedDistractors.length >= desiredCount - 1) break;
      if (!chosenIds.has(candidate.id)) {
        chosenIds.add(candidate.id);
        selectedDistractors.push(candidate);
      }
    }
  }

  return shuffleArray([target, ...selectedDistractors], rng);
}

export function createInitialBattleState(params: {
  items: readonly VocabPair[];
  shipHealth: number;
  attackerRole: PlayerRole;
}): LiveBattleState {
  const ammoIds = params.items.map((item) => item.id);
  return {
    seq: 1,
    phase: "attack_select",
    attackerRole: params.attackerRole,
    attackerStreak: 0,
    turnSwitchedByStreakCap: false,
    hostHp: params.shipHealth,
    guestHp: params.shipHealth,
    hostAmmoIds: [...ammoIds],
    guestAmmoIds: [...ammoIds],
    hostShotsFired: 0,
    guestShotsFired: 0,
    hostIntercepts: 0,
    guestIntercepts: 0,
    hostDuds: 0,
    guestDuds: 0,
    totalTurns: 0,
    activeShot: null,
    lastMissedPair: null,
    missedWords: [],
    winnerRole: null,
    finishReason: null,
  };
}

/**
 * Determines the winner when a match ends due to artillery depletion
 * (neither ship reached 0 HP):
 * 1. Higher remaining HP wins.
 * 2. If tied on HP, fewest total duds fired wins.
 * 3. If still tied, higher total intercepts wins.
 * 4. If still tied, returns null (Draw).
 */
export function resolveAmmoDepletedWinner(params: {
  hostHp: number;
  guestHp: number;
  hostDuds: number;
  guestDuds: number;
  hostIntercepts: number;
  guestIntercepts: number;
}): PlayerRole | null {
  if (params.hostHp > params.guestHp) return "host";
  if (params.guestHp > params.hostHp) return "guest";
  if (params.hostDuds < params.guestDuds) return "host";
  if (params.guestDuds < params.hostDuds) return "guest";
  if (params.hostIntercepts > params.guestIntercepts) return "host";
  if (params.guestIntercepts > params.hostIntercepts) return "guest";
  return null;
}

export function launchTorpedo(
  state: LiveBattleState,
  items: readonly VocabPair[],
  params: {
    pairId: string;
    shotId: string;
    defenseOptionIds: string[];
    travelDurationMs: number;
  },
): LiveBattleState {
  if (state.phase !== "attack_select") {
    return state;
  }

  const pair = items.find((item) => item.id === params.pairId);
  if (!pair) {
    return state;
  }

  const currentAmmo = state.attackerRole === "host" ? state.hostAmmoIds : state.guestAmmoIds;
  if (!currentAmmo.includes(params.pairId)) {
    return state;
  }

  const remainingAmmo = currentAmmo.filter((id) => id !== params.pairId);

  return {
    ...state,
    seq: state.seq + 1,
    phase: "torpedo_in_flight",
    turnSwitchedByStreakCap: false,
    lastMissedPair: null,
    hostAmmoIds: state.attackerRole === "host" ? remainingAmmo : state.hostAmmoIds,
    guestAmmoIds: state.attackerRole === "guest" ? remainingAmmo : state.guestAmmoIds,
    hostShotsFired: state.attackerRole === "host" ? state.hostShotsFired + 1 : state.hostShotsFired,
    guestShotsFired:
      state.attackerRole === "guest" ? state.guestShotsFired + 1 : state.guestShotsFired,
    activeShot: {
      shotId: params.shotId,
      pairId: pair.id,
      ja: pair.ja,
      en: pair.en,
      defenseOptionIds: params.defenseOptionIds,
      travelDurationMs: params.travelDurationMs,
      dudAttempts: 0,
      dudCooldownUntilMs: 0,
    },
  };
}

export function evaluateDefenseTap(
  state: LiveBattleState,
  items: readonly VocabPair[],
  tappedPairId: string,
  nowMs: number,
): "intercept" | "dud" | "ignored" {
  if (state.phase !== "torpedo_in_flight" || !state.activeShot) {
    return "ignored";
  }
  if (nowMs < state.activeShot.dudCooldownUntilMs) {
    return "ignored";
  }

  if (tappedPairId === state.activeShot.pairId) {
    return "intercept";
  }

  const tappedItem = items.find((item) => item.id === tappedPairId);
  if (!tappedItem) {
    return "ignored";
  }

  // Allow matching synonyms that share the same English text
  if (normalizeEnglish(tappedItem.en) === normalizeEnglish(state.activeShot.en)) {
    return "intercept";
  }

  return "dud";
}

export function applyDudTap(
  state: LiveBattleState,
  params: { cooldownMs: number; nowMs: number },
): LiveBattleState {
  if (state.phase !== "torpedo_in_flight" || !state.activeShot) {
    return state;
  }

  const defenderRole = getOtherRole(state.attackerRole);

  return {
    ...state,
    seq: state.seq + 1,
    hostDuds: defenderRole === "host" ? state.hostDuds + 1 : state.hostDuds,
    guestDuds: defenderRole === "guest" ? state.guestDuds + 1 : state.guestDuds,
    activeShot: {
      ...state.activeShot,
      dudAttempts: state.activeShot.dudAttempts + 1,
      dudCooldownUntilMs: params.nowMs + params.cooldownMs,
    },
  };
}

export function applyInterceptSuccess(
  state: LiveBattleState,
  overrideDudAttempts?: number,
): LiveBattleState {
  if (state.phase !== "torpedo_in_flight" || !state.activeShot) {
    return state;
  }

  const defenderRole = getOtherRole(state.attackerRole);
  const nextHostIntercepts =
    defenderRole === "host" ? state.hostIntercepts + 1 : state.hostIntercepts;
  const nextGuestIntercepts =
    defenderRole === "guest" ? state.guestIntercepts + 1 : state.guestIntercepts;
  const resolvedShotDuds = Math.max(
    state.activeShot.dudAttempts,
    overrideDudAttempts ?? state.activeShot.dudAttempts,
  );
  const extraDuds = resolvedShotDuds - state.activeShot.dudAttempts;
  const nextHostDuds = defenderRole === "host" ? state.hostDuds + extraDuds : state.hostDuds;
  const nextGuestDuds = defenderRole === "guest" ? state.guestDuds + extraDuds : state.guestDuds;
  const nextAttackerAmmo = defenderRole === "host" ? state.hostAmmoIds : state.guestAmmoIds;

  if (nextAttackerAmmo.length === 0) {
    return {
      ...state,
      seq: state.seq + 1 + extraDuds,
      phase: "finished",
      attackerRole: defenderRole,
      attackerStreak: 0,
      turnSwitchedByStreakCap: false,
      hostIntercepts: nextHostIntercepts,
      guestIntercepts: nextGuestIntercepts,
      hostDuds: nextHostDuds,
      guestDuds: nextGuestDuds,
      totalTurns: state.totalTurns + 1,
      activeShot: null,
      lastMissedPair: null,
      winnerRole: resolveAmmoDepletedWinner({
        hostHp: state.hostHp,
        guestHp: state.guestHp,
        hostDuds: nextHostDuds,
        guestDuds: nextGuestDuds,
        hostIntercepts: nextHostIntercepts,
        guestIntercepts: nextGuestIntercepts,
      }),
      finishReason: "ammo_depleted",
    };
  }

  return {
    ...state,
    seq: state.seq + 1 + extraDuds,
    phase: "attack_select",
    attackerRole: defenderRole,
    attackerStreak: 0,
    turnSwitchedByStreakCap: false,
    hostIntercepts: nextHostIntercepts,
    guestIntercepts: nextGuestIntercepts,
    hostDuds: nextHostDuds,
    guestDuds: nextGuestDuds,
    totalTurns: state.totalTurns + 1,
    activeShot: null,
    lastMissedPair: null,
  };
}

export function applyTorpedoImpact(
  state: LiveBattleState,
  overrideDudAttempts?: number,
): LiveBattleState {
  if (state.phase !== "torpedo_in_flight" || !state.activeShot) {
    return state;
  }

  const attackerRole = state.attackerRole;
  const defenderRole = getOtherRole(attackerRole);
  const nextHostHp = defenderRole === "host" ? Math.max(0, state.hostHp - 1) : state.hostHp;
  const nextGuestHp = defenderRole === "guest" ? Math.max(0, state.guestHp - 1) : state.guestHp;
  const defenderSunk = defenderRole === "host" ? nextHostHp <= 0 : nextGuestHp <= 0;

  const resolvedShotDuds = Math.max(
    state.activeShot.dudAttempts,
    overrideDudAttempts ?? state.activeShot.dudAttempts,
  );
  const extraDuds = resolvedShotDuds - state.activeShot.dudAttempts;
  const nextHostDuds = defenderRole === "host" ? state.hostDuds + extraDuds : state.hostDuds;
  const nextGuestDuds = defenderRole === "guest" ? state.guestDuds + extraDuds : state.guestDuds;

  const missedRecord: MissedWordRecord = {
    pairId: state.activeShot.pairId,
    ja: state.activeShot.ja,
    en: state.activeShot.en,
    defenderRole,
    attackerRole,
    dudAttempts: resolvedShotDuds,
  };

  const nextMissedWords = [...state.missedWords, missedRecord];

  if (defenderSunk) {
    return {
      ...state,
      seq: state.seq + 1 + extraDuds,
      phase: "finished",
      hostHp: nextHostHp,
      guestHp: nextGuestHp,
      hostDuds: nextHostDuds,
      guestDuds: nextGuestDuds,
      totalTurns: state.totalTurns + 1,
      activeShot: null,
      lastMissedPair: missedRecord,
      missedWords: nextMissedWords,
      winnerRole: attackerRole,
      finishReason: "ship_sunk",
      turnSwitchedByStreakCap: false,
    };
  }

  const nextStreak = state.attackerStreak + 1;
  const reachedCap = nextStreak >= MAX_CONSECUTIVE_SHOTS;
  const nextAttackerRole = reachedCap ? defenderRole : attackerRole;
  const finalStreak = reachedCap ? 0 : nextStreak;
  const nextAttackerAmmo = nextAttackerRole === "host" ? state.hostAmmoIds : state.guestAmmoIds;

  if (nextAttackerAmmo.length === 0) {
    return {
      ...state,
      seq: state.seq + 1 + extraDuds,
      phase: "finished",
      attackerRole: nextAttackerRole,
      attackerStreak: finalStreak,
      turnSwitchedByStreakCap: reachedCap,
      hostHp: nextHostHp,
      guestHp: nextGuestHp,
      hostDuds: nextHostDuds,
      guestDuds: nextGuestDuds,
      totalTurns: state.totalTurns + 1,
      activeShot: null,
      lastMissedPair: missedRecord,
      missedWords: nextMissedWords,
      winnerRole: resolveAmmoDepletedWinner({
        hostHp: nextHostHp,
        guestHp: nextGuestHp,
        hostDuds: nextHostDuds,
        guestDuds: nextGuestDuds,
        hostIntercepts: state.hostIntercepts,
        guestIntercepts: state.guestIntercepts,
      }),
      finishReason: "ammo_depleted",
    };
  }

  return {
    ...state,
    seq: state.seq + 1 + extraDuds,
    phase: "learning_pause",
    attackerRole: nextAttackerRole,
    attackerStreak: finalStreak,
    turnSwitchedByStreakCap: reachedCap,
    hostHp: nextHostHp,
    guestHp: nextGuestHp,
    hostDuds: nextHostDuds,
    guestDuds: nextGuestDuds,
    totalTurns: state.totalTurns + 1,
    activeShot: null,
    lastMissedPair: missedRecord,
    missedWords: nextMissedWords,
  };
}

export function finishLearningPause(state: LiveBattleState): LiveBattleState {
  if (state.phase !== "learning_pause") {
    return state;
  }

  return {
    ...state,
    seq: state.seq + 1,
    phase: "attack_select",
    lastMissedPair: null,
    turnSwitchedByStreakCap: false,
  };
}
