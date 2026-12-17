import { useEffect } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import i18n from "../i18n";
import VocabBattleArena from "../components/vocabBattle/VocabBattleArena";
import { ToastProvider } from "../components/ui";
import {
  applyInterceptSuccess,
  applyTorpedoImpact,
  createInitialBattleState,
  launchTorpedo,
} from "../domain/vocabBattle/engine";
import {
  areBattleStatesEquivalent,
  shouldAdoptSyncedState,
} from "../domain/vocabBattle/sync";
import type {
  BattleBroadcastEvent,
  BattleSceneEffect,
  LiveBattleState,
  VocabBattleMatchRecord,
  VocabPair,
} from "../domain/vocabBattle/types";
import * as vocabBattleRepo from "../infrastructure/vocabBattleRepository";
import * as vocabBattleRealtime from "../infrastructure/vocabBattleRealtime";

const MATCH_ID = "11111111-1111-4111-8111-111111111111";
const TEACHER_ID = "22222222-2222-4222-8222-222222222222";
const HOST_ID = "33333333-3333-4333-8333-333333333333";
const GUEST_ID = "44444444-4444-4444-8444-444444444444";

const SAMPLE_ITEMS: VocabPair[] = [
  { id: "p-1", ja: "～しないといけない", en: "have to" },
  { id: "p-2", ja: "私は～が欲しい", en: "I want" },
  { id: "p-3", ja: "走った", en: "ran" },
  { id: "p-4", ja: "勉強するつもりだ", en: "will study" },
];

const testMockState: {
  sceneEffects: BattleSceneEffect[];
  broadcastHandler: ((event: BattleBroadcastEvent) => void) | null;
  statusHandler: ((status: string) => void) | null;
  sentEvents: BattleBroadcastEvent[];
} = {
  sceneEffects: [],
  broadcastHandler: null,
  statusHandler: null,
  sentEvents: [],
};

vi.mock("../components/vocabBattle/three/BattleCanvas3D", () => ({
  default: function MockBattleCanvas3D(props: {
    registerSceneListener: (listener: ((effect: BattleSceneEffect) => void) | null) => void;
  }) {
    const { registerSceneListener } = props;

    useEffect(() => {
      registerSceneListener((effect) => {
        testMockState.sceneEffects.push(effect);
      });
      return () => registerSceneListener(null);
    }, [registerSceneListener]);

    return <div data-testid="mock-battle-canvas" />;
  },
}));

vi.mock("../infrastructure/vocabBattleRepository", () => ({
  fetchBattleMatchById: vi.fn(),
  fetchBattleMatchStatus: vi.fn(),
  completeBattleMatch: vi.fn(),
  checkpointBattleMatchState: vi.fn(),
  createBattleRematch: vi.fn(),
  cancelBattleMatch: vi.fn(),
}));

vi.mock("../infrastructure/vocabBattleRealtime", () => ({
  subscribeVocabBattleChannel: vi.fn(),
}));

function makeMatch(overrides: Partial<VocabBattleMatchRecord> = {}): VocabBattleMatchRecord {
  const shipHealth = overrides.settings_snapshot?.shipHealth ?? 5;
  const items = overrides.settings_snapshot?.items ?? SAMPLE_ITEMS;

  return {
    id: MATCH_ID,
    pin: "9MQX",
    teacher_id: TEACHER_ID,
    school_id: null,
    vocab_list_id: "55555555-5555-4555-8555-555555555555",
    vocab_list_title: "Vocab Battle Verbs",
    game_mode: "battleship",
    host_id: HOST_ID,
    host_name: "Yuzuha Shio",
    guest_id: GUEST_ID,
    guest_name: "Riko Omori",
    status: "active",
    settings_snapshot: {
      torpedoTravelSeconds: 8,
      shipHealth,
      defenseOptionCount: 0,
      items,
    },
    live_state: createInitialBattleState({
      items,
      shipHealth,
      attackerRole: "host",
    }),
    winner_id: null,
    host_hp_remaining: shipHealth,
    guest_hp_remaining: shipHealth,
    host_shots_fired: 0,
    guest_shots_fired: 0,
    host_intercepts: 0,
    guest_intercepts: 0,
    host_duds: 0,
    guest_duds: 0,
    total_turns: 0,
    rematch_of_id: null,
    created_at: "2026-12-17T10:07:29Z",
    started_at: "2026-12-17T10:07:53Z",
    completed_at: null,
    ...overrides,
  };
}

