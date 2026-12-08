import { useEffect } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import i18n from "../i18n";
import VocabBattleArena from "../components/vocabBattle/VocabBattleArena";
import { ToastProvider } from "../components/ui";
import { SHIP_SINKING_DURATION_MS, createInitialBattleState } from "../domain/vocabBattle/engine";
import type {
  BattleBroadcastEvent,
  BattleSceneEffect,
  PlayerRole,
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
  { id: "p-1", ja: "走る", en: "run" },
  { id: "p-2", ja: "泳ぐ", en: "swim" },
];

const testMockState: {
  sceneEffects: BattleSceneEffect[];
  settledSunkRoles: Array<PlayerRole | null | undefined>;
  broadcastHandler: ((event: BattleBroadcastEvent) => void) | null;
  sentEvents: BattleBroadcastEvent[];
  activeMatchSnapshot: VocabBattleMatchRecord["settings_snapshot"] | null;
} = {
  sceneEffects: [],
  settledSunkRoles: [],
  broadcastHandler: null,
  sentEvents: [],
  activeMatchSnapshot: null,
};

vi.mock("../components/vocabBattle/three/BattleCanvas3D", () => ({
  default: function MockBattleCanvas3D(props: {
    settledSunkRole?: PlayerRole | null;
    registerSceneListener: (listener: ((effect: BattleSceneEffect) => void) | null) => void;
  }) {
    const { registerSceneListener, settledSunkRole } = props;

    useEffect(() => {
      registerSceneListener((effect) => {
        testMockState.sceneEffects.push(effect);
      });
      return () => registerSceneListener(null);
    }, [registerSceneListener]);

    useEffect(() => {
      testMockState.settledSunkRoles.push(settledSunkRole);
    }, [settledSunkRole]);

    return (
      <div
        data-testid="mock-battle-canvas"
        data-settled-sunk-role={settledSunkRole ?? ""}
      />
    );
  },
}));

vi.mock("../infrastructure/vocabBattleRepository", () => ({
  fetchBattleMatchById: vi.fn(),
  completeBattleMatch: vi.fn(),
  checkpointBattleMatchState: vi.fn(),
  createBattleRematch: vi.fn(),
  cancelBattleMatch: vi.fn(),
}));

vi.mock("../infrastructure/vocabBattleRealtime", () => ({
  subscribeVocabBattleChannel: vi.fn(),
}));

function makeMatch(overrides: Partial<VocabBattleMatchRecord> = {}): VocabBattleMatchRecord {
  const shipHealth = overrides.settings_snapshot?.shipHealth ?? 1;
  const items = overrides.settings_snapshot?.items ?? SAMPLE_ITEMS;

  return {
    id: MATCH_ID,
    pin: "AB23",
    teacher_id: TEACHER_ID,
    school_id: null,
    vocab_list_id: "55555555-5555-4555-8555-555555555555",
    vocab_list_title: "Action Verbs",
    game_mode: "battleship",
    host_id: HOST_ID,
    host_name: "Host Player",
    guest_id: GUEST_ID,
    guest_name: "Partner",
    status: "active",
    settings_snapshot: {
      torpedoTravelSeconds: 4,
      shipHealth,
      defenseOptionCount: 4,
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
    created_at: "2026-12-08T10:00:00Z",
    started_at: "2026-12-08T10:01:00Z",
    completed_at: null,
    ...overrides,
  };
}

async function flushMicrotasks(rounds = 6) {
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
                  name: userId === HOST_ID ? "Host Player" : "Partner",
                },
              }}
            />
          </ToastProvider>
        ),
      },
      {
        path: "/student/vocab-battle",
        element: <div>Lobby</div>,
      },
      {
        path: "/student",
        element: <div>Main Menu</div>,
      },
    ],
    { initialEntries: [`/student/vocab-battle/${MATCH_ID}`] },
  );

  return render(<RouterProvider router={router} />);
}

