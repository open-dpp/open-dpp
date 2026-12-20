import { describe, expect, it } from "vitest";
import { ConflictError, ValueError } from "@open-dpp/exception";
import type { ClockStep } from "./challenge-session";
import { minutesAfterStart as minutes, startSessionOf } from "./challenge-session.test-helpers";
import { onboarding } from "./definitions/onboarding";

describe("ChallengeSession Simulated Clock", () => {
  it("runs on real time until the Participant moves it", () => {
    expect(startSessionOf(onboarding).clockOffsetAt(minutes(1))).toBe(0);
  });

  it.each<[ClockStep, number]>([
    ["hour", 3_600_000],
    ["day", 86_400_000],
    ["week", 604_800_000],
  ])("moves forward by exactly one %s", (step, offsetMs) => {
    const moved = startSessionOf(onboarding).withClockMoved(step, minutes(1));

    expect(moved.clockOffsetAt(minutes(2))).toBe(offsetMs);
  });

  it("adds up the moves", () => {
    const moved = startSessionOf(onboarding)
      .withClockMoved("hour", minutes(1))
      .withClockMoved("day", minutes(2))
      .withClockMoved("week", minutes(3));

    // 1 + 24 + 168 hours
    expect(moved.clockOffsetAt(minutes(4))).toBe(694_800_000);
  });

  it("records each move with its real time and how far the clock runs ahead after it", () => {
    const moved = startSessionOf(onboarding)
      .withClockMoved("day", minutes(1))
      .withClockMoved("hour", minutes(2));

    expect(moved.entries).toEqual([
      { kind: "clock-moved", at: minutes(1), offsetMs: 86_400_000 },
      { kind: "clock-moved", at: minutes(2), offsetMs: 90_000_000 },
    ]);
  });

  it.each(["minute", "month", "-day", ""])("refuses a step of any other size: %j", (step) => {
    expect(() => startSessionOf(onboarding).withClockMoved(step as ClockStep, minutes(1))).toThrow(
      ValueError,
    );
  });

  it("refuses a move once the Challenge Session has ended", () => {
    const withdrawn = startSessionOf(onboarding).withEnd("withdrawn", minutes(5));

    expect(() => withdrawn.withClockMoved("day", minutes(6))).toThrow(ConflictError);
  });

  it("refuses a move after the time limit", () => {
    expect(() => startSessionOf(onboarding).withClockMoved("day", minutes(181))).toThrow(
      ConflictError,
    );
  });

  it("runs on real time again once the Challenge Session has ended, keeping its moves", () => {
    const moved = startSessionOf(onboarding).withClockMoved("week", minutes(1));
    const withdrawn = moved.withEnd("withdrawn", minutes(5));

    expect(withdrawn.clockOffsetAt(minutes(6))).toBe(0);
    expect(moved.clockOffsetAt(minutes(181))).toBe(0);
    expect(withdrawn.entries).toEqual(moved.entries);
  });
});
