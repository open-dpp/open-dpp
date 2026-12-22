import { describe, expect, it } from "vitest";
import { makeListedChallengeSession } from "./listed-challenge-session.ts";
import { afterStart, listedSession, sessionTask } from "./listed-challenge-session.test-helpers.ts";

describe("listedChallengeSession", () => {
  it("can be watched once it has ended, while its Replay is kept", () => {
    expect(makeListedChallengeSession(listedSession()).canBeWatched()).toBe(true);
    expect(makeListedChallengeSession(listedSession({ end: null })).canBeWatched()).toBe(false);
    expect(
      makeListedChallengeSession(
        listedSession({ replayDeletion: { at: afterStart(20 * 60_000), by: "admin" } }),
      ).canBeWatched(),
    ).toBe(false);
  });

  it("lets an instance admin delete its Replay only once it has ended", () => {
    expect(makeListedChallengeSession(listedSession()).canBeDeleted()).toBe(true);
    expect(makeListedChallengeSession(listedSession({ end: null })).canBeDeleted()).toBe(false);
  });

  it("lasted from its start to its end, and has no duration while it runs", () => {
    expect(makeListedChallengeSession(listedSession()).durationMs()).toBe(15 * 60_000);
    expect(makeListedChallengeSession(listedSession({ end: null })).durationMs()).toBeNull();
  });

  it.each([
    ["done", sessionTask({ outcome: "done" }), {}, "done"],
    [
      "done already when it came up",
      sessionTask({ outcome: "done", alreadyMet: true }),
      {},
      "already-met",
    ],
    ["marked done", sessionTask({ outcome: "marked-done" }), {}, "marked-done"],
    ["given up", sessionTask({ outcome: "given-up" }), {}, "given-up"],
    ["active in a running session", sessionTask({ outcome: "active" }), { end: null }, "active"],
    ["active when the session ended", sessionTask({ outcome: "active" }), {}, "unfinished"],
    ["never reached", sessionTask({ outcome: "not-reached" }), {}, "not-reached"],
  ] as const)("reads a Task %s as %s", (_case, task, overrides, expected) => {
    const session = makeListedChallengeSession(listedSession({ ...overrides, tasks: [task] }));

    expect(session.statusOf(task)).toBe(expected);
  });

  it("reads a Task's goal in the admin's language", () => {
    const session = makeListedChallengeSession(listedSession());
    const task = sessionTask({ goal: { en: "Get access.", de: "Verschaffen Sie sich Zugang." } });

    expect(session.goalIn(task, "de-DE")).toBe("Verschaffen Sie sich Zugang.");
    expect(session.goalIn(task, "en-US")).toBe("Get access.");
  });
});
