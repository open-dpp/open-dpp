import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import {
  activeTask,
  answer,
  awaitingRating,
  doneTask,
  endedOf,
  FIRST_PASSPORT_GOALS,
  givenUpTask,
  httpError,
  progressOf,
  WITHDRAWN,
} from "../../../lib/challenge-progress.test-helpers";
import { useDockSpec } from "./challenge-dock.test-helpers";

const mocks = vi.hoisted(() => ({ challengeMode: {} as Record<string, unknown> }));

vi.mock("../../../lib/api-client.ts", () => ({
  default: { dpp: { challengeMode: mocks.challengeMode } },
}));

describe("ChallengeDock: the bar", () => {
  const { api, openDock, dock, bar, toggle, nextPoll } = useDockSpec(mocks.challengeMode);

  it("shows nothing while no Challenge Session runs in this browser", async () => {
    api.getProgress.mockRejectedValue(httpError(403));

    await openDock();

    expect(dock().exists()).toBe(false);
  });

  it("shows the title, the counter and the active Task's goal", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([doneTask(1, null), activeTask(2)])));

    await openDock();

    expect(bar().text()).toContain("Your first passport");
    expect(bar().text()).toContain("Task 2 of 5");
    expect(bar().get('[data-testid="challenge-dock-counter-short"]').text()).toBe("2/5");
    expect(bar().text()).toContain(FIRST_PASSPORT_GOALS[1]);
  });

  it("shows what the next poll found", async () => {
    api.getProgress
      .mockResolvedValueOnce(answer(progressOf([activeTask(1)])))
      .mockResolvedValue(answer(progressOf([awaitingRating(1)])));
    await openDock();

    await nextPoll();

    expect(bar().text()).toContain("Task 1 done.");
  });

  it('offers "I\'ve done this" in the collapsed bar on a Task the Participant marks done', async () => {
    const markDone = () => bar().find('[data-testid="challenge-dock-bar-mark-done"]');
    const before = [doneTask(1, null), doneTask(2, null), doneTask(3, null)];
    api.getProgress.mockResolvedValue(answer(progressOf([...before, activeTask(4)])));
    api.markTaskDone.mockResolvedValue(answer(progressOf([...before, awaitingRating(4)])));
    await openDock();
    // the open sheet has the button itself, so the bar keeps to one
    expect(markDone().exists()).toBe(false);
    await toggle().trigger("click");

    expect(markDone().text()).toBe("I've done this");
    await markDone().trigger("click");
    await flushPromises();

    expect(api.markTaskDone).toHaveBeenCalledExactlyOnceWith("task-4");
    expect(markDone().exists()).toBe(false);
  });

  it("offers nothing to mark done on a Task that completes by itself", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));
    await openDock();

    await toggle().trigger("click");

    expect(bar().find('[data-testid="challenge-dock-bar-mark-done"]').exists()).toBe(false);
  });

  it("asks for the rating of a completed Task before the next goal", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([awaitingRating(1)])));

    await openDock();

    expect(bar().text()).toContain("Task 1 of 5");
    expect(bar().text()).toContain("Task 1 done. Overall, how difficult or easy was this task?");
    expect(bar().text()).not.toContain(FIRST_PASSPORT_GOALS[1]);
  });

  it("sums up after the last Task", async () => {
    const tasks = [
      doneTask(1, null),
      doneTask(2, null),
      givenUpTask(3),
      doneTask(4, null),
      doneTask(5, null),
    ];
    api.getProgress.mockResolvedValue(answer(endedOf(tasks, "finished")));

    await openDock();

    expect(bar().text()).toContain("Task 5 of 5");
    expect(bar().text()).toContain("That was the last task · 4 done, 1 given up");
  });

  it("says that the session has ended after sign-out, the time limit or a switch-off", async () => {
    api.getProgress.mockResolvedValue(
      answer(endedOf([doneTask(1, null), activeTask(2)], "time-limit")),
    );

    await openDock();

    expect(bar().text()).toContain("This session has ended.");
    expect(bar().text()).not.toContain(FIRST_PASSPORT_GOALS[1]);
  });

  it("says that the recording has been deleted, without a counter, after a withdrawal", async () => {
    api.getProgress.mockResolvedValue(answer(WITHDRAWN));

    await openDock();

    expect(bar().text()).toContain("Session ended. Its recording has been deleted.");
    expect(bar().text()).not.toContain("Task");
  });
});
