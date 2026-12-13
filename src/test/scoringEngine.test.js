import { describe, it, expect } from "vitest";
import { calculateSpeedPoints, calculateAssignmentPoints } from "../domain/scoring";

describe("Scoring Engine", () => {
  describe("calculateSpeedPoints", () => {
    it("returns 0 points for an incorrect answer", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: false,
          timeRemaining: 15,
          timeLimit: 20,
          basePoints: 1000,
        }),
      ).toBe(0);
    });

    it("returns 0 points for a survey question even when isCorrect is true", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 20,
          timeLimit: 20,
          basePoints: 1000,
          isSurvey: true,
        }),
      ).toBe(0);
    });

    it("returns 2 * basePoints for an immediate answer (timeRemaining === timeLimit)", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 20,
          timeLimit: 20,
          basePoints: 1000,
        }),
      ).toBe(2000);
    });

    it("returns basePoints + floor(0.5 * basePoints) for a half-time answer", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 10,
          timeLimit: 20,
          basePoints: 1000,
        }),
      ).toBe(1500);

      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 15,
          timeLimit: 30,
          basePoints: 1001,
        }),
      ).toBe(1501);
    });

    it("returns basePoints for a buzzer beater (timeRemaining === 0)", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 0,
          timeLimit: 20,
          basePoints: 1000,
        }),
      ).toBe(1000);
    });

    it("clamps timeRemaining > timeLimit to timeLimit", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 45,
          timeLimit: 20,
          basePoints: 1000,
        }),
      ).toBe(2000);
    });

    it("clamps negative timeRemaining to 0", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: -5,
          timeLimit: 20,
          basePoints: 1000,
        }),
      ).toBe(1000);
    });

    it("defaults timeLimit <= 0 cleanly to 30", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 15,
          timeLimit: 0,
          basePoints: 1000,
        }),
      ).toBe(1500);

      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 30,
          timeLimit: -10,
          basePoints: 1000,
        }),
      ).toBe(2000);
    });

    it("returns 0 when basePoints <= 0", () => {
      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 20,
          timeLimit: 20,
          basePoints: 0,
        }),
      ).toBe(0);

      expect(
        calculateSpeedPoints({
          isCorrect: true,
          timeRemaining: 20,
          timeLimit: 20,
          basePoints: -500,
        }),
      ).toBe(0);
    });
  });

  describe("calculateAssignmentPoints", () => {
    it("returns basePoints when correct and non-survey", () => {
      expect(calculateAssignmentPoints(true, 1000)).toBe(1000);
      expect(calculateAssignmentPoints(true, 500, false)).toBe(500);
    });

    it("returns 0 when incorrect or survey", () => {
      expect(calculateAssignmentPoints(false, 1000)).toBe(0);
      expect(calculateAssignmentPoints(true, 1000, true)).toBe(0);
      expect(calculateAssignmentPoints(false, 1000, true)).toBe(0);
    });
  });
});
