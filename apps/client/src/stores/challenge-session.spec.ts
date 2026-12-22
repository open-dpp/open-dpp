import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Clock } from "../lib/clock.ts";
import {
  activeTask,
  answer,
  awaitingRating,
  doneTask,
  endedOf,
  givenUpTask,
  httpError,
  progressOf,
  WITHDRAWN,
} from "../lib/challenge-progress.test-helpers.ts";

const api = vi.hoisted(() => ({
  getProgress: vi.fn(),
  markTaskDone: vi.fn(),
  giveUpTask: vi.fn(),
  rateTask: vi.fn(),
  moveClock: vi.fn(),
  withdrawCurrentSession: vi.fn(),
  closeCurrentSession: vi.fn(),
}));

vi.mock("../lib/api-client.ts", () => ({ default: { dpp: { challengeMode: api } } }));

import { useChallengeSessionStore } from "./challenge-session.ts";

const NOW = new Date("2026-12-21T10:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

describe("challenge session store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it("knows the session the backend answers about, and runs the Simulated Clock as it says", async () => {
    api.getProgress.mockResolvedValue(
      answer(progressOf([activeTask(1)], { clockOffsetMs: DAY_MS })),
    );
    const session = useChallengeSessionStore();

    await session.check();

    expect(session.progress).toEqual(progressOf([activeTask(1)], { clockOffsetMs: DAY_MS }));
    expect(session.isRunning).toBe(true);
    expect(Clock.now().getTime()).toBe(NOW.getTime() + DAY_MS);
  });

  it("runs the Simulated Clock on real time once the session has ended", async () => {
    api.getProgress.mockResolvedValue(answer(endedOf([activeTask(1)], "time-limit")));
    const session = useChallengeSessionStore();

    await session.check();

    expect(session.isRunning).toBe(false);
    expect(Clock.now().getTime()).toBe(NOW.getTime());
  });

  it("knows no session without one, and that Challenge Mode is off when it is", async () => {
    api.getProgress
      .mockResolvedValueOnce(answer(progressOf([activeTask(1)], { clockOffsetMs: DAY_MS })))
      .mockRejectedValueOnce(httpError(403))
      .mockRejectedValueOnce(httpError(404));
    const session = useChallengeSessionStore();
    await session.check();

    await session.check();
    expect(session.progress).toBeNull();
    expect(session.challengeModeOff).toBe(false);
    expect(Clock.now().getTime()).toBe(NOW.getTime());
    await session.check();

    expect(session.progress).toBeNull();
    expect(session.challengeModeOff).toBe(true);
  });

  it("keeps what it knows when asking fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    api.getProgress
      .mockResolvedValueOnce(answer(progressOf([activeTask(1)])))
      .mockRejectedValueOnce(httpError(500));
    const session = useChallengeSessionStore();
    await session.check();

    await session.check();

    expect(session.progress).toEqual(progressOf([activeTask(1)]));
  });

  it("never lets the answer to an older question overwrite a newer one", async () => {
    let answerSlowPoll: (value: unknown) => void = () => {};
    api.getProgress.mockReturnValue(new Promise((resolve) => (answerSlowPoll = resolve)));
    api.giveUpTask.mockResolvedValue(answer(progressOf([givenUpTask(1), activeTask(2)])));
    const session = useChallengeSessionStore();

    const poll = session.check();
    await session.giveUp("task-1");
    answerSlowPoll(answer(progressOf([activeTask(1)])));
    await poll;

    expect(session.progress).toEqual(progressOf([givenUpTask(1), activeTask(2)]));
  });

  it("sends each of the Participant's actions and shows what it leaves", async () => {
    const rated = progressOf([doneTask(1, { score: 4, comment: null }), activeTask(2)]);
    api.markTaskDone.mockResolvedValue(answer(progressOf([awaitingRating(1)])));
    api.rateTask.mockResolvedValue(answer(rated));
    api.moveClock.mockResolvedValue(answer({ ...rated, clockOffsetMs: DAY_MS }));
    api.withdrawCurrentSession.mockResolvedValue(answer(WITHDRAWN));
    api.closeCurrentSession.mockResolvedValue({ data: undefined });
    const session = useChallengeSessionStore();

    await session.markDone("task-1");
    await session.rate("task-1", { outcome: "sent", score: 4 });
    await session.moveClock("day");
    expect(Clock.now().getTime()).toBe(NOW.getTime() + DAY_MS);
    await session.withdraw();
    expect(session.progress).toEqual(WITHDRAWN);
    await session.close();

    expect(api.markTaskDone).toHaveBeenCalledWith("task-1");
    expect(api.rateTask).toHaveBeenCalledWith("task-1", { outcome: "sent", score: 4 });
    expect(api.moveClock).toHaveBeenCalledWith("day");
    expect(session.progress).toBeNull();
    expect(session.failed).toBe(false);
  });

  it("asks again when another tab got there first, or the session or the mode is gone", async () => {
    for (const status of [409, 403, 404]) {
      api.getProgress.mockReset().mockResolvedValue(answer(progressOf([givenUpTask(1)])));
      api.giveUpTask.mockReset().mockRejectedValue(httpError(status));
      const session = useChallengeSessionStore();

      await session.giveUp("task-1");

      expect(api.getProgress).toHaveBeenCalledOnce();
      expect(session.progress).toEqual(progressOf([givenUpTask(1)]));
      expect(session.failed).toBe(false);
    }
  });

  it("says that an action failed for any other reason, until the next one works", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    api.moveClock
      .mockRejectedValueOnce(httpError(429))
      .mockResolvedValue(answer(progressOf([activeTask(1)])));
    const session = useChallengeSessionStore();

    await session.moveClock("hour");
    expect(session.failed).toBe(true);
    await session.moveClock("hour");

    expect(session.failed).toBe(false);
  });

  it("names the Tasks that ended with the latest answer that ended any", async () => {
    api.getProgress
      .mockResolvedValueOnce(answer(progressOf([activeTask(1)])))
      .mockResolvedValueOnce(answer(progressOf([awaitingRating(1)])))
      .mockResolvedValueOnce(answer(progressOf([awaitingRating(1)])));
    const session = useChallengeSessionStore();

    await session.check();
    expect(session.lastTaskEnds).toEqual([]);
    await session.check();
    await session.check();

    expect(session.lastTaskEnds).toEqual([{ kind: "done", number: 1 }]);
  });
});
