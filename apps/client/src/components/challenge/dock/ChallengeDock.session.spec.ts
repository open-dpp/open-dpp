import { flushPromises } from "@vue/test-utils";
import type { ConfirmationOptions } from "primevue/confirmationoptions";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeTask,
  answer,
  doneTask,
  endedOf,
  httpError,
  progressOf,
  WITHDRAWN,
} from "../../../lib/challenge-progress.test-helpers";
import { useDockSpec } from "./challenge-dock.test-helpers";

const mocks = vi.hoisted(() => ({
  challengeMode: {} as Record<string, unknown>,
  confirm: vi.fn(),
}));

vi.mock("../../../lib/api-client.ts", () => ({
  default: { dpp: { challengeMode: mocks.challengeMode } },
}));
vi.mock("primevue/useconfirm", () => ({ useConfirm: () => ({ require: mocks.confirm }) }));

const DAY_MS = 24 * 60 * 60 * 1000;

describe("ChallengeDock: the clock and the end of a session", () => {
  const { api, openDock, dock, sheet, buttonNamed } = useDockSpec(mocks.challengeMode);
  const clock = () => sheet().find('[data-testid="challenge-dock-clock"]');
  const shownTime = () => clock().get("time").attributes("datetime");
  /** Answers the confirmation the dock asked for, and returns what it asked. */
  function answerConfirmation(accept: boolean): ConfirmationOptions {
    const options = mocks.confirm.mock.calls.at(-1)![0] as ConfirmationOptions;
    if (accept) options.accept?.();
    else options.reject?.();
    return options;
  }

  beforeEach(() => {
    mocks.confirm.mockReset();
  });

  describe("the Simulated Clock", () => {
    it("shows the simulated time, ticking, with the steps it moves by", async () => {
      api.getProgress.mockResolvedValue(
        answer(progressOf([activeTask(1)], { clockOffsetMs: DAY_MS })),
      );
      await openDock();

      expect(clock().text()).toContain("Simulated time");
      expect(shownTime()).toBe("2026-12-22T10:00:00.000Z");
      expect(clock().get('[role="group"]').attributes("aria-label")).toBe("Move time forward");
      expect(
        clock()
          .findAll("button")
          .map((button) => button.text()),
      ).toEqual(["+1 hour", "+1 day", "+1 week"]);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(shownTime()).toBe("2026-12-22T10:01:00.000Z");
    });

    it("moves only once the backend has answered, and takes no second move meanwhile", async () => {
      let answerMove: (value: unknown) => void = () => {};
      api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));
      api.moveClock.mockReturnValue(new Promise((resolve) => (answerMove = resolve)));
      await openDock();

      await buttonNamed("+1 day").trigger("click");
      await buttonNamed("+1 week").trigger("click");
      expect(buttonNamed("+1 day").attributes("aria-busy")).toBe("true");
      expect(shownTime()).toBe("2026-12-21T10:00:00.000Z");
      answerMove(answer(progressOf([activeTask(1)], { clockOffsetMs: DAY_MS })));
      await flushPromises();

      expect(api.moveClock).toHaveBeenCalledExactlyOnceWith("day");
      expect(buttonNamed("+1 day").attributes("aria-busy")).toBeUndefined();
      expect(shownTime()).toBe("2026-12-22T10:00:00.000Z");
    });

    it("says when the clock could not move", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));
      api.moveClock.mockRejectedValue(httpError(429));
      await openDock();

      await buttonNamed("+1 hour").trigger("click");
      await flushPromises();

      expect(sheet().get('[data-testid="challenge-dock-failed"]').text()).toBe(
        "That didn't work. Please try again.",
      );
    });

    it("is gone once the session has ended", async () => {
      api.getProgress.mockResolvedValue(answer(endedOf([activeTask(1)], "signed-out")));

      await openDock();

      expect(clock().exists()).toBe(false);
    });
  });

  describe("the recording", () => {
    it("deletes the recording during the session after one confirmation", async () => {
      api.getProgress.mockResolvedValue(answer(progressOf([doneTask(1, null), activeTask(2)])));
      api.withdrawCurrentSession.mockResolvedValue(answer(WITHDRAWN));
      await openDock();
      expect(sheet().text()).toContain("This session is being recorded");

      await buttonNamed("Stop and delete recording").trigger("click");
      const asked = answerConfirmation(true);
      await flushPromises();

      expect(asked).toMatchObject({
        header: "Delete the recording?",
        message:
          "This ends the session and deletes its recording, your name and your answers at once. This cannot be undone.",
        acceptProps: { label: "Delete" },
        rejectProps: { label: "Keep it" },
      });
      expect(api.withdrawCurrentSession).toHaveBeenCalledOnce();
      expect(sheet().text()).toContain("Session ended. Its recording has been deleted.");
      expect(sheet().find('[data-testid="challenge-dock-finished-task"]').exists()).toBe(false);
    });

    it("keeps the recording when the Participant keeps it", async () => {
      api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));
      await openDock();

      await buttonNamed("Stop and delete recording").trigger("click");
      answerConfirmation(false);
      await flushPromises();

      expect(api.withdrawCurrentSession).not.toHaveBeenCalled();
    });

    it("says when the recording stopped and when it will be deleted, after the end", async () => {
      api.getProgress.mockResolvedValue(answer(endedOf([activeTask(1)], "time-limit")));

      await openDock();

      expect(sheet().text()).not.toContain("This session is being recorded");
      expect(sheet().text()).toContain("Recording stopped. It will be deleted on March 21, 2027.");
      const withdrawUrl = `${window.location.origin}/challenge/withdraw`;
      expect(sheet().text()).toContain(
        `You can delete it now, or later at ${withdrawUrl} with your access code.`,
      );
      expect(sheet().get(`a[href="${withdrawUrl}"]`).text()).toBe(withdrawUrl);
    });

    it("gives the date in German when the app speaks German", async () => {
      api.getProgress.mockResolvedValue(answer(endedOf([activeTask(1)], "time-limit")));

      await openDock({ locale: "de-DE" });

      expect(sheet().text()).toContain(
        "Die Aufzeichnung ist beendet. Sie wird am 21. März 2027 gelöscht.",
      );
    });

    it("deletes the recording after the end after one confirmation", async () => {
      api.getProgress.mockResolvedValue(answer(endedOf([activeTask(1)], "time-limit")));
      api.withdrawCurrentSession.mockResolvedValue(answer(WITHDRAWN));
      await openDock();

      await buttonNamed("Delete recording").trigger("click");
      const asked = answerConfirmation(true);
      await flushPromises();

      expect(asked.message).toBe(
        "This deletes the recording, your name and your answers at once. This cannot be undone.",
      );
      expect(sheet().text()).toContain("Session ended. Its recording has been deleted.");
      expect(sheet().text()).not.toContain("Recording stopped.");
      expect(
        sheet()
          .findAll("button")
          .map((button) => button.text()),
      ).not.toContain("Delete recording");
    });

    it("shows what is there now when another tab deleted the recording first", async () => {
      api.getProgress
        .mockResolvedValueOnce(answer(endedOf([activeTask(1)], "time-limit")))
        .mockResolvedValue(answer(WITHDRAWN));
      api.withdrawCurrentSession.mockRejectedValue(httpError(409));
      await openDock();

      await buttonNamed("Delete recording").trigger("click");
      answerConfirmation(true);
      await flushPromises();

      expect(sheet().text()).toContain("Session ended. Its recording has been deleted.");
    });
  });

  describe("Close", () => {
    it("takes the dock off every page once the session has ended", async () => {
      api.getProgress.mockResolvedValue(answer(WITHDRAWN));
      api.closeCurrentSession.mockResolvedValue({ data: undefined });
      await openDock();

      await buttonNamed("Close").trigger("click");
      await flushPromises();

      expect(api.closeCurrentSession).toHaveBeenCalledOnce();
      expect(dock().exists()).toBe(false);
      expect(localStorage.length).toBe(0);
    });

    it("is not offered while the session runs", async () => {
      api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));

      await openDock();

      expect(
        sheet()
          .findAll("button")
          .map((button) => button.text()),
      ).not.toContain("Close");
    });

    it("says when the dock could not close", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      api.getProgress.mockResolvedValue(answer(WITHDRAWN));
      api.closeCurrentSession.mockRejectedValue(httpError(500));
      await openDock();

      await buttonNamed("Close").trigger("click");
      await flushPromises();

      expect(dock().exists()).toBe(true);
      expect(sheet().get('[data-testid="challenge-dock-failed"]').text()).toBe(
        "That didn't work. Please try again.",
      );
    });
  });

  describe("its place on the page", () => {
    it("reserves its height at the bottom of the page while it shows", async () => {
      api.getProgress.mockResolvedValue(answer(WITHDRAWN));
      api.closeCurrentSession.mockResolvedValue({ data: undefined });
      await openDock();
      expect(document.body.style.paddingBottom).toBe("4rem");

      await buttonNamed("Close").trigger("click");
      await flushPromises();

      expect(document.body.style.paddingBottom).toBe("");
    });

    it("starts right of the sidebar in the back office, and spans the page elsewhere", async () => {
      api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));
      await openDock({ layout: "default" });
      expect(dock().classes()).toContain("lg:left-72");

      await openDock({ layout: "presentation" });

      expect(dock().classes()).not.toContain("lg:left-72");
    });
  });
});
