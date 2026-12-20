import { describe, expect, it, vi } from "vitest";
import type { TaskCondition } from "./challenge";
import { minutesAfterStart, startSessionOf } from "./challenge-session.test-helpers";
import { firstPassport } from "./definitions/first-passport";
import { completeActiveTask, completeTasksAlreadyMet } from "./task-evaluation";

/** A check that sees the goals of these condition kinds met, and no others. */
function goalsMet(...kinds: TaskCondition["kind"][]) {
  return vi.fn(async (condition: TaskCondition) => kinds.includes(condition.kind));
}

describe("completeActiveTask, the poll", () => {
  it("completes the active Task when its goal is met now, stamped with now", async () => {
    const challengeSession = startSessionOf(firstPassport);

    const evaluated = await completeActiveTask(
      challengeSession,
      firstPassport,
      minutesAfterStart(4),
      goalsMet("passport-created"),
    );

    expect(evaluated.progress(firstPassport).tasks[0]).toEqual({
      taskId: "passport",
      state: "awaiting-rating",
      completion: {
        kind: "task-completed",
        taskId: "passport",
        at: minutesAfterStart(4),
        alreadyMet: false,
      },
    });
  });

  it("changes nothing while the goal isn't met", async () => {
    const challengeSession = startSessionOf(firstPassport);

    const evaluated = await completeActiveTask(
      challengeSession,
      firstPassport,
      minutesAfterStart(4),
      goalsMet(),
    );

    expect(evaluated).toBe(challengeSession);
  });

  it("checks only the active Task, never a later one", async () => {
    const challengeSession = startSessionOf(firstPassport);
    const isMet = goalsMet("passport-values", "passport-published");

    await completeActiveTask(challengeSession, firstPassport, minutesAfterStart(4), isMet);

    expect(isMet).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "passport-created" }),
    );
  });

  it("never checks a Task the Participant marks done", async () => {
    const atCustomerView = startSessionOf(firstPassport)
      .withTaskGivenUp(firstPassport, "passport", minutesAfterStart(1))
      .withTaskGivenUp(firstPassport, "model-and-mass", minutesAfterStart(2))
      .withTaskGivenUp(firstPassport, "visible-to-everyone", minutesAfterStart(3));
    const isMet = goalsMet("data-carrier-downloaded");

    const evaluated = await completeActiveTask(
      atCustomerView,
      firstPassport,
      minutesAfterStart(4),
      isMet,
    );

    expect(evaluated).toBe(atCustomerView);
    expect(isMet).not.toHaveBeenCalled();
  });
});

describe("completeTasksAlreadyMet, after an outcome brings the next Task up", () => {
  it("completes a Task whose goal is already met, at the time it came up, without a rating", async () => {
    const ratingSkipped = startSessionOf(firstPassport)
      .withTaskCompleted(firstPassport, "passport", { at: minutesAfterStart(2), alreadyMet: false })
      .withRatingSkipped(firstPassport, "passport", minutesAfterStart(3));

    const evaluated = await completeTasksAlreadyMet(
      ratingSkipped,
      firstPassport,
      goalsMet("passport-values"),
    );

    const { tasks } = evaluated.progress(firstPassport);
    expect(tasks[1]).toEqual({
      taskId: "model-and-mass",
      state: "done",
      completion: {
        kind: "task-completed",
        taskId: "model-and-mass",
        at: minutesAfterStart(3),
        alreadyMet: true,
      },
      rating: null,
    });
    expect(tasks[2]).toEqual({
      taskId: "visible-to-everyone",
      state: "active",
      since: minutesAfterStart(3),
    });
  });

  it("goes on through every Task that comes up already met, and stops at the first that isn't", async () => {
    const givenUp = startSessionOf(firstPassport).withTaskGivenUp(
      firstPassport,
      "passport",
      minutesAfterStart(1),
    );

    const evaluated = await completeTasksAlreadyMet(
      givenUp,
      firstPassport,
      goalsMet("passport-values", "passport-published", "data-carrier-downloaded"),
    );

    expect(evaluated.progress(firstPassport).tasks.map((task) => task.state)).toEqual([
      "given-up",
      "done",
      "done",
      // marked done by the Participant: never checked, so the chain stops here
      "active",
      "hidden",
    ]);
  });

  it("changes nothing while the Task that came up isn't met", async () => {
    const givenUp = startSessionOf(firstPassport).withTaskGivenUp(
      firstPassport,
      "passport",
      minutesAfterStart(1),
    );

    expect(await completeTasksAlreadyMet(givenUp, firstPassport, goalsMet())).toBe(givenUp);
  });
});
