import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { CHALLENGE_DOCK_KEY } from "../const.ts";
import {
  activeTask,
  awaitingRating,
  doneTask,
  endedOf,
  givenUpTask,
  progressOf,
} from "../lib/challenge-progress.test-helpers.ts";
import { useChallengeDockStore } from "./challenge-dock.ts";

/** The dock's store as a page that loads anew, or another tab, gets it: same browser storage. */
function onAnotherPage() {
  setActivePinia(createPinia());
  return useChallengeDockStore();
}

describe("challenge dock store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("opens the first time the browser sees a session", () => {
    const dock = useChallengeDockStore();

    dock.observe(progressOf([activeTask(1)]));

    expect(dock.expanded).toBe(true);
    expect(dock.remembersSession).toBe(true);
  });

  it("stays as the Participant left it, on every page of the browser", async () => {
    const dock = useChallengeDockStore();
    dock.observe(progressOf([activeTask(1)]));

    dock.setExpanded(false);
    await nextTick();
    const elsewhere = onAnotherPage();
    elsewhere.observe(progressOf([activeTask(1)]));

    expect(dock.expanded).toBe(false);
    expect(elsewhere.expanded).toBe(false);
  });

  it("opens whenever a Task ends in front of the Participant", () => {
    const dock = useChallengeDockStore();
    dock.observe(progressOf([activeTask(1)]));
    dock.setExpanded(false);

    dock.observe(progressOf([awaitingRating(1)]));
    expect(dock.expanded).toBe(true);
    dock.setExpanded(false);
    dock.observe(progressOf([doneTask(1, null), givenUpTask(2), activeTask(3)]));

    expect(dock.expanded).toBe(true);
  });

  it("does not open for a Task already met when it came up", () => {
    const dock = useChallengeDockStore();
    dock.observe(progressOf([doneTask(1, null), activeTask(2)]));
    dock.setExpanded(false);

    dock.observe(progressOf([doneTask(1, null), doneTask(2, null, true), activeTask(3)]));

    expect(dock.expanded).toBe(false);
  });

  it("opens when the session ends", () => {
    const dock = useChallengeDockStore();
    dock.observe(progressOf([activeTask(1)]));
    dock.setExpanded(false);

    dock.observe(endedOf([activeTask(1)], "time-limit"));

    expect(dock.expanded).toBe(true);
  });

  it("opens again for a new session, however the one before was left", () => {
    const dock = useChallengeDockStore();
    dock.observe(progressOf([activeTask(1)], { startedAt: "2026-12-20T09:00:00.000Z" }));
    dock.setExpanded(false);

    dock.observe(progressOf([activeTask(1)]));

    expect(dock.expanded).toBe(true);
  });

  it("forgets the session once the browser has none, and cannot be opened then", () => {
    const dock = useChallengeDockStore();
    dock.observe(progressOf([activeTask(1)]));

    dock.observe(null);
    dock.setExpanded(true);

    expect(dock.expanded).toBe(false);
    expect(dock.remembersSession).toBe(false);
    expect(localStorage.getItem(CHALLENGE_DOCK_KEY)).toBeNull();
  });

  it("takes storage it cannot read for nothing remembered", () => {
    localStorage.setItem(CHALLENGE_DOCK_KEY, '{"expanded":"no"}');
    const dock = onAnotherPage();

    expect(dock.remembersSession).toBe(false);
    dock.observe(progressOf([doneTask(1, null), activeTask(2)]));

    expect(dock.expanded).toBe(true);
  });
});
