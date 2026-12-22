import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import {
  activeTask,
  answer,
  doneTask,
  httpError,
  progressOf,
} from "../../../lib/challenge-progress.test-helpers";
import { useDockSpec } from "./challenge-dock.test-helpers";

const mocks = vi.hoisted(() => ({ challengeMode: {} as Record<string, unknown> }));

vi.mock("../../../lib/api-client.ts", () => ({
  default: { dpp: { challengeMode: mocks.challengeMode } },
}));

const BRIEF = "You work at Nordrad Mobility GmbH.";

// When the sheet opens by itself is the dock store's rule (stores/challenge-dock.spec.ts); this is
// how the dock shows it.
describe("ChallengeDock: the sheet", () => {
  const { api, openDock, wrapper, toggle } = useDockSpec(mocks.challengeMode);
  const sheet = () => wrapper().find('[data-testid="challenge-dock-sheet"]');

  it("opens at the start, with the Brief unfolded", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));

    await openDock();

    expect(sheet().isVisible()).toBe(true);
    expect(sheet().text()).toContain(BRIEF);
    expect(sheet().text()).toContain("Hide the scenario");
    expect(toggle().attributes("aria-label")).toBe("Hide tasks");
    expect(toggle().attributes("aria-expanded")).toBe("true");
  });

  it("folds the Brief away once a Task has ended", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([doneTask(1, null), activeTask(2)])));

    await openDock();

    expect(sheet().text()).toContain("Read the scenario again");
    expect(sheet().get('[data-testid="challenge-dock-brief"]').isVisible()).toBe(false);
  });

  it("collapses with the toggle, and stays collapsed when the page loads anew", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));
    await openDock();

    await toggle().trigger("click");
    expect(sheet().exists()).toBe(false);
    expect(toggle().attributes("aria-label")).toBe("Show tasks");
    expect(toggle().attributes("aria-expanded")).toBe("false");
    await openDock();

    expect(sheet().exists()).toBe(false);
  });

  it("opens to show that an action from the collapsed bar failed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const before = [doneTask(1, null), doneTask(2, null), doneTask(3, null)];
    api.getProgress.mockResolvedValue(answer(progressOf([...before, activeTask(4)])));
    api.markTaskDone.mockRejectedValue(httpError(500));
    await openDock();
    await toggle().trigger("click");

    await wrapper().get('[data-testid="challenge-dock-bar-mark-done"]').trigger("click");
    await flushPromises();

    expect(sheet().get('[data-testid="challenge-dock-failed"]').text()).toBe(
      "That didn't work. Please try again.",
    );
  });
});