async function flushMicrotasks(rounds = 8) {
  await act(async () => {
    for (let i = 0; i < rounds; i++) {
      await Promise.resolve();
    }
  });
}

function renderArena(userId: string) {
  const router = createMemoryRouter(
    [
      {
        path: "/student/vocab-battle/:matchId",
        element: (
          <ToastProvider>
            <VocabBattleArena
              appState={{
                currentUser: {
                  id: userId,
                  name: userId === HOST_ID ? "Yuzuha Shio" : "Riko Omori",
                },
              }}
            />
          </ToastProvider>
        ),
      },
      { path: "/student/vocab-battle", element: <div>Lobby</div> },
      { path: "/student", element: <div>Main Menu</div> },
    ],
    { initialEntries: [`/student/vocab-battle/${MATCH_ID}`] },
  );

  return render(<RouterProvider router={router} />);
}

describe("vocabBattle domain sync rules", () => {
  it("ignores local-only dudCooldownUntilMs when checking state equivalence", () => {
    const base = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 5,
      attackerRole: "host",
    });
    const launchedA = launchTorpedo(base, SAMPLE_ITEMS, {
      pairId: "p-1",
      shotId: "shot-1",
      defenseOptionIds: ["p-1", "p-2"],
      travelDurationMs: 8000,
    });
    const launchedB: LiveBattleState = {
      ...launchedA,
      activeShot: launchedA.activeShot
        ? { ...launchedA.activeShot, dudCooldownUntilMs: 99999 }
        : null,
    };

    expect(areBattleStatesEquivalent(launchedA, launchedB)).toBe(true);
    expect(shouldAdoptSyncedState(launchedA, launchedB, "host", "guest")).toBe(false);
  });

  it("converges deterministically in favor of defender intercept on equal-seq split-brain", () => {
    const base = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 5,
      attackerRole: "guest",
    });
    const inFlight = launchTorpedo(base, SAMPLE_ITEMS, {
      pairId: "p-2",
      shotId: "shot-iwant",
      defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
      travelDurationMs: 8000,
    });

    // Host intercepted -> seq 3, hostIntercepts 1, hostHp 5
    const hostIntercepted = applyInterceptSuccess(inFlight);
    // Guest watchdog timed out -> seq 3, hostIntercepts 0, hostHp 4
    const guestTimedOut = applyTorpedoImpact(inFlight);

    expect(hostIntercepted.seq).toBe(guestTimedOut.seq);

    // Guest must adopt Host's intercept; Host must reject Guest's timeout (no oscillation)
    expect(shouldAdoptSyncedState(guestTimedOut, hostIntercepted, "host", "guest")).toBe(true);
    expect(shouldAdoptSyncedState(hostIntercepted, guestTimedOut, "guest", "host")).toBe(false);
  });

  it("breaks equal-seq equal-intercept ties canonically (db > host > guest) without oscillation", () => {
    const hostBranch = {
      ...createInitialBattleState({ items: SAMPLE_ITEMS, shipHealth: 5, attackerRole: "host" }),
      seq: 10,
      hostHp: 4,
    };
    const guestBranch = {
      ...createInitialBattleState({ items: SAMPLE_ITEMS, shipHealth: 5, attackerRole: "guest" }),
      seq: 10,
      guestHp: 4,
    };

    expect(shouldAdoptSyncedState(guestBranch, hostBranch, "host", "guest")).toBe(true);
    expect(shouldAdoptSyncedState(hostBranch, guestBranch, "guest", "host")).toBe(false);
    expect(shouldAdoptSyncedState(hostBranch, guestBranch, "db", "host")).toBe(true);
  });

  it("never regresses out of a finished state", () => {
    const active = {
      ...createInitialBattleState({ items: SAMPLE_ITEMS, shipHealth: 5, attackerRole: "host" }),
      seq: 20,
    };
    const finished: LiveBattleState = {
      ...active,
      seq: 18,
      phase: "finished",
      hostHp: 0,
      winnerRole: "guest",
      finishReason: "ship_sunk",
    };

    expect(shouldAdoptSyncedState(finished, active, "host", "guest")).toBe(false);
    expect(shouldAdoptSyncedState(active, finished, "db", "host")).toBe(true);
  });
});

