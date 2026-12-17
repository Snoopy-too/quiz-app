import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DUD_COOLDOWN_MS,
  LEARNING_PAUSE_MS,
  SHIP_SINKING_DURATION_MS,
  applyDudTap,
  applyInterceptSuccess,
  applyTorpedoImpact,
  buildDefenseOptions,
  createInitialBattleState,
  evaluateDefenseTap,
  finishLearningPause,
  getOtherRole,
  launchTorpedo,
} from "../domain/vocabBattle/engine";
import {
  areBattleStatesEquivalent,
  deriveCompletedBattleState,
  sanitizeInterruptedFlightState,
  shouldAdoptSyncedState,
} from "../domain/vocabBattle/sync";
import type {
  BattleSceneEffect,
  LiveBattleState,
  PlayerRole,
  VocabBattleMatchRecord,
  VocabPair,
} from "../domain/vocabBattle/types";
import type { BattleBroadcastEvent } from "../schemas/vocabBattle";
import {
  cancelBattleMatch,
  checkpointBattleMatchState,
  completeBattleMatch,
  createBattleRematch,
  fetchBattleMatchById,
  fetchBattleMatchStatus,
} from "../infrastructure/vocabBattleRepository";
import {
  subscribeVocabBattleChannel,
  type VocabBattleRealtimeClient,
} from "../infrastructure/vocabBattleRealtime";

const ATTACKER_WATCHDOG_BUFFER_MS = 1600;
const DB_RECONCILE_TIMEOUT_MS = 1500;
const STALL_GUARD_EXTRA_MS = 2500;
const RESYNC_THROTTLE_MS = 1000;
const COUNTER_SYNC_THROTTLE_MS = 1000;

async function fetchMatchWithTimeout(
  matchId: string,
  timeoutMs: number,
): Promise<VocabBattleMatchRecord | null> {
  let timerId: number | null = null;
  try {
    const timeoutPromise = new Promise<null>((resolve) => {
      timerId = window.setTimeout(() => {
        timerId = null;
        resolve(null);
      }, timeoutMs);
    });
    return await Promise.race([fetchBattleMatchById(matchId), timeoutPromise]);
  } catch {
    return null;
  } finally {
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
  }
}

export interface TorpedoFlightTiming {
  shotId: string;
  launchAtMs: number;
  durationMs: number;
}

export interface UseVocabBattleMatchOptions {
  matchId: string | undefined;
  userId: string | undefined;
  onRematchNavigate: (nextMatchId: string) => void;
}