describe("VocabBattleArena sinking cinematic transition", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: false });
    await i18n.changeLanguage("en");

    testMockState.sceneEffects = [];
    testMockState.settledSunkRoles = [];
    testMockState.broadcastHandler = null;
    testMockState.sentEvents = [];
    testMockState.activeMatchSnapshot = null;

    vi.mocked(vocabBattleRepo.checkpointBattleMatchState).mockResolvedValue(undefined);
    vi.mocked(vocabBattleRepo.completeBattleMatch).mockImplementation(async ({ matchId, winnerId, liveState }) =>
      makeMatch({
        id: matchId,
        status: "completed",
        winner_id: winnerId,
        ...(testMockState.activeMatchSnapshot
          ? { settings_snapshot: testMockState.activeMatchSnapshot }
          : {}),
        host_hp_remaining: liveState.hostHp,
        guest_hp_remaining: liveState.guestHp,
        host_shots_fired: liveState.hostShotsFired,
        guest_shots_fired: liveState.guestShotsFired,
        host_intercepts: liveState.hostIntercepts,
        guest_intercepts: liveState.guestIntercepts,
        host_duds: liveState.hostDuds,
        guest_duds: liveState.guestDuds,
        total_turns: liveState.totalTurns,
        live_state: liveState,
      }),
    );

    vi.mocked(vocabBattleRealtime.subscribeVocabBattleChannel).mockImplementation((opts) => {
      testMockState.broadcastHandler = opts.onEvent;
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

  it("plays the sinking animation before showing results on the defender screen", async () => {
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(makeMatch());

    renderArena(GUEST_ID);
    await flushMicrotasks();

    expect(screen.getByText("Stand By — Defense Deck")).toBeInTheDocument();

    act(() => {
      testMockState.broadcastHandler?.({
        type: "torpedo_launched",
        seq: 2,
        shotId: "shot-lethal-def",
        pairId: "p-1",
        defenseOptionIds: ["p-1", "p-2"],
        attackerRole: "host",
        travelDurationMs: 4000,
      });
    });

    expect(screen.getByText("DEFEND YOUR SHIP!")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    await flushMicrotasks();

    expect(testMockState.sceneEffects).toContainEqual({
      kind: "impact",
      shotId: "shot-lethal-def",
      defenderRole: "guest",
      sunk: true,
    });
    expect(vocabBattleRepo.completeBattleMatch).toHaveBeenCalledTimes(1);
    expect(testMockState.sentEvents.some((e) => e.type === "torpedo_impact")).toBe(true);

    // Results card and option buttons must stay hidden during the sinking sequence
    expect(screen.queryByText("Instant Rematch")).not.toBeInTheDocument();
    expect(screen.queryByText("Ship Sunk — Good Duel!")).not.toBeInTheDocument();
    expect(screen.getByText("Your battleship is going down!")).toBeInTheDocument();
    expect(screen.getByText("Hull Breached — Going Down!")).toBeInTheDocument();
    expect(screen.getByText("Your battleship is sinking!")).toBeInTheDocument();
    expect(screen.getByText("走る")).toBeInTheDocument();
    expect(screen.getByText("run")).toBeInTheDocument();

    // Still hidden 100ms before sinking duration completes
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIP_SINKING_DURATION_MS - 100);
    });
    expect(screen.queryByText("Instant Rematch")).not.toBeInTheDocument();

    // Transition to results card and option buttons once sinking completes
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByText("Ship Sunk — Good Duel!")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Instant Rematch/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Back to Vocab Battle/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Return to Main Menu/i })).toBeInTheDocument();
    expect(screen.getByTestId("mock-battle-canvas")).toHaveAttribute(
      "data-settled-sunk-role",
      "guest",
    );
  });

  it("plays the sinking animation before showing results on the attacker screen", async () => {
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(makeMatch());

    renderArena(HOST_ID);
    await flushMicrotasks();

    fireEvent.click(screen.getByRole("button", { name: "走る" }));
    const launchedEvent = testMockState.sentEvents.find((e) => e.type === "torpedo_launched");
    expect(launchedEvent).toBeDefined();
    if (!launchedEvent || launchedEvent.type !== "torpedo_launched") {
      throw new Error("Expected torpedo_launched event");
    }

    act(() => {
      testMockState.broadcastHandler?.({
        type: "torpedo_impact",
        seq: 3,
        shotId: launchedEvent.shotId,
        pairId: "p-1",
        dudAttempts: 0,
      });
    });
    await flushMicrotasks();

    expect(testMockState.sceneEffects).toContainEqual({
      kind: "impact",
      shotId: launchedEvent.shotId,
      defenderRole: "guest",
      sunk: true,
    });
    expect(vocabBattleRepo.completeBattleMatch).toHaveBeenCalledTimes(1);

    // Results card must wait for the sinking animation to finish
    expect(screen.queryByText("Victory!")).not.toBeInTheDocument();
    expect(screen.queryByText("Instant Rematch")).not.toBeInTheDocument();
    expect(screen.getByText("Partner's battleship is sinking!")).toBeInTheDocument();
    expect(screen.getByText("Direct Hit — Battleship Sunk!")).toBeInTheDocument();
    expect(screen.getByText("Partner's ship is going down!")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIP_SINKING_DURATION_MS);
    });

    expect(screen.getByText("Victory!")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Instant Rematch/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Back to Vocab Battle/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Return to Main Menu/i })).toBeInTheDocument();
  });

  it("shows the results modal immediately on non-sinking ammo_depleted finish", async () => {
    const items: VocabPair[] = [{ id: "p-1", ja: "走る", en: "run" }];
    const baseState = createInitialBattleState({
      items,
      shipHealth: 5,
      attackerRole: "host",
    });
    const finalAmmoState = {
      ...baseState,
      hostHp: 5,
      guestHp: 5,
      hostIntercepts: 1,
      guestIntercepts: 0,
      hostAmmoIds: ["p-1"],
      guestAmmoIds: [],
    };
    const matchSnapshot = {
      torpedoTravelSeconds: 4,
      shipHealth: 5,
      defenseOptionCount: 4,
      items,
    };
    testMockState.activeMatchSnapshot = matchSnapshot;
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(
      makeMatch({
        settings_snapshot: matchSnapshot,
        live_state: finalAmmoState,
        host_hp_remaining: 5,
        guest_hp_remaining: 5,
      }),
    );

    renderArena(HOST_ID);
    await flushMicrotasks();

    fireEvent.click(screen.getByRole("button", { name: "走る" }));
    const launchedEvent = testMockState.sentEvents.find((e) => e.type === "torpedo_launched");
    expect(launchedEvent).toBeDefined();
    if (!launchedEvent || launchedEvent.type !== "torpedo_launched") {
      throw new Error("Expected torpedo_launched event");
    }

    act(() => {
      testMockState.broadcastHandler?.({
        type: "intercept_success",
        seq: 3,
        shotId: launchedEvent.shotId,
        pairId: "p-1",
        elapsedMs: 900,
        dudAttempts: 0,
      });
    });
    await flushMicrotasks();

    expect(screen.getByText("Draw — Even Match!")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Instant Rematch/i })).toBeInTheDocument();
  });

  it("shows the results modal immediately when loading an already-completed ship_sunk match", async () => {
    const baseState = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 3,
      attackerRole: "host",
    });
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(
      makeMatch({
        status: "completed",
        winner_id: HOST_ID,
        host_hp_remaining: 3,
        guest_hp_remaining: 0,
        settings_snapshot: {
          torpedoTravelSeconds: 4,
          shipHealth: 3,
          defenseOptionCount: 4,
          items: SAMPLE_ITEMS,
        },
        live_state: {
          ...baseState,
          seq: 8,
          phase: "finished",
          hostHp: 3,
          guestHp: 0,
          winnerRole: "host",
          finishReason: "ship_sunk",
        },
      }),
    );

    renderArena(HOST_ID);
    await flushMicrotasks();

    expect(screen.getByText("Victory!")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Instant Rematch/i })).toBeInTheDocument();
    expect(screen.getByTestId("mock-battle-canvas")).toHaveAttribute(
      "data-settled-sunk-role",
      "guest",
    );
  });

  it("plays the sinking cinematic on catch-up sync_state transitioning from active to ship_sunk", async () => {
    vi.mocked(vocabBattleRepo.fetchBattleMatchById).mockResolvedValue(makeMatch());

    renderArena(HOST_ID);
    await flushMicrotasks();

    const baseState = createInitialBattleState({
      items: SAMPLE_ITEMS,
      shipHealth: 1,
      attackerRole: "host",
    });

    act(() => {
      testMockState.broadcastHandler?.({
        type: "sync_state",
        shotElapsedMs: null,
        state: {
          ...baseState,
          seq: 4,
          phase: "finished",
          hostHp: 1,
          guestHp: 0,
          winnerRole: "host",
          finishReason: "ship_sunk",
          lastMissedPair: {
            pairId: "p-1",
            ja: "走る",
            en: "run",
            defenderRole: "guest",
            attackerRole: "host",
            dudAttempts: 0,
          },
        },
      });
    });

    expect(testMockState.sceneEffects).toContainEqual({
      kind: "impact",
      shotId: "sync-sink-4",
      defenderRole: "guest",
      sunk: true,
    });
    expect(screen.queryByText("Victory!")).not.toBeInTheDocument();
    expect(screen.getByText("Direct Hit — Battleship Sunk!")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SHIP_SINKING_DURATION_MS);
    });

    expect(screen.getByText("Victory!")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Instant Rematch/i })).toBeInTheDocument();
  });
});
