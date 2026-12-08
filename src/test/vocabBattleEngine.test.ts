import { describe, it, expect } from "vitest";
import {
  DUD_COOLDOWN_MS,
  MAX_CONSECUTIVE_SHOTS,
  SHIP_SINKING_DURATION_MS,
  applyDudTap,
  applyInterceptSuccess,
  applyTorpedoImpact,
  buildDefenseOptions,
  createInitialBattleState,
  evaluateDefenseTap,
  finishLearningPause,
  launchTorpedo,
  resolveAmmoDepletedWinner,
} from "../domain/vocabBattle/engine";
import type { VocabPair } from "../schemas/vocabBattle";

function makePairs(count: number): VocabPair[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p-${idx + 1}`,
    ja: `単語${idx + 1}`,
    en: `word-${idx + 1}`,
  }));
}

describe("vocabBattle engine", () => {
  describe("buildDefenseOptions", () => {
    it("returns exact preset counts (6, 8, 10, 12, 14) and always includes the target", () => {
      const items = makePairs(50);
      const targetId = "p-17";

      for (const preset of [6, 8, 10, 12, 14]) {
        const options = buildDefenseOptions(items, targetId, preset);
        expect(options).toHaveLength(preset);
        expect(options.some((o) => o.id === targetId)).toBe(true);
        const uniqueIds = new Set(options.map((o) => o.id));
        expect(uniqueIds.size).toBe(preset);
      }
    });

    it("returns all items when defenseOptionCount is 0 (All)", () => {
      const items = makePairs(25);
      const options = buildDefenseOptions(items, "p-3", 0);
      expect(options).toHaveLength(25);
      expect(options.some((o) => o.id === "p-3")).toBe(true);
    });

    it("caps gracefully when the list is smaller than defenseOptionCount", () => {
      const items = makePairs(7);
      const options = buildDefenseOptions(items, "p-2", 15);
      expect(options).toHaveLength(7);
      expect(options.some((o) => o.id === "p-2")).toBe(true);
    });
  });

  describe("finite artillery and end-of-deck resolution", () => {
    it("resolves ammo-depleted winners by HP, then fewest duds, then intercepts, then Draw", () => {
      // 1. Higher HP wins regardless of duds or intercepts
      expect(
        resolveAmmoDepletedWinner({
          hostHp: 4,
          guestHp: 2,
          hostDuds: 10,
          guestDuds: 0,
          hostIntercepts: 10,
          guestIntercepts: 20,
        }),
      ).toBe("host");

      expect(
        resolveAmmoDepletedWinner({
          hostHp: 2,
          guestHp: 5,
          hostDuds: 0,
          guestDuds: 8,
          hostIntercepts: 20,
          guestIntercepts: 10,
        }),
      ).toBe("guest");

      // 2. Tied HP -> fewest duds wins even with fewer intercepts
      expect(
        resolveAmmoDepletedWinner({
          hostHp: 5,
          guestHp: 5,
          hostDuds: 1,
          guestDuds: 3,
          hostIntercepts: 10,
          guestIntercepts: 20,
        }),
      ).toBe("host");

      expect(
        resolveAmmoDepletedWinner({
          hostHp: 4,
          guestHp: 4,
          hostDuds: 2,
          guestDuds: 0,
          hostIntercepts: 20,
          guestIntercepts: 10,
        }),
      ).toBe("guest");

      // 3. Tied HP and tied duds -> higher intercepts wins
      expect(
        resolveAmmoDepletedWinner({
          hostHp: 3,
          guestHp: 3,
          hostDuds: 2,
          guestDuds: 2,
          hostIntercepts: 15,
          guestIntercepts: 14,
        }),
      ).toBe("host");

      expect(
        resolveAmmoDepletedWinner({
          hostHp: 3,
          guestHp: 3,
          hostDuds: 2,
          guestDuds: 2,
          hostIntercepts: 14,
          guestIntercepts: 15,
        }),
      ).toBe("guest");

      // 4. Tied HP, tied duds, and tied intercepts -> Draw
      expect(
        resolveAmmoDepletedWinner({
          hostHp: 5,
          guestHp: 5,
          hostDuds: 0,
          guestDuds: 0,
          hostIntercepts: 23,
          guestIntercepts: 23,
        }),
      ).toBeNull();
    });

    it("breaks an equal-HP, equal-intercept finish using fewest duds fired", () => {
      const items = makePairs(2);
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });

      // Turn 1: Host fires p-1 -> Guest fires 1 dud, then intercepts
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "d-1",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      state = applyDudTap(state, { cooldownMs: DUD_COOLDOWN_MS, nowMs: 1000 });
      expect(state.guestDuds).toBe(1);
      expect(state.hostDuds).toBe(0);
      state = applyInterceptSuccess(state);

      // Turn 2: Guest fires p-1 -> Host intercepts cleanly (0 duds)
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "d-2",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      state = applyInterceptSuccess(state);

      // Turn 3: Host fires last word p-2 -> Guest intercepts cleanly
      state = launchTorpedo(state, items, {
        pairId: "p-2",
        shotId: "d-3",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      state = applyInterceptSuccess(state);

      // Turn 4: Guest fires last word p-2 -> Host intercepts cleanly -> Host has 0 ammo -> ends!
      state = launchTorpedo(state, items, {
        pairId: "p-2",
        shotId: "d-4",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      state = applyInterceptSuccess(state);

      expect(state.phase).toBe("finished");
      expect(state.finishReason).toBe("ammo_depleted");
      expect(state.hostHp).toBe(5);
      expect(state.guestHp).toBe(5);
      expect(state.hostIntercepts).toBe(2);
      expect(state.guestIntercepts).toBe(2);
      expect(state.hostDuds).toBe(0);
      expect(state.guestDuds).toBe(1);
      expect(state.winnerRole).toBe("host");
    });

    it("reconciles dropped dud broadcasts on intercept and impact without double-counting", () => {
      const items = makePairs(2);
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });

      // Shot 1: local saw 1 dud, broadcast reports 2 duds -> adds only the missing 1
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "r-1",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      state = applyDudTap(state, { cooldownMs: DUD_COOLDOWN_MS, nowMs: 1000 });
      state = applyInterceptSuccess(state, 2);
      expect(state.guestDuds).toBe(2);

      // Shot 2: local saw 1 dud, broadcast also reports 1 dud -> no double-count
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "r-2",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      state = applyDudTap(state, { cooldownMs: DUD_COOLDOWN_MS, nowMs: 2000 });
      state = applyTorpedoImpact(state, 1);
      expect(state.hostDuds).toBe(1);
      expect(state.missedWords[0]?.dudAttempts).toBe(1);
    });

    it("gives the second player their equal final shot on intercept, then ends in a Draw when tied", () => {
      const items = makePairs(2);
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });

      // Turn 1: Host fires p-1 -> Guest intercepts
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-1",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      expect(state.hostAmmoIds).toEqual(["p-2"]);
      state = applyInterceptSuccess(state);
      expect(state.phase).toBe("attack_select");
      expect(state.attackerRole).toBe("guest");

      // Turn 2: Guest fires p-1 -> Host intercepts
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-2",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      expect(state.guestAmmoIds).toEqual(["p-2"]);
      state = applyInterceptSuccess(state);
      expect(state.phase).toBe("attack_select");
      expect(state.attackerRole).toBe("host");

      // Turn 3: Host fires last word p-2 -> Guest intercepts -> Guest still has 1 word left!
      state = launchTorpedo(state, items, {
        pairId: "p-2",
        shotId: "s-3",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      expect(state.hostAmmoIds).toEqual([]);
      state = applyInterceptSuccess(state);
      expect(state.phase).toBe("attack_select");
      expect(state.attackerRole).toBe("guest");
      expect(state.guestAmmoIds).toEqual(["p-2"]);

      // Turn 4: Guest fires last word p-2 -> Host intercepts -> Host has 0 words left -> Match ends!
      state = launchTorpedo(state, items, {
        pairId: "p-2",
        shotId: "s-4",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      expect(state.guestAmmoIds).toEqual([]);
      state = applyInterceptSuccess(state);

      expect(state.phase).toBe("finished");
      expect(state.finishReason).toBe("ammo_depleted");
      expect(state.winnerRole).toBeNull();
      expect(state.hostHp).toBe(5);
      expect(state.guestHp).toBe(5);
      expect(state.hostIntercepts).toBe(2);
      expect(state.guestIntercepts).toBe(2);
      expect(state.hostAmmoIds).toEqual([]);
      expect(state.guestAmmoIds).toEqual([]);
    });

    it("ends immediately when the attacker hits on their last word (non-lethal) and awards higher HP", () => {
      const items = makePairs(2);
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });

      // Shot 1 by host: hits guest (HP 4), host keeps turn
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-1",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      state = applyTorpedoImpact(state);
      expect(state.phase).toBe("learning_pause");
      state = finishLearningPause(state);

      // Shot 2 by host (last word): hits guest (HP 3), host keeps turn but has 0 ammo left -> ends!
      state = launchTorpedo(state, items, {
        pairId: "p-2",
        shotId: "s-2",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      expect(state.hostAmmoIds).toEqual([]);
      state = applyTorpedoImpact(state);

      expect(state.phase).toBe("finished");
      expect(state.finishReason).toBe("ammo_depleted");
      expect(state.winnerRole).toBe("host");
      expect(state.hostHp).toBe(5);
      expect(state.guestHp).toBe(3);
      expect(state.missedWords).toHaveLength(2);
    });

    it("uses intercepts as tie-breaker when HP is tied upon artillery depletion", () => {
      const items = makePairs(2);
      const seeded = {
        ...createInitialBattleState({ items, shipHealth: 5, attackerRole: "guest" }),
        hostHp: 4,
        guestHp: 3,
        hostIntercepts: 2,
        guestIntercepts: 1,
        hostAmmoIds: ["p-2"],
        guestAmmoIds: ["p-2"],
      };
      const launched = launchTorpedo(seeded, items, {
        pairId: "p-2",
        shotId: "seed-1",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });

      // Guest hits Host (HP ties 3-3); Guest keeps turn with 0 ammo -> Host wins on intercepts (2 vs 1)
      const finished = applyTorpedoImpact(launched);
      expect(finished.phase).toBe("finished");
      expect(finished.finishReason).toBe("ammo_depleted");
      expect(finished.hostHp).toBe(3);
      expect(finished.guestHp).toBe(3);
      expect(finished.winnerRole).toBe("host");
    });

    it("ends when a 3-shot streak cap switches turns to an opponent who has 0 artillery left", () => {
      const items = makePairs(4);
      const seeded = {
        ...createInitialBattleState({ items, shipHealth: 5, attackerRole: "guest" }),
        attackerStreak: 2,
        hostHp: 4,
        guestHp: 4,
        hostAmmoIds: [],
        guestAmmoIds: ["p-3", "p-4"],
      };
      const launched = launchTorpedo(seeded, items, {
        pairId: "p-3",
        shotId: "cap-end",
        defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
        travelDurationMs: 12000,
      });
      const finished = applyTorpedoImpact(launched);

      expect(finished.phase).toBe("finished");
      expect(finished.finishReason).toBe("ammo_depleted");
      expect(finished.turnSwitchedByStreakCap).toBe(true);
      expect(finished.attackerRole).toBe("host");
      expect(finished.hostHp).toBe(3);
      expect(finished.guestHp).toBe(4);
      expect(finished.winnerRole).toBe("guest");
    });

    it("ignores firing a word not currently in the attacker rack", () => {
      const items = makePairs(3);
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });

      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-1",
        defenseOptionIds: ["p-1", "p-2", "p-3"],
        travelDurationMs: 12000,
      });
      state = applyTorpedoImpact(state);
      state = finishLearningPause(state);

      // Re-firing p-1 should be a no-op
      const unchanged = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-dup",
        defenseOptionIds: ["p-1", "p-2", "p-3"],
        travelDurationMs: 12000,
      });
      expect(unchanged).toBe(state);
    });
  });

  describe("defense, dud cooldown, and synonym matching", () => {
    it("enforces 1.5s cooldown on wrong tap and allows retry after cooldown", () => {
      const items = makePairs(4);
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-1",
        defenseOptionIds: ["p-1", "p-2", "p-3", "p-4"],
        travelDurationMs: 12000,
      });

      expect(evaluateDefenseTap(state, items, "p-2", 1000)).toBe("dud");
      state = applyDudTap(state, { cooldownMs: DUD_COOLDOWN_MS, nowMs: 1000 });
      expect(state.activeShot?.dudAttempts).toBe(1);

      // During 1.5s cooldown, even the correct tap is ignored
      expect(evaluateDefenseTap(state, items, "p-1", 1800)).toBe("ignored");

      // After cooldown expires, correct tap intercepts
      expect(evaluateDefenseTap(state, items, "p-1", 2600)).toBe("intercept");
      state = applyInterceptSuccess(state);
      expect(state.phase).toBe("attack_select");
      expect(state.attackerRole).toBe("guest");
      expect(state.guestIntercepts).toBe(1);
    });

    it("accepts a synonym option whose normalized English text matches", () => {
      const items: VocabPair[] = [
        { id: "p-1", ja: "走る", en: "run" },
        { id: "p-2", ja: "経営する", en: "  Run " },
        { id: "p-3", ja: "歩く", en: "walk" },
      ];
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-1",
        defenseOptionIds: ["p-1", "p-2", "p-3"],
        travelDurationMs: 12000,
      });

      expect(evaluateDefenseTap(state, items, "p-2", 500)).toBe("intercept");
    });
  });

  describe("3-shot streak cap and victory condition", () => {
    it("switches turns automatically after 3 consecutive hits", () => {
      const items = makePairs(6);
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });

      for (let shot = 1; shot <= MAX_CONSECUTIVE_SHOTS; shot++) {
        state = launchTorpedo(state, items, {
          pairId: `p-${shot}`,
          shotId: `s-${shot}`,
          defenseOptionIds: ["p-1", "p-2", "p-3", "p-4", "p-5"],
          travelDurationMs: 12000,
        });
        state = applyTorpedoImpact(state);
        if (shot < MAX_CONSECUTIVE_SHOTS) {
          expect(state.attackerRole).toBe("host");
          expect(state.attackerStreak).toBe(shot);
          expect(state.turnSwitchedByStreakCap).toBe(false);
          state = finishLearningPause(state);
        } else {
          expect(state.attackerRole).toBe("guest");
          expect(state.attackerStreak).toBe(0);
          expect(state.turnSwitchedByStreakCap).toBe(true);
        }
      }
      expect(state.guestHp).toBe(2);
      expect(state.missedWords).toHaveLength(3);
    });

    it("ends the round with finishReason ship_sunk when ship health reaches 0, even on the last word", () => {
      const items = makePairs(1);
      let state = createInitialBattleState({
        items,
        shipHealth: 1,
        attackerRole: "guest",
      });

      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-final",
        defenseOptionIds: ["p-1"],
        travelDurationMs: 12000,
      });
      expect(state.guestAmmoIds).toEqual([]);
      state = applyTorpedoImpact(state);

      expect(state.phase).toBe("finished");
      expect(state.finishReason).toBe("ship_sunk");
      expect(state.hostHp).toBe(0);
      expect(state.winnerRole).toBe("guest");
    });

    it("exports a positive sinking cinematic duration constant", () => {
      expect(SHIP_SINKING_DURATION_MS).toBeGreaterThanOrEqual(3000);
    });
  });
});
