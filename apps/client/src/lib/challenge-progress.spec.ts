import type { LocalizedTextDto } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import { makeChallengeProgress } from "./challenge-progress.ts";
import {
  activeTask,
  awaitingRating,
  doneTask,
  endedOf,
  FIRST_PASSPORT_GOALS,
  givenUpTask,
  progressOf,
  WITHDRAWN,
} from "./challenge-progress.test-helpers.ts";

const FINISHED_TASKS = [
  doneTask(1, null),
  doneTask(2, { score: 4, comment: null }),
  givenUpTask(3),
  doneTask(4, null, true),
  doneTask(5, null),
];

describe("challenge progress", () => {
  it("has its texts in a display language, English if it lacks one", () => {
    const progress = makeChallengeProgress(progressOf([activeTask(1)]));

    expect(progress.titleIn("de")).toBe("Ihr erster Produktpass");
    expect(progress.briefIn("en")).toBe("You work at Nordrad Mobility GmbH.");
    expect(progress.goalIn(activeTask(1), "de")).toBe("Ziel 1");
    // the backend answers in every display language; the fallback guards an answer that does not
    const englishOnly = makeChallengeProgress(
      progressOf([], { title: { en: "Only English" } as LocalizedTextDto }),
    );
    expect(englishOnly.titleIn("de")).toBe("Only English");
  });

  it("knows the Task that holds the Participant, and its number", () => {
    const rating = makeChallengeProgress(progressOf([doneTask(1, null), awaitingRating(2)]));
    const active = makeChallengeProgress(progressOf([doneTask(1, null), activeTask(2)]));

    expect(rating.currentTask()).toMatchObject({ id: "task-2", state: "awaiting-rating" });
    expect(active.currentTask()).toMatchObject({ id: "task-2", state: "active" });
    expect(active.numberOf(active.currentTask()!)).toBe(2);
    expect(active.counterNumber()).toBe(2);
  });

  it("holds no Task once the session has ended, and counts the last Task seen", () => {
    const ended = makeChallengeProgress(endedOf([doneTask(1, null), activeTask(2)], "time-limit"));

    expect(ended.currentTask()).toBeUndefined();
    expect(ended.counterNumber()).toBe(2);
    expect(makeChallengeProgress(WITHDRAWN).counterNumber()).toBeUndefined();
  });

  it('offers "I\'ve done this" only on an active Task the Participant marks done', () => {
    const before = [doneTask(1, null), doneTask(2, null), doneTask(3, null)];

    expect(makeChallengeProgress(progressOf([...before, activeTask(4)])).taskToMarkDone()).toEqual(
      activeTask(4),
    );
    expect(makeChallengeProgress(progressOf([activeTask(1)])).taskToMarkDone()).toBeUndefined();
    expect(
      makeChallengeProgress(progressOf([...before, awaitingRating(4)])).taskToMarkDone(),
    ).toBeUndefined();
  });

  it("says how the session ended", () => {
    expect(makeChallengeProgress(progressOf()).endKind()).toBeUndefined();
    expect(makeChallengeProgress(endedOf(FINISHED_TASKS, "finished")).endKind()).toBe("finished");
    expect(makeChallengeProgress(WITHDRAWN).endKind()).toBe("withdrawn");
    for (const reason of ["signed-out", "time-limit", "switched-off"] as const) {
      expect(makeChallengeProgress(endedOf([activeTask(1)], reason)).endKind()).toBe("ended");
    }
  });

  it("sums up the outcomes, and gives each finished Task its outcome", () => {
    const progress = makeChallengeProgress(endedOf(FINISHED_TASKS, "finished"));

    expect(progress.outcomeCounts()).toEqual({ done: 4, givenUp: 1 });
    expect(progress.finishedTasks().map((task) => progress.outcomeOf(task))).toEqual([
      { kind: "done", score: null },
      { kind: "done", score: 4 },
      { kind: "given-up", score: null },
      { kind: "already-done", score: null },
      { kind: "done", score: null },
    ]);
  });

  it("only counts the Tasks still hidden, and none once the recording is deleted", () => {
    expect(makeChallengeProgress(progressOf([activeTask(1)])).hiddenTaskCount()).toBe(4);
    expect(makeChallengeProgress(WITHDRAWN).hiddenTaskCount()).toBe(0);
  });

  it("is at the start until a Task has ended", () => {
    expect(makeChallengeProgress(progressOf([activeTask(1)])).isAtTheStart()).toBe(true);
    expect(makeChallengeProgress(progressOf([awaitingRating(1)])).isAtTheStart()).toBe(false);
    expect(makeChallengeProgress(endedOf([activeTask(1)], "time-limit")).isAtTheStart()).toBe(
      false,
    );
  });

  it("counts the Tasks that ended in front of the Participant, not those already met", () => {
    const progress = makeChallengeProgress(
      progressOf([doneTask(1, null), givenUpTask(2), doneTask(3, null, true), awaitingRating(4)]),
    );

    expect(progress.shownTaskEndCount()).toBe(3);
  });

  it("names the Tasks that ended since an earlier answer about the same session", () => {
    const earlier = progressOf([doneTask(1, null), activeTask(2)]);
    const later = makeChallengeProgress(
      progressOf([doneTask(1, null), givenUpTask(2), doneTask(3, null, true), awaitingRating(4)]),
    );

    expect(later.taskEndsSince(earlier)).toEqual([
      { kind: "given-up", number: 2 },
      { kind: "already-done", number: 3 },
      { kind: "done", number: 4 },
    ]);
    expect(later.taskEndsSince(null)).toEqual([]);
    expect(
      later.taskEndsSince(progressOf([activeTask(1)], { startedAt: "2026-12-20T09:00:00Z" })),
    ).toEqual([]);
  });

  it("is the same session as another answer with the same start", () => {
    const progress = makeChallengeProgress(progressOf([activeTask(1)]));

    expect(progress.isSameSessionAs(progressOf([awaitingRating(1)]))).toBe(true);
    expect(progress.isSameSessionAs(progressOf([], { startedAt: "2026-12-20T09:00:00Z" }))).toBe(
      false,
    );
  });

  it("finds a goal by the order of the Tasks", () => {
    const progress = makeChallengeProgress(progressOf([doneTask(1, null), activeTask(2)]));

    expect(progress.goalIn(progress.currentTask()!, "en")).toBe(FIRST_PASSPORT_GOALS[1]);
  });
});
