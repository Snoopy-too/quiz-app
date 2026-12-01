import { describe, it, expect } from "vitest";
import {
  DUD_COOLDOWN_MS,
  MAX_CONSECUTIVE_SHOTS,
  applyDudTap,
  applyInterceptSuccess,
  applyTorpedoImpact,
  buildDefenseOptions,
  createInitialBattleState,
  evaluateDefenseTap,
  finishLearningPause,
  launchTorpedo,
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
    it("returns exact preset counts (5, 10, 12, 15) and always includes the target", () => {
      const items = makePairs(50);
      const targetId = "p-17";

      for (const preset of [5, 10, 12, 15]) {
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

  describe("ammo consumption and auto-restock", () => {
    it("removes fired Japanese word from attacker rack and reloads when depleted", () => {
      const items = makePairs(2);
      let state = createInitialBattleState({
        items,
        shipHealth: 5,
        attackerRole: "host",
      });

      // Shot 1 by host: p-1
      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-1",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      expect(state.hostAmmoIds).toEqual(["p-2"]);
      expect(state.hostShotsFired).toBe(1);

      // Torpedo hits guest -> learning pause -> resume
      state = applyTorpedoImpact(state, items);
      expect(state.phase).toBe("learning_pause");
      state = finishLearningPause(state);
      expect(state.phase).toBe("attack_select");
      expect(state.attackerRole).toBe("host");

      // Shot 2 by host: p-2 (rack hits 0, still host turn, or next turn restocks)
      state = launchTorpedo(state, items, {
        pairId: "p-2",
        shotId: "s-2",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      expect(state.hostAmmoIds).toEqual([]);

      // Hit again -> host keeps turn (streak 2/3) and rack auto-restocks to full!
      state = applyTorpedoImpact(state, items);
      expect(state.hostAmmoIds).toEqual(["p-1", "p-2"]);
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
      state = applyTorpedoImpact(state, items);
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
      state = applyInterceptSuccess(state, items);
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
        state = applyTorpedoImpact(state, items);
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

    it("ends the round when ship health reaches 0 and sets winnerRole", () => {
      const items = makePairs(4);
      let state = createInitialBattleState({
        items,
        shipHealth: 1,
        attackerRole: "guest",
      });

      state = launchTorpedo(state, items, {
        pairId: "p-1",
        shotId: "s-final",
        defenseOptionIds: ["p-1", "p-2"],
        travelDurationMs: 12000,
      });
      state = applyTorpedoImpact(state, items);

      expect(state.phase).toBe("finished");
      expect(state.hostHp).toBe(0);
      expect(state.winnerRole).toBe("guest");
    });
  });
});