describe("VocabBattleArena desync & deadlock regression suite", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: false });
    await i18n.changeLanguage("en");

    testMockState.sceneEffects = [];
    testMockState.broadcastHandler = null;
    testMockState.statusHandler = null;
    testMockState.sentEvents = [];

    vi.mocked(vocabBattleRepo.checkpointBattleMatchState).mockResolvedValue(undefined);
    vi.mocked(vocabBattleRepo.completeBattleMatch).mockImplementation(
      async ({ matchId, winnerId, liveState }) =>
        makeMatch({
          id: matchId,
          status: "completed",
          winner_id: winnerId,
          live_state: liveState,
        }),
    );

    vi.mocked(vocabBattleRealtime.subscribeVocabBattleChannel).mockImplementation((opts) => {
      testMockState.broadcastHandler = opts.onEvent;
      testMockState.statusHandler = opts.onStatusChange ?? null;
      queueMicrotask(() => {
        opts.onStatusChange?.("SUBSCRIBED");
      });
      return {
        send: vi.fn(async (event: BattleBroadcastEvent) => {
          testMockState.sentEvents.push(event);
        }),
        unsubscribe: vi.fn(async () => undefined),
      };
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not snap timer to 0.0s or kill attacker watchdog when a conflicting torpedo_launched arrives mid-flight", async () => {
    const initialMatch = makeMatch();
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(initialMatch);

    renderArena(HOST_ID);
    await flushMicrotasks();

    // Host fires "～しないといけない" (seq 2)
    fireEvent.click(screen.getByRole("button", { name: "～しないといけない" }));
    expect(screen.getByText("Torpedo in flight!")).toBeInTheDocument();
    expect(screen.queryByText("0.0s")).not.toBeInTheDocument();

    const launchedEvent = testMockState.sentEvents.find((e) => e.type === "torpedo_launched");
    expect(launchedEvent?.type).toBe("torpedo_launched");

    testMockState.sentEvents = [];
    const launchEffectsBefore = testMockState.sceneEffects.filter((e) => e.kind === "launch").length;

    // Advance 1s into flight, then inject an out-of-phase higher-seq launch from Guest (the exact 9MQX bug!)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    act(() => {
      testMockState.broadcastHandler?.({
        type: "torpedo_launched",
        seq: 3,
        shotId: "shot-guest-ran",
        pairId: "p-3",
        defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
        attackerRole: "guest",
        travelDurationMs: 8000,
      });
    });

    // Must NOT snap immediately to 0.0s, must NOT emit rogue launch effect, and must request resync
    expect(screen.queryByText("0.0s")).not.toBeInTheDocument();
    expect(testMockState.sceneEffects.filter((e) => e.kind === "launch")).toHaveLength(
      launchEffectsBefore,
    );
    expect(testMockState.sentEvents.some((e) => e.type === "sync_request")).toBe(true);

    // Even if Guest never replies, Host's original 9.6s watchdog must still fire and resolve the shot!
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8600);
    });
    await flushMicrotasks();

    expect(testMockState.sentEvents.some((e) => e.type === "torpedo_impact")).toBe(true);
    expect(screen.getByText("Direct hit! (-1 HP)")).toBeInTheDocument();
  });

  it("attacker watchdog reconciles DB checkpoint before declaring a false hit when intercept_success was dropped", async () => {
    const startState = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 5,
      attackerRole: "guest",
    });
    const initialMatch = makeMatch({
      settings_snapshot: {
        torpedoTravelSeconds: 4,
        shipHealth: 5,
        defenseOptionCount: 0,
        items: SAMPLE_ITEMS,
      },
      live_state: startState,
    });

    // First call loads match; second call (attacker watchdog DB check) returns Host's intercept checkpoint
    const interceptedByHostState = applyInterceptSuccess(
      launchTorpedo(startState, SAMPLE_ITEMS, {
        pairId: "p-2",
        shotId: "shot-persisted",
        defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
        travelDurationMs: 4000,
      }),
    );

    vi.mocked(vocabBattleRepo.fetchBattleMatchById)
      .mockResolvedValueOnce(initialMatch)
      .mockResolvedValue(
        makeMatch({
          settings_snapshot: initialMatch.settings_snapshot,
          live_state: interceptedByHostState,
          host_hp_remaining: 5,
          guest_hp_remaining: 5,
          host_intercepts: 1,
        }),
      );

    renderArena(GUEST_ID);
    await flushMicrotasks();

    // Guest fires "私は～が欲しい" (seq 2); Host intercepts and checkpoints seq 3, but broadcast is dropped
    fireEvent.click(screen.getByRole("button", { name: "私は～が欲しい" }));
    expect(screen.getByText("Torpedo in flight!")).toBeInTheDocument();

    testMockState.sentEvents = [];

    // Advance past 4000ms flight + 1600ms attacker watchdog
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5600);
    });
    await flushMicrotasks();

    // Guest must have reconciled from DB to Host's turn without firing a false torpedo_impact
    expect(testMockState.sentEvents.some((e) => e.type === "torpedo_impact")).toBe(false);
    expect(screen.getByText("Stand By — Defense Deck")).toBeInTheDocument();
    expect(screen.getAllByText("5/5")).toHaveLength(2);
  });

  it("heals an equal-seq race when defender intercepted and attacker watchdog fired a false impact", async () => {
    const startState = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 5,
      attackerRole: "guest",
    });
    const inFlightState = launchTorpedo(startState, SAMPLE_ITEMS, {
      pairId: "p-2",
      shotId: "shot-race",
      defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
      travelDurationMs: 8000,
    });
    const hostIntercepted = applyInterceptSuccess(inFlightState);
    const guestTimedOut = applyTorpedoImpact(inFlightState);

    // Mount Guest stuck in learning_pause after false watchdog hit (seq 3, hostHp 4)
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(
      makeMatch({ live_state: guestTimedOut }),
    );

    renderArena(GUEST_ID);
    await flushMicrotasks();

    expect(screen.getByText("Direct hit! (-1 HP)")).toBeInTheDocument();
    expect(screen.getByText("4/5")).toBeInTheDocument();

    // Host pushes equal-seq sync_state with the legitimate intercept (seq 3, hostHp 5)
    act(() => {
      testMockState.broadcastHandler?.({
        type: "sync_state",
        state: hostIntercepted,
        shotElapsedMs: null,
        senderRole: "host",
      });
    });

    // Guest heals immediately to 5/5 HP and Stand By (Host's attack turn)
    expect(screen.queryByText("Direct hit! (-1 HP)")).not.toBeInTheDocument();
    expect(screen.getByText("Stand By — Defense Deck")).toBeInTheDocument();
    expect(screen.getAllByText("5/5")).toHaveLength(2);
  });

  it("proactively pushes sync_state when a conflicting torpedo_impact arrives after local intercept", async () => {
    const startState = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 5,
      attackerRole: "guest",
    });
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(
      makeMatch({ live_state: startState }),
    );

    renderArena(HOST_ID);
    await flushMicrotasks();

    // Guest launches p-2 ("I want")
    act(() => {
      testMockState.broadcastHandler?.({
        type: "torpedo_launched",
        seq: 2,
        shotId: "shot-iwant",
        pairId: "p-2",
        defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
        attackerRole: "guest",
        travelDurationMs: 8000,
      });
    });

    // Host intercepts locally
    fireEvent.click(screen.getByRole("button", { name: "I want" }));
    expect(screen.getByText("Your Attack Turn")).toBeInTheDocument();

    testMockState.sentEvents = [];

    // Attacker's speculative watchdog impact arrives for the same shot
    act(() => {
      testMockState.broadcastHandler?.({
        type: "torpedo_impact",
        seq: 3,
        shotId: "shot-iwant",
        pairId: "p-2",
        dudAttempts: 0,
      });
    });

    // Host stays on its turn and pushes authoritative sync_state back to heal Guest
    expect(screen.getByText("Your Attack Turn")).toBeInTheDocument();
    expect(screen.getAllByText("5/5")).toHaveLength(2);
    const syncEvent = testMockState.sentEvents.find((e) => e.type === "sync_state");
    expect(syncEvent).toBeDefined();
    if (syncEvent?.type === "sync_state") {
      expect(syncEvent.senderRole).toBe("host");
      expect(syncEvent.state.hostIntercepts).toBe(1);
    }
  });

  it("smoothly accepts torpedo_launched when attacker finished learning_pause slightly earlier", async () => {
    const startState = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 5,
      attackerRole: "host",
    });
    const learningPauseState = applyTorpedoImpact(
      launchTorpedo(startState, SAMPLE_ITEMS, {
        pairId: "p-1",
        shotId: "shot-1",
        defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
        travelDurationMs: 8000,
      }),
    );

    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(
      makeMatch({ live_state: learningPauseState }),
    );

    renderArena(GUEST_ID);
    await flushMicrotasks();

    expect(screen.getByText("Your ship was hit! (-1 HP)")).toBeInTheDocument();

    // Host's learning_pause timer ended first (seq 4) and Host immediately launched p-2 (seq 5)
    act(() => {
      testMockState.broadcastHandler?.({
        type: "torpedo_launched",
        seq: 5,
        shotId: "shot-2",
        pairId: "p-2",
        defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
        attackerRole: "host",
        travelDurationMs: 8000,
      });
    });

    expect(screen.getByText("DEFEND YOUR SHIP!")).toBeInTheDocument();
    expect(screen.getByText("私は～が欲しい")).toBeInTheDocument();
  });

  it("handles duplicate retries of torpedo_launched and dud_fired idempotently", async () => {
    const startState = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 5,
      attackerRole: "host",
    });
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(
      makeMatch({ live_state: startState }),
    );

    renderArena(GUEST_ID);
    await flushMicrotasks();

    const launchEvt: BattleBroadcastEvent = {
      type: "torpedo_launched",
      seq: 2,
      shotId: "shot-dup",
      pairId: "p-1",
      defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
      attackerRole: "host",
      travelDurationMs: 8000,
    };

    act(() => {
      testMockState.broadcastHandler?.(launchEvt);
      testMockState.broadcastHandler?.(launchEvt);
    });

    expect(testMockState.sceneEffects.filter((e) => e.kind === "launch")).toHaveLength(1);

    const dudEvt: BattleBroadcastEvent = {
      type: "dud_fired",
      seq: 3,
      shotId: "shot-dup",
      wrongPairId: "p-2",
      cooldownMs: 1500,
    };

    act(() => {
      testMockState.broadcastHandler?.(dudEvt);
      testMockState.broadcastHandler?.(dudEvt);
    });

    expect(testMockState.sceneEffects.filter((e) => e.kind === "dud")).toHaveLength(1);
  });

  it("reconciles state from DB on Realtime reconnect and mobile online wake-up", async () => {
    const initialMatch = makeMatch();
    const cancelledMatch = makeMatch({ status: "cancelled" });

    vi.mocked(vocabBattleRepo.fetchBattleMatchById)
      .mockResolvedValueOnce(initialMatch)
      .mockResolvedValueOnce(cancelledMatch);

    renderArena(HOST_ID);
    await flushMicrotasks();

    expect(screen.getByText("Your Attack Turn")).toBeInTheDocument();
    testMockState.sentEvents = [];

    // Simulate a WebSocket reconnect (second SUBSCRIBED callback)
    act(() => {
      testMockState.statusHandler?.("SUBSCRIBED");
    });
    await flushMicrotasks();

    expect(testMockState.sentEvents.some((e) => e.type === "sync_request")).toBe(true);
    expect(screen.getByText("Match ended")).toBeInTheDocument();
  });
});
