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
} from "../../../lib/challenge-progress.test-helpers";
import { useDockSpec } from "./challenge-dock.test-helpers";

const mocks = vi.hoisted(() => ({ challengeMode: {} as Record<string, unknown> }));

vi.mock("../../../lib/api-client.ts", () => ({
  default: { dpp: { challengeMode: mocks.challengeMode } },
}));

describe("ChallengeDock: the Tasks in the sheet", () => {
  const { api, openDock, wrapper, sheet, buttonNamed, nextPoll } = useDockSpec(mocks.challengeMode);
  const liveRegion = () => wrapper().get('[data-testid="challenge-dock-announcement"]');

  it("lists the finished Tasks with their outcome, and only counts the hidden ones", async () => {
    api.getProgress.mockResolvedValue(
      answer(
        progressOf([
          doneTask(1, { score: 4, comment: null }),
          givenUpTask(2),
          doneTask(3, null, true),
          activeTask(4),
        ]),
      ),
    );

    await openDock();

    const items = sheet().findAll('[data-testid="challenge-dock-finished-task"]');
    expect(items.map((item) => item.text())).toEqual([
      `${FIRST_PASSPORT_GOALS[0]}Done · Ease 4 of 5`,
      `${FIRST_PASSPORT_GOALS[1]}Given up`,
      `${FIRST_PASSPORT_GOALS[2]}Done · already done before it came up`,
    ]);
    expect(sheet().text()).toContain("1 more task follows");
    expect(sheet().text()).not.toContain(FIRST_PASSPORT_GOALS[4]);
  });

  it("counts several hidden Tasks", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));

    await openDock();

    expect(sheet().text()).toContain("4 more tasks follow");
  });

  it("shows the active Task's goal and how it completes", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));

    await openDock();

    const active = sheet().get('[data-testid="challenge-dock-active-task"]');
    expect(active.text()).toContain(FIRST_PASSPORT_GOALS[0]);
    expect(active.text()).toContain("This task is ticked off by itself once you reach the goal.");
    expect(active.text()).not.toContain("I've done this");
  });

  it("lets the Participant mark done a Task they tell about", async () => {
    const before = [doneTask(1, null), doneTask(2, null), doneTask(3, null)];
    api.getProgress.mockResolvedValue(answer(progressOf([...before, activeTask(4)])));
    api.markTaskDone.mockResolvedValue(answer(progressOf([...before, awaitingRating(4)])));
    await openDock();

    expect(sheet().text()).toContain("Tell us when you have reached the goal.");
    await buttonNamed("I've done this").trigger("click");
    await flushPromises();

    expect(api.markTaskDone).toHaveBeenCalledExactlyOnceWith("task-4");
    expect(sheet().text()).toContain("Task 4 done");
  });

  it("asks once before giving up a Task", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([doneTask(1, null), activeTask(2)])));
    api.giveUpTask.mockResolvedValue(
      answer(progressOf([doneTask(1, null), givenUpTask(2), activeTask(3)])),
    );
    await openDock();

    await buttonNamed("Give up this task").trigger("click");
    expect(sheet().text()).toContain("Give up this task? You can't come back to it.");
    await buttonNamed("Keep trying").trigger("click");
    expect(api.giveUpTask).not.toHaveBeenCalled();
    expect(sheet().text()).not.toContain("You can't come back to it.");

    await buttonNamed("Give up this task").trigger("click");
    await buttonNamed("Give up").trigger("click");
    await flushPromises();

    expect(api.giveUpTask).toHaveBeenCalledExactlyOnceWith("task-2");
    expect(sheet().get('[data-testid="challenge-dock-active-task"]').text()).toContain(
      FIRST_PASSPORT_GOALS[2],
    );
  });

  it("asks for the rating with the decided scale, and sends a score and a comment", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([awaitingRating(1)])));
    api.rateTask.mockResolvedValue(
      answer(progressOf([doneTask(1, { score: 4, comment: "Took a while" }), activeTask(2)])),
    );
    await openDock();

    const rating = sheet().get('[data-testid="challenge-dock-rating"]');
    expect(rating.text()).toContain("Task 1 done");
    expect(rating.text()).toContain("Overall, how difficult or easy was this task?");
    expect(rating.text()).toContain("1 = Very difficult");
    expect(rating.text()).toContain("5 = Very easy");
    expect(rating.text()).toContain("Anything you'd like to add? (optional)");
    expect(buttonNamed("Send").attributes("disabled")).toBeDefined();

    await buttonNamed("4").trigger("click");
    await rating.get("textarea").setValue("  Took a while ");
    await buttonNamed("Send").trigger("click");
    await flushPromises();

    expect(api.rateTask).toHaveBeenCalledExactlyOnceWith("task-1", {
      outcome: "sent",
      score: 4,
      comment: "Took a while",
    });
    expect(sheet().get('[data-testid="challenge-dock-active-task"]').text()).toContain(
      FIRST_PASSPORT_GOALS[1],
    );
  });

  it("sends a comment without a score, and skips the rating", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([awaitingRating(1)])));
    api.rateTask.mockResolvedValue(answer(progressOf([awaitingRating(1)])));
    await openDock();

    await sheet().get("textarea").setValue("Confusing");
    await buttonNamed("Send").trigger("click");
    await flushPromises();
    await buttonNamed("Skip").trigger("click");
    await flushPromises();

    expect(api.rateTask.mock.calls).toEqual([
      ["task-1", { outcome: "sent", comment: "Confusing" }],
      ["task-1", { outcome: "skipped" }],
    ]);
  });

  it("thanks the Participant after the last Task, with a summary", async () => {
    const tasks = [
      doneTask(1, null),
      doneTask(2, null),
      givenUpTask(3),
      doneTask(4, null),
      doneTask(5, null),
    ];
    api.getProgress.mockResolvedValue(answer(endedOf(tasks, "finished")));

    await openDock();

    const end = sheet().get('[data-testid="challenge-dock-end"]');
    expect(end.text()).toContain("That was the last task");
    expect(end.text()).toContain(
      "Thank you! Please let your interviewer know that you're finished.",
    );
    expect(end.text()).toContain("4 done, 1 given up");
  });

  it("offers no Task once the session has ended otherwise", async () => {
    api.getProgress.mockResolvedValue(
      answer(endedOf([doneTask(1, null), activeTask(2)], "signed-out")),
    );

    await openDock();

    expect(sheet().get('[data-testid="challenge-dock-end"]').text()).toBe(
      "This session has ended.",
    );
    expect(sheet().find('[data-testid="challenge-dock-active-task"]').exists()).toBe(false);
  });

  it("shows what is there now when another tab got there first", async () => {
    api.getProgress
      .mockResolvedValueOnce(answer(progressOf([doneTask(1, null), activeTask(2)])))
      .mockResolvedValue(answer(progressOf([doneTask(1, null), givenUpTask(2), activeTask(3)])));
    api.giveUpTask.mockRejectedValue(httpError(409));
    await openDock();

    await buttonNamed("Give up this task").trigger("click");
    await buttonNamed("Give up").trigger("click");
    await flushPromises();

    expect(sheet().get('[data-testid="challenge-dock-active-task"]').text()).toContain(
      FIRST_PASSPORT_GOALS[2],
    );
    expect(sheet().find('[data-testid="challenge-dock-failed"]').exists()).toBe(false);
  });

  it("says when an action failed, until the next one works", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    api.getProgress.mockResolvedValue(answer(progressOf([awaitingRating(1)])));
    api.rateTask
      .mockRejectedValueOnce(httpError(500))
      .mockResolvedValue(answer(progressOf([doneTask(1, null), activeTask(2)])));
    await openDock();

    await buttonNamed("Skip").trigger("click");
    await flushPromises();
    expect(sheet().get('[data-testid="challenge-dock-failed"]').text()).toBe(
      "That didn't work. Please try again.",
    );
    await buttonNamed("Skip").trigger("click");
    await flushPromises();

    expect(sheet().find('[data-testid="challenge-dock-failed"]').exists()).toBe(false);
  });

  it("announces each Task that ends to screen readers", async () => {
    api.getProgress
      .mockResolvedValueOnce(answer(progressOf([activeTask(1)])))
      .mockResolvedValueOnce(answer(progressOf([awaitingRating(1)])))
      .mockResolvedValueOnce(answer(progressOf([doneTask(1, null), givenUpTask(2), activeTask(3)])))
      .mockResolvedValue(
        answer(
          progressOf([doneTask(1, null), givenUpTask(2), doneTask(3, null, true), activeTask(4)]),
        ),
      );
    await openDock();
    expect(liveRegion().attributes("aria-live")).toBe("polite");
    expect(liveRegion().text()).toBe("");

    await nextPoll();
    expect(liveRegion().text()).toBe("Task 1 done");
    await nextPoll();
    expect(liveRegion().text()).toBe("Task 2 given up");
    await nextPoll();
    expect(liveRegion().text()).toBe("Task 3 was already done");
  });

  it("speaks German when the app does", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([doneTask(1, null), activeTask(2)])));

    await openDock({ locale: "de-DE" });

    expect(wrapper().get('[data-testid="challenge-dock-bar"]').text()).toContain("Aufgabe 2 von 5");
    expect(wrapper().get('[data-testid="challenge-dock-bar"]').text()).toContain("Ziel 2");
    expect(sheet().text()).toContain(
      "Diese Aufgabe wird von selbst abgehakt, sobald Sie das Ziel erreicht haben.",
    );
    expect(sheet().text()).toContain("Aufgabe aufgeben");
    expect(sheet().text()).toContain("3 weitere Aufgaben folgen");
    expect(sheet().text()).toContain("Szenario noch einmal lesen");
  });
});