export function useVocabBattleMatch(options: UseVocabBattleMatchOptions) {
  const { matchId, userId, onRematchNavigate } = options;

  const [match, setMatch] = useState<VocabBattleMatchRecord | null>(null);
  const [battleState, setBattleState] = useState<LiveBattleState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [channelStatus, setChannelStatus] = useState<string>("CONNECTING");
  const [flightTiming, setFlightTiming] = useState<TorpedoFlightTiming | null>(null);
  const [isDudLocked, setIsDudLocked] = useState<boolean>(false);
  const [creatingRematch, setCreatingRematch] = useState(false);
  const [restartOffer, setRestartOffer] = useState<{
    requesterRole: PlayerRole;
    requesterName: string;
  } | null>(null);
  const [partnerLeftName, setPartnerLeftName] = useState<string | null>(null);
  const [isSinkingCinematic, setIsSinkingCinematic] = useState(false);

  const matchRef = useRef<VocabBattleMatchRecord | null>(null);
  const stateRef = useRef<LiveBattleState | null>(null);
  const realtimeRef = useRef<VocabBattleRealtimeClient | null>(null);
  const shotLaunchedPerfMsRef = useRef<number>(0);
  const learningTimerRef = useRef<number | null>(null);
  const impactWatchdogRef = useRef<number | null>(null);
  const sinkingTimerRef = useRef<number | null>(null);
  const dudUnlockTimerRef = useRef<number | null>(null);
  const sceneListenerRef = useRef<((effect: BattleSceneEffect) => void) | null>(null);
  const completedSentRef = useRef<boolean>(false);
  const onRematchNavRef = useRef(onRematchNavigate);
  const mountedRef = useRef<boolean>(true);
  const activeMatchIdRef = useRef<string | undefined>(matchId);
  const lastResolvedShotRef = useRef<{ shotId: string; kind: "intercept" | "impact" } | null>(null);
  const lastResyncRequestAtRef = useRef<number>(-Infinity);
  const lastCounterSyncRef = useRef<{ seq: number; atMs: number } | null>(null);
  const reconcilingDbPromiseRef = useRef<Promise<boolean> | null>(null);
  const reconcileFromDatabaseRef = useRef<(() => Promise<boolean>) | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    activeMatchIdRef.current = matchId;
  }, [matchId]);

  useEffect(() => {
    onRematchNavRef.current = onRematchNavigate;
  }, [onRematchNavigate]);

  const myRole: PlayerRole | null = useMemo(() => {
    if (!match || !userId) return null;
    if (match.host_id === userId) return "host";
    if (match.guest_id === userId) return "guest";
    return null;
  }, [match, userId]);

  const myRoleRef = useRef<PlayerRole | null>(null);
  useEffect(() => {
    myRoleRef.current = myRole;
  }, [myRole]);

  const emitSceneEffect = useCallback((effect: BattleSceneEffect) => {
    sceneListenerRef.current?.(effect);
  }, []);

  const registerSceneListener = useCallback(
    (listener: ((effect: BattleSceneEffect) => void) | null) => {
      sceneListenerRef.current = listener;
    },
    [],
  );

  const clearTurnTimers = useCallback(() => {
    if (learningTimerRef.current !== null) {
      window.clearTimeout(learningTimerRef.current);
      learningTimerRef.current = null;
    }
    if (impactWatchdogRef.current !== null) {
      window.clearTimeout(impactWatchdogRef.current);
      impactWatchdogRef.current = null;
    }
    if (sinkingTimerRef.current !== null) {
      window.clearTimeout(sinkingTimerRef.current);
      sinkingTimerRef.current = null;
    }
    if (dudUnlockTimerRef.current !== null) {
      window.clearTimeout(dudUnlockTimerRef.current);
      dudUnlockTimerRef.current = null;
    }
  }, []);

  const scheduleDudUnlock = useCallback((cooldownMs: number) => {
    if (dudUnlockTimerRef.current !== null) {
      window.clearTimeout(dudUnlockTimerRef.current);
    }
    setIsDudLocked(true);
    dudUnlockTimerRef.current = window.setTimeout(() => {
      dudUnlockTimerRef.current = null;
      setIsDudLocked(false);
    }, cooldownMs);
  }, []);

  const startSinkingCinematic = useCallback(() => {
    if (sinkingTimerRef.current !== null) {
      window.clearTimeout(sinkingTimerRef.current);
    }
    setIsSinkingCinematic(true);
    sinkingTimerRef.current = window.setTimeout(() => {
      sinkingTimerRef.current = null;
      setIsSinkingCinematic(false);
    }, SHIP_SINKING_DURATION_MS);
  }, []);

  const updateBattleState = useCallback((next: LiveBattleState) => {
    stateRef.current = next;
    setBattleState(next);
  }, []);

  const persistCompletion = useCallback(
    async (currentMatch: VocabBattleMatchRecord, finalState: LiveBattleState) => {
      if (completedSentRef.current) return;
      completedSentRef.current = true;
      const winnerId =
        finalState.winnerRole === "host"
          ? currentMatch.host_id
          : finalState.winnerRole === "guest"
            ? (currentMatch.guest_id ?? currentMatch.host_id)
            : null;
      try {
        const updated = await completeBattleMatch({
          matchId: currentMatch.id,
          winnerId,
          liveState: finalState,
        });
        matchRef.current = updated;
        setMatch(updated);
      } catch (err) {
        console.warn("[VocabBattle] Completion RPC warning:", err);
      }
    },
    [],
  );

  const scheduleLearningPauseEnd = useCallback(
    (expectedSeq: number) => {
      if (learningTimerRef.current !== null) {
        window.clearTimeout(learningTimerRef.current);
      }
      learningTimerRef.current = window.setTimeout(() => {
        learningTimerRef.current = null;
        const cur = stateRef.current;
        if (!cur || cur.phase !== "learning_pause" || cur.seq !== expectedSeq) return;
        const next = finishLearningPause(cur);
        updateBattleState(next);
        if (matchRef.current && myRoleRef.current === "host") {
          checkpointBattleMatchState(matchRef.current.id, next);
        }
      }, LEARNING_PAUSE_MS);
    },
    [updateBattleState],
  );

  const triggerTorpedoImpact = useCallback(
    (shotId: string, overrideDudAttempts?: number, shouldBroadcast = true) => {
      const curMatch = matchRef.current;
      const curState = stateRef.current;
      if (!curMatch || !curState) return;
      if (curState.phase !== "torpedo_in_flight" || curState.activeShot?.shotId !== shotId) {
        return;
      }

      clearTurnTimers();
      setFlightTiming(null);
      setIsDudLocked(false);
      lastResolvedShotRef.current = { shotId, kind: "impact" };
      const defenderRole = getOtherRole(curState.attackerRole);
      const nextState = applyTorpedoImpact(curState, overrideDudAttempts);
      updateBattleState(nextState);

      emitSceneEffect({
        kind: "impact",
        shotId,
        defenderRole,
        sunk: nextState.finishReason === "ship_sunk",
      });

      if (shouldBroadcast) {
        realtimeRef.current?.send({
          type: "torpedo_impact",
          seq: nextState.seq,
          shotId,
          pairId: curState.activeShot.pairId,
          dudAttempts: overrideDudAttempts ?? curState.activeShot.dudAttempts,
        });
      }

      if (nextState.phase === "finished") {
        persistCompletion(curMatch, nextState);
        if (nextState.finishReason === "ship_sunk") {
          startSinkingCinematic();
        }
      } else {
        if (
          shouldBroadcast ||
          myRoleRef.current === getOtherRole(nextState.attackerRole) ||
          myRoleRef.current === "host"
        ) {
          checkpointBattleMatchState(curMatch.id, nextState);
        }
        scheduleLearningPauseEnd(nextState.seq);
      }
    },
    [
      clearTurnTimers,
      emitSceneEffect,
      persistCompletion,
      scheduleLearningPauseEnd,
      startSinkingCinematic,
      updateBattleState,
    ],
  );

  const sendCurrentSyncState = useCallback((force = false) => {
    const curState = stateRef.current;
    const role = myRoleRef.current;
    if (!curState || !role || curState.phase === "waiting") return;

    const now = performance.now();
    if (!force) {
      const prev = lastCounterSyncRef.current;
      if (prev && prev.seq === curState.seq && now - prev.atMs < COUNTER_SYNC_THROTTLE_MS) {
        return;
      }
    }
    lastCounterSyncRef.current = { seq: curState.seq, atMs: now };

    const shotElapsedMs =
      curState.phase === "torpedo_in_flight" && curState.activeShot
        ? Math.max(0, now - shotLaunchedPerfMsRef.current)
        : null;

    void realtimeRef.current?.send({
      type: "sync_state",
      state: curState,
      shotElapsedMs,
      senderRole: role,
    });
  }, []);

  const requestResync = useCallback((opts?: { force?: boolean; includeDb?: boolean }) => {
    const curMatch = matchRef.current;
    const role = myRoleRef.current;
    if (!curMatch || !role || curMatch.status !== "active") return;

    const now = performance.now();
    if (!opts?.force && now - lastResyncRequestAtRef.current < RESYNC_THROTTLE_MS) {
      return;
    }
    lastResyncRequestAtRef.current = now;

    void realtimeRef.current?.send({ type: "sync_request", requesterRole: role });
    if (opts?.includeDb !== false) {
      void reconcileFromDatabaseRef.current?.();
    }
  }, []);

  const scheduleShotTimers = useCallback(
    (shotId: string, durationMs: number, defenderIsMe: boolean) => {
      if (impactWatchdogRef.current !== null) {
        window.clearTimeout(impactWatchdogRef.current);
      }
      // Defender resolves exact expiry; attacker runs a fallback watchdog +1600ms later
      const timeoutMs = defenderIsMe ? durationMs : durationMs + ATTACKER_WATCHDOG_BUFFER_MS;
      impactWatchdogRef.current = window.setTimeout(() => {
        impactWatchdogRef.current = null;
        if (defenderIsMe) {
          triggerTorpedoImpact(shotId, undefined, true);
          return;
        }

        // Before unilaterally declaring impact as attacker, check peer & DB checkpoints so a
        // dropped intercept_success broadcast cannot fork the match into a false hit streak.
        void (async () => {
          const curMatch = matchRef.current;
          const curState = stateRef.current;
          const role = myRoleRef.current;
          if (
            !curMatch ||
            !curState ||
            !role ||
            curState.phase !== "torpedo_in_flight" ||
            curState.activeShot?.shotId !== shotId
          ) {
            return;
          }

          void realtimeRef.current?.send({ type: "sync_request", requesterRole: role });
          const adopted = await (reconcileFromDatabaseRef.current?.() ?? Promise.resolve(false));
          if (adopted || !mountedRef.current || activeMatchIdRef.current !== curMatch.id) {
            return;
          }

          const latestState = stateRef.current;
          if (
            !latestState ||
            latestState.phase !== "torpedo_in_flight" ||
            latestState.activeShot?.shotId !== shotId
          ) {
            return;
          }

          triggerTorpedoImpact(shotId, undefined, true);
        })();
      }, timeoutMs);
    },
    [triggerTorpedoImpact],
  );

  const applyAuthoritativeState = useCallback(
    (
      remoteState: LiveBattleState,
      sourceRole: PlayerRole | "db",
      shotElapsedMs: number | null,
    ): boolean => {
      const curMatch = matchRef.current;
      const curState = stateRef.current;
      const myCurrentRole = myRoleRef.current;
      if (!curMatch || !curState || !myCurrentRole) return false;

      if (!shouldAdoptSyncedState(curState, remoteState, sourceRole, myCurrentRole)) {
        if (sourceRole !== "db" && !areBattleStatesEquivalent(curState, remoteState)) {
          sendCurrentSyncState(false);
        }
        return false;
      }

      clearTurnTimers();
      setIsDudLocked(false);

      const wasFinished = curState.phase === "finished";
      const isEnteringShipSunk =
        !wasFinished &&
        remoteState.phase === "finished" &&
        remoteState.finishReason === "ship_sunk";
      const hpChanged =
        remoteState.hostHp !== curState.hostHp || remoteState.guestHp !== curState.guestHp;
      const shotChanged =
        curState.phase === "torpedo_in_flight" &&
        (remoteState.phase !== "torpedo_in_flight" ||
          curState.activeShot?.shotId !== remoteState.activeShot?.shotId);

      if (
        curState.phase === "torpedo_in_flight" &&
        curState.activeShot &&
        remoteState.phase !== "torpedo_in_flight"
      ) {
        lastResolvedShotRef.current = {
          shotId: curState.activeShot.shotId,
          kind: remoteState.phase === "attack_select" ? "intercept" : "impact",
        };
      }

      updateBattleState(remoteState);

      if (isEnteringShipSunk) {
        setFlightTiming(null);
        const sunkRole: PlayerRole = remoteState.hostHp <= 0 ? "host" : "guest";
        emitSceneEffect({
          kind: "impact",
          shotId: `sync-sink-${remoteState.seq}`,
          defenderRole: sunkRole,
          sunk: true,
        });
        startSinkingCinematic();
        if (sourceRole !== "db" && curMatch.status !== "completed") {
          void persistCompletion(curMatch, remoteState);
        }
        return true;
      }

      if (hpChanged || shotChanged) {
        const instantSinkRole: PlayerRole | null =
          remoteState.phase === "finished" && remoteState.finishReason === "ship_sunk"
            ? remoteState.hostHp <= 0
              ? "host"
              : remoteState.guestHp <= 0
                ? "guest"
                : null
            : null;
        emitSceneEffect({
          kind: "reset",
          hostHp: remoteState.hostHp,
          guestHp: remoteState.guestHp,
          maxHp: curMatch.settings_snapshot.shipHealth,
          instantSinkRole,
        });
      }

      if (remoteState.phase === "torpedo_in_flight" && remoteState.activeShot) {
        const shot = remoteState.activeShot;
        const clampedElapsedMs = Math.max(0, shotElapsedMs ?? 0);
        const launchAtMs = performance.now() - clampedElapsedMs;
        shotLaunchedPerfMsRef.current = launchAtMs;
        setFlightTiming({
          shotId: shot.shotId,
          launchAtMs,
          durationMs: shot.travelDurationMs,
        });
        const remainingMs = Math.max(500, shot.travelDurationMs - clampedElapsedMs);
        emitSceneEffect({
          kind: "launch",
          shotId: shot.shotId,
          fromRole: remoteState.attackerRole,
          labelJa: shot.ja,
          durationMs: remainingMs,
        });
        const defenderIsMe = myCurrentRole === getOtherRole(remoteState.attackerRole);
        scheduleShotTimers(shot.shotId, remainingMs, defenderIsMe);
      } else if (remoteState.phase === "learning_pause") {
        setFlightTiming(null);
        scheduleLearningPauseEnd(remoteState.seq);
      } else {
        setFlightTiming(null);
        if (
          remoteState.phase === "finished" &&
          sourceRole !== "db" &&
          curMatch.status !== "completed"
        ) {
          void persistCompletion(curMatch, remoteState);
        }
      }

      return true;
    },
    [
      clearTurnTimers,
      emitSceneEffect,
      persistCompletion,
      scheduleLearningPauseEnd,
      scheduleShotTimers,
      sendCurrentSyncState,
      startSinkingCinematic,
      updateBattleState,
    ],
  );

  const reconcileFromDatabase = useCallback(async (): Promise<boolean> => {
    const curMatch = matchRef.current;
    if (!curMatch || curMatch.status === "waiting" || curMatch.status === "cancelled") {
      return false;
    }

    if (reconcilingDbPromiseRef.current) {
      return reconcilingDbPromiseRef.current;
    }

    const targetMatchId = curMatch.id;
    const promise = (async (): Promise<boolean> => {
      const fetched = await fetchMatchWithTimeout(targetMatchId, DB_RECONCILE_TIMEOUT_MS);
      if (!fetched || !mountedRef.current || activeMatchIdRef.current !== targetMatchId) {
        return false;
      }

      if (fetched.status === "cancelled") {
        clearTurnTimers();
        setFlightTiming(null);
        setIsDudLocked(false);
        setIsSinkingCinematic(false);
        setRestartOffer(null);
        matchRef.current = fetched;
        setMatch(fetched);
        return true;
      }

      if (fetched.status === "completed") {
        completedSentRef.current = true;
        matchRef.current = fetched;
        setMatch(fetched);
        const baseState =
          fetched.live_state ??
          stateRef.current ??
          createInitialBattleState({
            items: fetched.settings_snapshot.items,
            shipHealth: fetched.settings_snapshot.shipHealth,
            attackerRole: "host",
          });
        const completedState = deriveCompletedBattleState(fetched, baseState);
        return applyAuthoritativeState(completedState, "db", null);
      }

      if (fetched.status === "active" && fetched.live_state) {
        if (fetched.live_state.phase === "torpedo_in_flight") {
          return false;
        }
        return applyAuthoritativeState(fetched.live_state, "db", null);
      }

      return false;
    })();

    reconcilingDbPromiseRef.current = promise;
    try {
      return await promise;
    } finally {
      if (reconcilingDbPromiseRef.current === promise) {
        reconcilingDbPromiseRef.current = null;
      }
    }
  }, [applyAuthoritativeState, clearTurnTimers]);

  useEffect(() => {
    reconcileFromDatabaseRef.current = reconcileFromDatabase;
  }, [reconcileFromDatabase]);

  // Load match record on mount / matchId change
  useEffect(() => {
    if (!matchId || !userId) return;
    let cancelled = false;
    completedSentRef.current = false;
    lastResolvedShotRef.current = null;
    lastResyncRequestAtRef.current = -Infinity;
    lastCounterSyncRef.current = null;
    reconcilingDbPromiseRef.current = null;
    clearTurnTimers();

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const fetched = await fetchBattleMatchById(matchId);
        if (cancelled) return;
        if (!fetched) {
          setError("Match not found.");
          setLoading(false);
          return;
        }
        matchRef.current = fetched;
        setMatch(fetched);
        setRestartOffer(null);
        setPartnerLeftName(null);
        setIsSinkingCinematic(false);
        setFlightTiming(null);
        setIsDudLocked(false);

        if (fetched.status === "completed") {
          completedSentRef.current = true;
        }

        const initialState =
          fetched.live_state ??
          createInitialBattleState({
            items: fetched.settings_snapshot.items,
            shipHealth: fetched.settings_snapshot.shipHealth,
            attackerRole: "host",
          });

        // Normalize state on load for completed matches or interrupted in-flight shots
        let sanitizedState: LiveBattleState = initialState;
        if (fetched.status === "completed") {
          sanitizedState = deriveCompletedBattleState(fetched, initialState);
        } else if (initialState.phase === "torpedo_in_flight" && fetched.status === "active") {
          sanitizedState = sanitizeInterruptedFlightState(initialState);
        }

        updateBattleState(sanitizedState);
        if (sanitizedState.phase === "learning_pause" && fetched.status === "active") {
          scheduleLearningPauseEnd(sanitizedState.seq);
        }
        const instantSinkRole: PlayerRole | null =
          fetched.status === "completed" && sanitizedState.finishReason === "ship_sunk"
            ? sanitizedState.hostHp <= 0
              ? "host"
              : sanitizedState.guestHp <= 0
                ? "guest"
                : null
            : null;
        emitSceneEffect({
          kind: "reset",
          hostHp: sanitizedState.hostHp,
          guestHp: sanitizedState.guestHp,
          maxHp: fetched.settings_snapshot.shipHealth,
          instantSinkRole,
        });
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load match.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
      clearTurnTimers();
    };
  }, [matchId, userId, clearTurnTimers, emitSceneEffect, scheduleLearningPauseEnd, updateBattleState]);

  // Waiting-room fallback poll so host never misses guest join
  useEffect(() => {
    if (!matchId || match?.status !== "waiting") return;
    let cancelled = false;

    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const statusSummary = await fetchBattleMatchStatus(matchId);
        if (cancelled || !statusSummary || statusSummary.status === "waiting") {
          return;
        }
        const refreshed = await fetchBattleMatchById(matchId);
        if (cancelled) return;
        if (refreshed && refreshed.status !== "waiting") {
          matchRef.current = refreshed;
          setMatch(refreshed);
          if (refreshed.live_state) {
            updateBattleState(refreshed.live_state);
            emitSceneEffect({
              kind: "reset",
              hostHp: refreshed.live_state.hostHp,
              guestHp: refreshed.live_state.guestHp,
              maxHp: refreshed.settings_snapshot.shipHealth,
            });
          }
        }
      } catch {
        // Silent retry on next tick
      }
    }, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [matchId, match?.status, emitSceneEffect, updateBattleState]);

  const hasMatch = Boolean(match);

  // Realtime Broadcast + Presence subscription
  useEffect(() => {
    if (!matchId || !userId || !hasMatch) return;

    const handleBroadcast = (event: BattleBroadcastEvent) => {
      const curMatch = matchRef.current;
      const curState = stateRef.current;

      if (event.type === "player_joined" && curMatch && curMatch.status === "waiting") {
        fetchBattleMatchById(curMatch.id).then((fresh) => {
          if (fresh && fresh.status === "active") {
            matchRef.current = fresh;
            setMatch(fresh);
            if (fresh.live_state) {
              updateBattleState(fresh.live_state);
              emitSceneEffect({
                kind: "reset",
                hostHp: fresh.live_state.hostHp,
                guestHp: fresh.live_state.guestHp,
                maxHp: fresh.settings_snapshot.shipHealth,
              });
            }
          }
        });
        return;
      }

      if (event.type === "rematch_created") {
        clearTurnTimers();
        setFlightTiming(null);
        setIsDudLocked(false);
        setIsSinkingCinematic(false);
        setRestartOffer(null);
        onRematchNavRef.current(event.nextMatchId);
        return;
      }

      if (event.type === "restart_requested") {
        setRestartOffer({
          requesterRole: event.requesterRole,
          requesterName: event.requesterName,
        });
        return;
      }

      if (event.type === "restart_declined" || event.type === "restart_cancelled") {
        setRestartOffer(null);
        return;
      }

      if (event.type === "match_ended") {
        clearTurnTimers();
        setFlightTiming(null);
        setIsDudLocked(false);
        setIsSinkingCinematic(false);
        setRestartOffer(null);
        setPartnerLeftName(event.leaverName);
        if (curMatch) {
          const cancelledMatch = { ...curMatch, status: "cancelled" as const };
          matchRef.current = cancelledMatch;
          setMatch(cancelledMatch);
        }
        return;
      }

      if (!curMatch || !curState) return;

      if (event.type === "sync_request") {
        sendCurrentSyncState(true);
        return;
      }

      if (event.type === "sync_state") {
        const myCurrentRole = myRoleRef.current;
        if (!myCurrentRole) return;
        const senderRole = event.senderRole ?? getOtherRole(myCurrentRole);
        applyAuthoritativeState(event.state, senderRole, event.shotElapsedMs);
        return;
      }

      if (event.type === "torpedo_launched") {
        // Idempotent ignore on duplicate retry of the active shot
        if (
          curState.phase === "torpedo_in_flight" &&
          curState.activeShot?.shotId === event.shotId
        ) {
          return;
        }

        // If the attacker's learning_pause timer ended slightly earlier than ours, finish it first
        let baseState = curState;
        if (
          curState.phase === "learning_pause" &&
          curState.attackerRole === event.attackerRole &&
          event.seq === curState.seq + 2
        ) {
          if (learningTimerRef.current !== null) {
            window.clearTimeout(learningTimerRef.current);
            learningTimerRef.current = null;
          }
          baseState = finishLearningPause(curState);
        }

        const isExpectedLaunch =
          baseState.phase === "attack_select" &&
          baseState.attackerRole === event.attackerRole &&
          event.seq === baseState.seq + 1;

        if (!isExpectedLaunch) {
          // Never corrupt flightTiming or cancel active shot timers on an out-of-sync launch
          if (event.seq >= curState.seq) {
            requestResync();
          }
          return;
        }

        const items = curMatch.settings_snapshot.items;
        const pair = items.find((i) => i.id === event.pairId);
        if (!pair) return;

        const next = launchTorpedo(baseState, items, {
          pairId: event.pairId,
          shotId: event.shotId,
          defenseOptionIds: event.defenseOptionIds,
          travelDurationMs: event.travelDurationMs,
        });
        if (next === baseState) {
          requestResync();
          return;
        }

        clearTurnTimers();
        updateBattleState(next);
        const nowMs = performance.now();
        shotLaunchedPerfMsRef.current = nowMs;
        setFlightTiming({
          shotId: event.shotId,
          launchAtMs: nowMs,
          durationMs: event.travelDurationMs,
        });
        setIsDudLocked(false);

        emitSceneEffect({
          kind: "launch",
          shotId: event.shotId,
          fromRole: event.attackerRole,
          labelJa: pair.ja,
          durationMs: event.travelDurationMs,
        });

        const defenderIsMe = myRoleRef.current === getOtherRole(event.attackerRole);
        scheduleShotTimers(event.shotId, event.travelDurationMs, defenderIsMe);
        return;
      }

      if (event.type === "dud_fired") {
        if (event.seq <= curState.seq) {
          return;
        }
        if (
          curState.phase !== "torpedo_in_flight" ||
          curState.activeShot?.shotId !== event.shotId
        ) {
          requestResync();
          return;
        }
        const defenderRole = getOtherRole(curState.attackerRole);
        const next = applyDudTap(curState, {
          cooldownMs: event.cooldownMs,
          nowMs: performance.now(),
        });
        updateBattleState(next);
        scheduleDudUnlock(event.cooldownMs);
        emitSceneEffect({
          kind: "dud",
          shotId: event.shotId,
          defenderRole,
        });
        return;
      }

      if (event.type === "intercept_success") {
        if (
          curState.phase !== "torpedo_in_flight" ||
          curState.activeShot?.shotId !== event.shotId
        ) {
          const lastResolved = lastResolvedShotRef.current;
          const isDuplicateIntercept =
            lastResolved?.shotId === event.shotId && lastResolved.kind === "intercept";
          if (!isDuplicateIntercept && event.seq >= curState.seq) {
            requestResync();
          }
          return;
        }
        clearTurnTimers();
        setFlightTiming(null);
        setIsDudLocked(false);
        lastResolvedShotRef.current = { shotId: event.shotId, kind: "intercept" };
        const defenderRole = getOtherRole(curState.attackerRole);
        const progress = Math.min(
          0.95,
          Math.max(0.08, event.elapsedMs / curState.activeShot.travelDurationMs),
        );
        const next = applyInterceptSuccess(curState, event.dudAttempts);
        updateBattleState(next);
        emitSceneEffect({
          kind: "intercept",
          shotId: event.shotId,
          defenderRole,
          progress,
        });
        if (next.phase === "finished") {
          persistCompletion(curMatch, next);
        }
        return;
      }

      if (event.type === "torpedo_impact") {
        if (
          curState.phase === "torpedo_in_flight" &&
          curState.activeShot?.shotId === event.shotId
        ) {
          triggerTorpedoImpact(event.shotId, event.dudAttempts, false);
          return;
        }
        const lastResolved = lastResolvedShotRef.current;
        if (lastResolved?.shotId === event.shotId && lastResolved.kind === "impact") {
          return;
        }
        if (lastResolved?.shotId === event.shotId && lastResolved.kind === "intercept") {
          // Attacker watchdog fired a false impact after we intercepted — push authoritative state
          sendCurrentSyncState(false);
          return;
        }
        if (event.seq >= curState.seq) {
          requestResync();
        }
        return;
      }

      if (event.type === "learning_pause_done") {
        if (curState.phase === "learning_pause") {
          clearTurnTimers();
          updateBattleState(finishLearningPause(curState));
        } else if (event.seq > curState.seq) {
          requestResync();
        }
      }
    };

    let hasSubscribedOnce = false;
    const client = subscribeVocabBattleChannel({
      matchId,
      userId,
      onEvent: handleBroadcast,
      onPresenceChange: setOnlineUserIds,
      onStatusChange: (status) => {
        setChannelStatus(status);
        if (status === "SUBSCRIBED" && matchRef.current?.status === "active") {
          const isReconnect = hasSubscribedOnce;
          hasSubscribedOnce = true;
          const role = myRoleRef.current;
          if (role === "guest" && !isReconnect) {
            client.send({
              type: "player_joined",
              matchId,
              guestId: userId,
              guestName: matchRef.current.guest_name ?? "Partner",
            });
          }
          if (role) {
            client.send({ type: "sync_request", requesterRole: role });
          }
          if (isReconnect) {
            void reconcileFromDatabaseRef.current?.();
          }
        }
      },
    });

    realtimeRef.current = client;

    return () => {
      realtimeRef.current = null;
      client.unsubscribe();
    };
  }, [
    matchId,
    userId,
    hasMatch,
    applyAuthoritativeState,
    clearTurnTimers,
    emitSceneEffect,
    persistCompletion,
    requestResync,
    scheduleDudUnlock,
    scheduleShotTimers,
    sendCurrentSyncState,
    triggerTorpedoImpact,
    updateBattleState,
  ]);

  // Mobile wake-up & network recovery: reconcile with peer + DB when tab returns or network comes back
  const isMatchActive = match?.status === "active";
  useEffect(() => {
    if (!matchId || !userId || !isMatchActive) return;

    const handleWakeOrOnline = () => {
      if (document.hidden || document.visibilityState !== "visible") return;
      requestResync({ includeDb: true });
    };

    document.addEventListener("visibilitychange", handleWakeOrOnline);
    window.addEventListener("online", handleWakeOrOnline);

    return () => {
      document.removeEventListener("visibilitychange", handleWakeOrOnline);
      window.removeEventListener("online", handleWakeOrOnline);
    };
  }, [matchId, userId, isMatchActive, requestResync]);

  // Defense-in-depth stall guard: never allow torpedo_in_flight to stay frozen at 0.0s indefinitely
  const activeShotId =
    battleState?.phase === "torpedo_in_flight" ? (battleState.activeShot?.shotId ?? null) : null;
  const activeShotTravelMs =
    battleState?.phase === "torpedo_in_flight"
      ? (battleState.activeShot?.travelDurationMs ?? null)
      : null;

  useEffect(() => {
    if (!activeShotId || !activeShotTravelMs || !isMatchActive) return;

    const stallGuardMs = activeShotTravelMs + ATTACKER_WATCHDOG_BUFFER_MS + STALL_GUARD_EXTRA_MS;
    const guardTimerId = window.setTimeout(() => {
      void (async () => {
        const curState = stateRef.current;
        if (
          !curState ||
          curState.phase !== "torpedo_in_flight" ||
          curState.activeShot?.shotId !== activeShotId
        ) {
          return;
        }
        requestResync({ force: true, includeDb: false });
        const adopted = await (reconcileFromDatabaseRef.current?.() ?? Promise.resolve(false));
        if (adopted || !mountedRef.current || activeMatchIdRef.current !== matchRef.current?.id) {
          return;
        }
        const latestState = stateRef.current;
        if (
          latestState?.phase === "torpedo_in_flight" &&
          latestState.activeShot?.shotId === activeShotId
        ) {
          triggerTorpedoImpact(activeShotId, undefined, true);
        }
      })();
    }, stallGuardMs);

    return () => {
      window.clearTimeout(guardTimerId);
    };
  }, [activeShotId, activeShotTravelMs, isMatchActive, requestResync, triggerTorpedoImpact]);

  const isFlightActive =
    battleState?.phase === "torpedo_in_flight" && Boolean(battleState.activeShot);

  // Player actions
  const fireTorpedo = useCallback(
    (pairId: string) => {
      const curMatch = matchRef.current;
      const curState = stateRef.current;
      const role = myRoleRef.current;
      if (!curMatch || !curState || !role) return;
      if (curState.phase !== "attack_select" || curState.attackerRole !== role) return;

      const items = curMatch.settings_snapshot.items;
      const pair = items.find((i) => i.id === pairId);
      if (!pair) return;

      const defenseOptions = buildDefenseOptions(
        items,
        pairId,
        curMatch.settings_snapshot.defenseOptionCount,
      );
      const defenseOptionIds = defenseOptions.map((opt) => opt.id);
      const travelDurationMs = curMatch.settings_snapshot.torpedoTravelSeconds * 1000;
      const shotId = `shot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

      const next = launchTorpedo(curState, items, {
        pairId,
        shotId,
        defenseOptionIds,
        travelDurationMs,
      });
      if (next === curState) return;

      updateBattleState(next);
      const nowMs = performance.now();
      shotLaunchedPerfMsRef.current = nowMs;
      setFlightTiming({
        shotId,
        launchAtMs: nowMs,
        durationMs: travelDurationMs,
      });
      setIsDudLocked(false);

      emitSceneEffect({
        kind: "launch",
        shotId,
        fromRole: role,
        labelJa: pair.ja,
        durationMs: travelDurationMs,
      });

      scheduleShotTimers(shotId, travelDurationMs, false);

      realtimeRef.current?.send({
        type: "torpedo_launched",
        seq: next.seq,
        shotId,
        pairId,
        defenseOptionIds,
        attackerRole: role,
        travelDurationMs,
      });
    },
    [emitSceneEffect, scheduleShotTimers, updateBattleState],
  );

  const submitDefenseChoice = useCallback(
    (tappedPairId: string) => {
      const curMatch = matchRef.current;
      const curState = stateRef.current;
      const role = myRoleRef.current;
      if (!curMatch || !curState || !role) return;
      if (
        curState.phase !== "torpedo_in_flight" ||
        !curState.activeShot ||
        curState.attackerRole === role
      ) {
        return;
      }

      const nowMs = performance.now();
      const outcome = evaluateDefenseTap(
        curState,
        curMatch.settings_snapshot.items,
        tappedPairId,
        nowMs,
      );

      if (outcome === "ignored") return;

      const shot = curState.activeShot;

      if (outcome === "dud") {
        const next = applyDudTap(curState, { cooldownMs: DUD_COOLDOWN_MS, nowMs });
        updateBattleState(next);
        scheduleDudUnlock(DUD_COOLDOWN_MS);
        emitSceneEffect({
          kind: "dud",
          shotId: shot.shotId,
          defenderRole: role,
        });
        realtimeRef.current?.send({
          type: "dud_fired",
          seq: next.seq,
          shotId: shot.shotId,
          wrongPairId: tappedPairId,
          cooldownMs: DUD_COOLDOWN_MS,
        });
        return;
      }

      // Intercept success!
      clearTurnTimers();
      setFlightTiming(null);
      setIsDudLocked(false);
      lastResolvedShotRef.current = { shotId: shot.shotId, kind: "intercept" };
      const elapsedMs = Math.max(0, nowMs - shotLaunchedPerfMsRef.current);
      const progress = Math.min(0.95, Math.max(0.08, elapsedMs / shot.travelDurationMs));

      const next = applyInterceptSuccess(curState);
      updateBattleState(next);

      emitSceneEffect({
        kind: "intercept",
        shotId: shot.shotId,
        defenderRole: role,
        progress,
      });

      realtimeRef.current?.send({
        type: "intercept_success",
        seq: next.seq,
        shotId: shot.shotId,
        pairId: shot.pairId,
        elapsedMs,
        dudAttempts: shot.dudAttempts,
      });

      if (next.phase === "finished") {
        persistCompletion(curMatch, next);
      } else {
        checkpointBattleMatchState(curMatch.id, next);
      }
    },
    [clearTurnTimers, emitSceneEffect, persistCompletion, scheduleDudUnlock, updateBattleState],
  );

  const requestRematch = useCallback(async () => {
    const curMatch = matchRef.current;
    if (!curMatch || creatingRematch) return;
    setCreatingRematch(true);
    try {
      const nextMatch = await createBattleRematch(curMatch.id);
      await realtimeRef.current?.send({
        type: "rematch_created",
        previousMatchId: curMatch.id,
        nextMatchId: nextMatch.id,
      });
      onRematchNavRef.current(nextMatch.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start rematch.");
    } finally {
      setCreatingRematch(false);
    }
  }, [creatingRematch]);

  const requestMidGameRestart = useCallback(async () => {
    const curMatch = matchRef.current;
    const role = myRoleRef.current;
    if (!curMatch || !role || curMatch.status !== "active") return;

    const myName =
      role === "host" ? curMatch.host_name : (curMatch.guest_name ?? "Partner");
    const offer = { requesterRole: role, requesterName: myName };
    setRestartOffer(offer);
    await realtimeRef.current?.send({
      type: "restart_requested",
      requesterRole: role,
      requesterName: myName,
    });
  }, []);

  const cancelMidGameRestart = useCallback(async () => {
    const role = myRoleRef.current;
    setRestartOffer(null);
    if (!role) return;
    await realtimeRef.current?.send({
      type: "restart_cancelled",
      requesterRole: role,
    });
  }, []);

  const declineMidGameRestart = useCallback(async () => {
    const role = myRoleRef.current;
    setRestartOffer(null);
    if (!role) return;
    await realtimeRef.current?.send({
      type: "restart_declined",
      responderRole: role,
    });
  }, []);

  const acceptMidGameRestart = useCallback(async () => {
    const curMatch = matchRef.current;
    if (!curMatch || creatingRematch) return;
    setCreatingRematch(true);
    clearTurnTimers();
    try {
      await cancelBattleMatch(curMatch.id);
      const nextMatch = await createBattleRematch(curMatch.id);
      setRestartOffer(null);
      await realtimeRef.current?.send({
        type: "rematch_created",
        previousMatchId: curMatch.id,
        nextMatchId: nextMatch.id,
      });
      onRematchNavRef.current(nextMatch.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restart match.");
    } finally {
      setCreatingRematch(false);
    }
  }, [creatingRematch, clearTurnTimers]);

  const leaveMatch = useCallback(async () => {
    const curMatch = matchRef.current;
    const role = myRoleRef.current;
    if (!curMatch) return;
    if (curMatch.status === "waiting" || curMatch.status === "active") {
      if (role) {
        const myName =
          role === "host" ? curMatch.host_name : (curMatch.guest_name ?? "Partner");
        try {
          await realtimeRef.current?.send({
            type: "match_ended",
            leaverRole: role,
            leaverName: myName,
          });
        } catch {
          // Ignore broadcast failure when leaving
        }
      }
      try {
        await cancelBattleMatch(curMatch.id);
      } catch {
        // Ignore cancel failure when leaving
      }
    }
  }, []);

  // Derive ordered defense options from activeShot.defenseOptionIds
  const activeDefenseOptionIds = battleState?.activeShot?.defenseOptionIds;
  const activeDefensePairs: VocabPair[] = useMemo(() => {
    if (!match || !activeDefenseOptionIds) return [];
    const byId = new Map(match.settings_snapshot.items.map((item) => [item.id, item]));
    return activeDefenseOptionIds
      .map((id) => byId.get(id))
      .filter((item): item is VocabPair => Boolean(item));
  }, [match, activeDefenseOptionIds]);

  const itemsById = useMemo(() => {
    const map = new Map<string, VocabPair>();
    for (const item of match?.settings_snapshot.items ?? []) {
      map.set(item.id, item);
    }
    return map;
  }, [match]);

  const opponentId = myRole === "host" ? match?.guest_id : match?.host_id;
  const isOpponentOnline = Boolean(opponentId && onlineUserIds.includes(opponentId));

  const activeFlightTiming =
    isFlightActive && flightTiming && flightTiming.shotId === battleState?.activeShot?.shotId
      ? flightTiming
      : null;
  const dudCooldownEndsAtMs =
    isFlightActive && battleState?.activeShot && battleState.activeShot.dudCooldownUntilMs > 0
      ? battleState.activeShot.dudCooldownUntilMs
      : null;

  return {
    match,
    battleState,
    myRole,
    loading,
    error,
    channelStatus,
    isOpponentOnline,
    flightTiming: activeFlightTiming,
    dudCooldownEndsAtMs,
    isDudLocked: isFlightActive && isDudLocked,
    creatingRematch,
    restartOffer,
    partnerLeftName,
    isSinkingCinematic,
    activeDefensePairs,
    itemsById,
    fireTorpedo,
    submitDefenseChoice,
    requestRematch,
    requestMidGameRestart,
    cancelMidGameRestart,
    declineMidGameRestart,
    acceptMidGameRestart,
    leaveMatch,
    registerSceneListener,
  };
}
