import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activeTask, answer, progressOf } from "../lib/challenge-progress.test-helpers.ts";
import { useChallengeSessionStore } from "../stores/challenge-session.ts";

const api = vi.hoisted(() => ({ moveClock: vi.fn() }));

vi.mock("../lib/api-client.ts", () => ({ default: { dpp: { challengeMode: api } } }));

import { useSimulatedClockMove } from "./challenge-clock-move.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("useSimulatedClockMove", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("is busy with the step it moves by until the backend has answered", async () => {
    let answerMove: (value: unknown) => void = () => {};
    api.moveClock.mockReturnValue(new Promise((resolve) => (answerMove = resolve)));
    const { movingStep, move } = useSimulatedClockMove();

    const moving = move("day");
    expect(movingStep.value).toBe("day");
    answerMove(answer(progressOf([activeTask(1)], { clockOffsetMs: DAY_MS })));
    await moving;

    expect(movingStep.value).toBeNull();
    expect(useChallengeSessionStore().progress?.clockOffsetMs).toBe(DAY_MS);
  });

  it("takes no second move while one is under way", async () => {
    let answerMove: (value: unknown) => void = () => {};
    api.moveClock.mockReturnValue(new Promise((resolve) => (answerMove = resolve)));
    const { movingStep, move } = useSimulatedClockMove();

    const moving = move("day");
    await move("week");
    answerMove(answer(progressOf([activeTask(1)])));
    await moving;
    await flushPromises();

    expect(api.moveClock).toHaveBeenCalledExactlyOnceWith("day");
    expect(movingStep.value).toBeNull();
  });
});
