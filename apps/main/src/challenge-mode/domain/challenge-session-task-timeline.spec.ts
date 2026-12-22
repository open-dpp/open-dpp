import { describe, expect, it } from "vitest";
import type { Challenge } from "./challenge";
import { minutesAfterStart, SESSION_START, startSessionOf } from "./challenge-session.test-helpers";

const challenge: Challenge = {
  id: "bike-shop",
  title: { en: "Bike shop", de: "Fahrradladen" },
  brief: { en: "You run a bike shop.", de: "Sie führen einen Fahrradladen." },
  start: { kind: "before-sign-up" },
  tasks: [
    {
      id: "sign-up",
      goal: { en: "Get access.", de: "Verschaffen Sie sich Zugang." },
      completion: { by: "condition", condition: { kind: "user-bound" } },
      asksForRating: true,
    },
    {
      id: "look",
      goal: { en: "Have a look.", de: "Sehen Sie nach." },
      completion: { by: "participant" },
      asksForRating: true,
    },
    {
      id: "organization",
      goal: { en: "Set up the shop.", de: "Richten Sie den Laden ein." },
      completion: { by: "condition", condition: { kind: "organization-bound" } },
      asksForRating: false,
    },
  ],
};

const minutes = minutesAfterStart;

function startSession() {
  return startSessionOf(challenge);
}

describe("ChallengeSession taskTimeline, the Task sections of the Replay view", () => {
  it("brings Task 1 up at the start and the next Task once the rating is answered", () => {
    const session = startSession()
      .withTaskCompleted(challenge, "sign-up", { at: minutes(5), alreadyMet: false })
      .withRatingSent(challenge, "sign-up", { at: minutes(6), score: 4, comment: "Easy" });

    expect(session.taskTimeline(challenge)).toEqual([
      {
        taskId: "sign-up",
        outcome: "done",
        cameUpAt: SESSION_START,
        endedAt: minutes(5),
        alreadyMet: false,
        rating: {
          kind: "rating-sent",
          at: minutes(6),
          taskId: "sign-up",
          score: 4,
          comment: "Easy",
        },
      },
      {
        taskId: "look",
        outcome: "active",
        cameUpAt: minutes(6),
        endedAt: undefined,
        alreadyMet: false,
        rating: null,
      },
      {
        taskId: "organization",
        outcome: "not-reached",
        cameUpAt: undefined,
        endedAt: undefined,
        alreadyMet: false,
        rating: null,
      },
    ]);
  });

  it("ends a given-up Task at the give-up and brings the next one up at once", () => {
    const session = startSession().withTaskGivenUp(challenge, "sign-up", minutes(9));

    expect(session.taskTimeline(challenge).slice(0, 2)).toEqual([
      expect.objectContaining({
        taskId: "sign-up",
        outcome: "given-up",
        cameUpAt: SESSION_START,
        endedAt: minutes(9),
        rating: null,
      }),
      expect.objectContaining({ taskId: "look", outcome: "active", cameUpAt: minutes(9) }),
    ]);
  });

  it("tells a done mark from a completion, and keeps a skipped rating", () => {
    const session = startSession()
      .withTaskGivenUp(challenge, "sign-up", minutes(1))
      .withTaskMarkedDone(challenge, "look", minutes(3))
      .withRatingSkipped(challenge, "look", minutes(4));

    expect(session.taskTimeline(challenge)[1]).toEqual({
      taskId: "look",
      outcome: "marked-done",
      cameUpAt: minutes(1),
      endedAt: minutes(3),
      alreadyMet: false,
      rating: { kind: "rating-skipped", at: minutes(4), taskId: "look" },
    });
  });

  it("ends a goal already met when its Task came up, and the next Task comes up then", () => {
    const session = startSession()
      .withTaskGivenUp(challenge, "sign-up", minutes(1))
      .withTaskMarkedDone(challenge, "look", minutes(3))
      .withRatingSkipped(challenge, "look", minutes(4))
      .withTaskCompleted(challenge, "organization", { at: minutes(4), alreadyMet: true });

    expect(session.taskTimeline(challenge)[2]).toEqual(
      expect.objectContaining({
        outcome: "done",
        cameUpAt: minutes(4),
        endedAt: minutes(4),
        alreadyMet: true,
        rating: null,
      }),
    );
  });

  it("counts a completed Task whose rating is still pending as done, without a rating", () => {
    const session = startSession().withTaskCompleted(challenge, "sign-up", {
      at: minutes(5),
      alreadyMet: false,
    });

    expect(session.taskTimeline(challenge).map(({ outcome }) => outcome)).toEqual([
      "done",
      "not-reached",
      "not-reached",
    ]);
    expect(session.taskTimeline(challenge)[0].rating).toBeNull();
  });

  it("has no Task once the outcomes are deleted", () => {
    const deleted = startSession()
      .withTaskCompleted(challenge, "sign-up", { at: minutes(5), alreadyMet: false })
      .withReplayDeleted({ at: minutes(10), by: "participant" });

    expect(deleted.taskTimeline(challenge)).toEqual([]);
  });
});
