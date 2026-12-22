import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValueError } from "@open-dpp/exception";
import type { Challenge } from "./challenge";
import type { ChallengeSession, ChallengeSessionStartProps } from "./challenge-session";
import { minutesAfterStart, SESSION_START, startSessionOf } from "./challenge-session.test-helpers";
import { firstPassport } from "./definitions/first-passport";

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
      completion: {
        by: "condition",
        condition: { kind: "organization-bound" },
      },
      asksForRating: false,
    },
  ],
};

const START = SESSION_START;
const minutes = minutesAfterStart;

function startSession(overrides: Partial<ChallengeSessionStartProps> = {}) {
  return startSessionOf(challenge, overrides);
}

describe("ChallengeSession", () => {
  describe("start", () => {
    it("records the Participant, the consent and the deletion date promised at the start", () => {
      const session = startSession();

      expect(session.id).toEqual(expect.any(String));
      expect(session.challengeId).toBe("bike-shop");
      expect(session.participantName).toBe("Mara");
      expect(session.language).toBe("de");
      expect(session.consent).toEqual({
        text: "Mara agrees to the recording.",
        givenAt: START,
      });
      expect(session.startedAt).toEqual(START);
      expect(session.deletionDate).toEqual(new Date("2027-05-30T09:00:00.000Z"));
      expect(session.userId).toBeUndefined();
      expect(session.organizationId).toBeUndefined();
      expect(session.end).toBeUndefined();
      expect(session.entries).toEqual([]);
      expect(session.preparedAt).toBeUndefined();
    });

    it("keeps the hash of the Challenge cookie's token, by which a request finds it", () => {
      expect(startSession({ cookieTokenHash: "hash-of-token" }).cookieTokenHash).toBe(
        "hash-of-token",
      );
    });

    it("keeps the name without surrounding spaces", () => {
      expect(startSession({ participantName: "  Mara L.  " }).participantName).toBe("Mara L.");
    });

    it.each([
      ["a blank name", { participantName: "   " }],
      ["a name longer than 60 characters", { participantName: "M".repeat(61) }],
      ["a blank consent text", { consentText: " " }],
      ["no hash of the cookie token", { cookieTokenHash: "" }],
      ["a retention period of no days", { retentionDays: 0 }],
      ["a retention period in part days", { retentionDays: 1.5 }],
    ])("refuses %s", (_case, overrides) => {
      expect(() => startSession(overrides)).toThrow(ValueError);
    });

    it("makes the first Task active and hides the others", () => {
      const progress = startSession().progress(challenge);

      expect(progress).toEqual({
        tasks: [
          { taskId: "sign-up", state: "active", since: START },
          { taskId: "look", state: "hidden" },
          { taskId: "organization", state: "hidden" },
        ],
        finished: false,
      });
    });
  });
});

describe("ChallengeSession progress", () => {
  const completedSignUp = {
    kind: "task-completed",
    at: minutes(5),
    taskId: "sign-up",
    alreadyMet: false,
  };

  it("asks for a rating once the active Task is completed, before the next goal shows", () => {
    const session = startSession();

    const completed = session.withTaskCompleted(challenge, "sign-up", {
      at: minutes(5),
      alreadyMet: false,
    });

    expect(completed.progress(challenge).tasks).toEqual([
      { taskId: "sign-up", state: "awaiting-rating", completion: completedSignUp },
      { taskId: "look", state: "hidden" },
      { taskId: "organization", state: "hidden" },
    ]);
    expect(session.entries).toEqual([]);
  });

  it("shows the next goal once the rating is sent", () => {
    const rated = startSession()
      .withTaskCompleted(challenge, "sign-up", { at: minutes(5), alreadyMet: false })
      .withRatingSent(challenge, "sign-up", { at: minutes(6), score: 4, comment: " Easy " });

    expect(rated.progress(challenge).tasks).toEqual([
      {
        taskId: "sign-up",
        state: "done",
        completion: completedSignUp,
        rating: {
          kind: "rating-sent",
          at: minutes(6),
          taskId: "sign-up",
          score: 4,
          comment: "Easy",
        },
      },
      { taskId: "look", state: "active", since: minutes(6) },
      { taskId: "organization", state: "hidden" },
    ]);
  });

  it("completes a goal already met when its Task came up without asking for a rating", () => {
    const session = startSession().withTaskCompleted(challenge, "sign-up", {
      at: minutes(5),
      alreadyMet: true,
    });

    expect(session.progress(challenge).tasks.slice(0, 2)).toEqual([
      {
        taskId: "sign-up",
        state: "done",
        completion: { ...completedSignUp, alreadyMet: true },
        rating: null,
      },
      { taskId: "look", state: "active", since: minutes(5) },
    ]);
  });

  it("moves on without a rating when the active Task is given up", () => {
    const session = startSession().withTaskGivenUp(challenge, "sign-up", minutes(9));

    expect(session.progress(challenge).tasks.slice(0, 2)).toEqual([
      {
        taskId: "sign-up",
        state: "given-up",
        givenUp: { kind: "task-given-up", at: minutes(9), taskId: "sign-up" },
      },
      { taskId: "look", state: "active", since: minutes(9) },
    ]);
  });

  it("asks for a rating once the Participant marks their Task done", () => {
    const session = startSession()
      .withTaskGivenUp(challenge, "sign-up", minutes(1))
      .withTaskMarkedDone(challenge, "look", minutes(3));

    expect(session.progress(challenge).tasks[1]).toEqual({
      taskId: "look",
      state: "awaiting-rating",
      completion: { kind: "task-marked-done", at: minutes(3), taskId: "look" },
    });
  });

  it("is finished once every Task has ended and no rating is pending", () => {
    const beforeLast = startSession()
      .withTaskGivenUp(challenge, "sign-up", minutes(1))
      .withTaskMarkedDone(challenge, "look", minutes(3))
      .withRatingSkipped(challenge, "look", minutes(4));

    const last = beforeLast.withTaskCompleted(challenge, "organization", {
      at: minutes(8),
      alreadyMet: false,
    });

    expect(beforeLast.progress(challenge).finished).toBe(false);
    expect(last.progress(challenge)).toEqual({
      tasks: [
        expect.objectContaining({ taskId: "sign-up", state: "given-up" }),
        expect.objectContaining({ taskId: "look", state: "done" }),
        {
          taskId: "organization",
          state: "done",
          completion: {
            kind: "task-completed",
            at: minutes(8),
            taskId: "organization",
            alreadyMet: false,
          },
          rating: null,
        },
      ],
      finished: true,
    });
  });

  it("shows the next goal once the rating is skipped", () => {
    const skipped = startSession()
      .withTaskCompleted(challenge, "sign-up", { at: minutes(5), alreadyMet: false })
      .withRatingSkipped(challenge, "sign-up", minutes(7));

    expect(skipped.progress(challenge).tasks.slice(0, 2)).toEqual([
      {
        taskId: "sign-up",
        state: "done",
        completion: completedSignUp,
        rating: { kind: "rating-skipped", at: minutes(7), taskId: "sign-up" },
      },
      { taskId: "look", state: "active", since: minutes(7) },
    ]);
  });
});

describe("ChallengeSession refuses outcomes that do not fit", () => {
  const atRating = () =>
    startSession().withTaskCompleted(challenge, "sign-up", { at: minutes(5), alreadyMet: false });
  const atLook = () => startSession().withTaskGivenUp(challenge, "sign-up", minutes(1));

  it.each<[string, () => unknown]>([
    [
      "completing a Task that is not active yet",
      () =>
        startSession().withTaskCompleted(challenge, "organization", {
          at: minutes(1),
          alreadyMet: false,
        }),
    ],
    [
      "completing a Task twice",
      () =>
        atRating().withTaskCompleted(challenge, "sign-up", { at: minutes(6), alreadyMet: false }),
    ],
    [
      "giving up a Task waiting for its rating",
      () => atRating().withTaskGivenUp(challenge, "sign-up", minutes(6)),
    ],
    [
      "giving up a Task that is not active yet",
      () => startSession().withTaskGivenUp(challenge, "look", minutes(1)),
    ],
    [
      "rating the active Task",
      () => startSession().withRatingSkipped(challenge, "sign-up", minutes(1)),
    ],
    [
      "rating a Task twice",
      () =>
        atRating()
          .withRatingSkipped(challenge, "sign-up", minutes(6))
          .withRatingSent(challenge, "sign-up", { at: minutes(7), score: 5 }),
    ],
    [
      "rating a Task already met",
      () =>
        startSession()
          .withTaskCompleted(challenge, "sign-up", { at: minutes(1), alreadyMet: true })
          .withRatingSkipped(challenge, "sign-up", minutes(2)),
    ],
  ])("refuses %s as a conflict", (_case, act) => {
    expect(act).toThrow(ConflictError);
  });

  it.each<[string, () => unknown]>([
    [
      "marking done a Task that completes by itself",
      () => startSession().withTaskMarkedDone(challenge, "sign-up", minutes(1)),
    ],
    [
      "completing by a check a Task the Participant marks done",
      () => atLook().withTaskCompleted(challenge, "look", { at: minutes(2), alreadyMet: false }),
    ],
    ["an unknown Task", () => startSession().withTaskGivenUp(challenge, "fly", minutes(1))],
    [
      "another Challenge",
      () => startSession().withTaskGivenUp({ ...challenge, id: "other" }, "sign-up", minutes(1)),
    ],
    [
      "a score of 0",
      () => atRating().withRatingSent(challenge, "sign-up", { at: minutes(6), score: 0 }),
    ],
    [
      "a score of 6",
      () => atRating().withRatingSent(challenge, "sign-up", { at: minutes(6), score: 6 }),
    ],
    [
      "a score in between",
      () => atRating().withRatingSent(challenge, "sign-up", { at: minutes(6), score: 2.5 }),
    ],
    [
      "a comment of more than 2000 characters",
      () =>
        atRating().withRatingSent(challenge, "sign-up", {
          at: minutes(6),
          comment: "x".repeat(2001),
        }),
    ],
    [
      "a rating with neither score nor comment",
      () => atRating().withRatingSent(challenge, "sign-up", { at: minutes(6), comment: "  " }),
    ],
  ])("refuses %s as invalid", (_case, act) => {
    expect(act).toThrow(ValueError);
  });

  it("drops a blank comment next to a score", () => {
    const rated = atRating().withRatingSent(challenge, "sign-up", {
      at: minutes(6),
      score: 3,
      comment: "   ",
    });

    expect(rated.entries.at(-1)).toEqual({
      kind: "rating-sent",
      at: minutes(6),
      taskId: "sign-up",
      score: 3,
    });
  });
});

describe("ChallengeSession end", () => {
  const THREE_HOURS = 3 * 60;

  it("runs from its start until 3 hours later", () => {
    const session = startSession();

    expect(session.isRunningAt(START)).toBe(true);
    expect(session.isRunningAt(minutes(THREE_HOURS - 1))).toBe(true);
    expect(session.isRunningAt(minutes(THREE_HOURS))).toBe(false);
  });

  it("ends once the last Task has ended", () => {
    const session = startSession()
      .withTaskGivenUp(challenge, "sign-up", minutes(1))
      .withTaskGivenUp(challenge, "look", minutes(2))
      .withTaskCompleted(challenge, "organization", { at: minutes(8), alreadyMet: false });

    expect(session.end).toEqual({ at: minutes(8), reason: "finished" });
    expect(session.isRunningAt(minutes(9))).toBe(false);
  });

  it("waits for the last Task's rating before it ends", () => {
    const lastAsksForRating = {
      ...challenge,
      tasks: challenge.tasks.map((task) => ({ ...task, asksForRating: true })),
    };
    const completed = startSessionOf(lastAsksForRating)
      .withTaskGivenUp(lastAsksForRating, "sign-up", minutes(1))
      .withTaskGivenUp(lastAsksForRating, "look", minutes(2))
      .withTaskCompleted(lastAsksForRating, "organization", { at: minutes(8), alreadyMet: false });

    const rated = completed.withRatingSkipped(lastAsksForRating, "organization", minutes(9));

    expect(completed.end).toBeUndefined();
    expect(rated.end).toEqual({ at: minutes(9), reason: "finished" });
  });

  it.each(["withdrawn", "signed-out", "replaced", "switched-off", "failed"] as const)(
    "ends for the reason %s",
    (reason) => {
      const ended = startSession().withEnd(reason, minutes(20));

      expect(ended.end).toEqual({ at: minutes(20), reason });
      expect(ended.isRunningAt(minutes(21))).toBe(false);
    },
  );

  it("leaves the reason finished to the outcome of the last Task", () => {
    // @ts-expect-error The type refuses it already; the domain refuses it for untyped callers too
    expect(() => startSession().withEnd("finished", minutes(20))).toThrow(ValueError);
  });

  it("ends only once", () => {
    const ended = startSession().withEnd("signed-out", minutes(20));

    expect(() => ended.withEnd("replaced", minutes(21))).toThrow(ConflictError);
  });

  it("takes no outcome after its end", () => {
    const ended = startSession().withEnd("signed-out", minutes(20));

    expect(() => ended.withTaskGivenUp(challenge, "sign-up", minutes(21))).toThrow(ConflictError);
  });

  it("takes no outcome after its time limit", () => {
    expect(() =>
      startSession().withTaskGivenUp(challenge, "sign-up", minutes(THREE_HOURS)),
    ).toThrow(ConflictError);
  });
});

describe("ChallengeSession throwaway User", () => {
  it("is the User a start that prepares an Organization made", () => {
    const session = startSessionOf(firstPassport).withUserBound("user-1", minutes(1));

    expect(session.throwawayUserIdFor(firstPassport)).toBe("user-1");
  });

  it("is nobody in a Challenge that starts before sign-up: that User is the Participant's own", () => {
    const session = startSession().withUserBound("user-1", minutes(1));

    expect(session.throwawayUserIdFor(challenge)).toBeUndefined();
  });

  it("is nobody before the start has made a User", () => {
    expect(startSessionOf(firstPassport).throwawayUserIdFor(firstPassport)).toBeUndefined();
  });
});

describe("ChallengeSession binding what the Participant makes", () => {
  it("awaits the User who signs up, in a Challenge that starts before sign-up", () => {
    expect(startSession().awaitsSignedUpUser(challenge, minutes(1))).toBe(true);
  });

  it("awaits no second User: only the first sign-up counts", () => {
    const bound = startSession().withUserBound("user-1", minutes(1));

    expect(bound.awaitsSignedUpUser(challenge, minutes(2))).toBe(false);
  });

  it("awaits no User in a Challenge that prepares its own", () => {
    expect(startSessionOf(firstPassport).awaitsSignedUpUser(firstPassport, minutes(1))).toBe(false);
  });

  it.each([
    [
      "after its end",
      (session: ChallengeSession) => session.withEnd("withdrawn", minutes(1)),
      minutes(2),
    ],
    ["after its time limit", (session: ChallengeSession) => session, minutes(3 * 60)],
  ])("awaits nothing %s", (_case, change, now) => {
    const withUser = startSession().withUserBound("user-1", minutes(0));

    expect(change(startSession()).awaitsSignedUpUser(challenge, now)).toBe(false);
    expect(change(withUser).awaitsOrganizationOf(challenge, "user-1", now)).toBe(false);
  });

  it("awaits the first Organization its bound User creates", () => {
    const bound = startSession().withUserBound("user-1", minutes(1));

    expect(bound.awaitsOrganizationOf(challenge, "user-1", minutes(2))).toBe(true);
    expect(bound.awaitsOrganizationOf(challenge, "user-2", minutes(2))).toBe(false);
  });

  it("awaits no Organization before a User is bound, nor a second one", () => {
    const withOrganization = startSession()
      .withUserBound("user-1", minutes(1))
      .withOrganizationBound("org-1", minutes(2));

    expect(startSession().awaitsOrganizationOf(challenge, "user-1", minutes(2))).toBe(false);
    expect(withOrganization.awaitsOrganizationOf(challenge, "user-1", minutes(3))).toBe(false);
  });

  it("awaits nothing for another Challenge than its own", () => {
    const bound = startSession().withUserBound("user-1", minutes(1));
    const other: Challenge = { ...challenge, id: "other-shop" };

    expect(startSession().awaitsSignedUpUser(other, minutes(1))).toBe(false);
    expect(bound.awaitsOrganizationOf(other, "user-1", minutes(2))).toBe(false);
  });

  it("awaits no Organization in a Challenge that prepares its own", () => {
    const prepared = startSessionOf(firstPassport).withUserBound("user-1", minutes(1));

    expect(prepared.awaitsOrganizationOf(firstPassport, "user-1", minutes(2))).toBe(false);
  });
});

describe("ChallengeSession hand-over at the end of its start", () => {
  it("is handed over while it runs and Challenge Mode is on", () => {
    expect(() => startSession().assertMayBeHandedOverAt(minutes(1), true)).not.toThrow();
  });

  it.each([
    ["Challenge Mode is off", startSession(), true],
    ["it has ended", startSession().withEnd("switched-off", minutes(1)), false],
  ])("is refused with a conflict once %s", (_case, session, ended) => {
    expect(() => session.assertMayBeHandedOverAt(minutes(2), !ended)).toThrow(ConflictError);
  });
});

describe("ChallengeSession Close", () => {
  it("is closed once it has ended", () => {
    const ended = startSession().withEnd("signed-out", minutes(1));

    expect(() => ended.assertMayBeClosedAt(minutes(2))).not.toThrow();
  });

  it("is closed once it has passed its time limit", () => {
    expect(() => startSession().assertMayBeClosedAt(minutes(3 * 60))).not.toThrow();
  });

  it("is refused with a conflict while it runs", () => {
    expect(() => startSession().assertMayBeClosedAt(minutes(1))).toThrow(ConflictError);
  });
});

describe("ChallengeSession preparation", () => {
  it("keeps the moment its preparation finished", () => {
    const prepared = startSession().withPrepared(minutes(1));

    expect(prepared.preparedAt).toEqual(minutes(1));
  });

  it("is prepared only once", () => {
    const prepared = startSession().withPrepared(minutes(1));

    expect(() => prepared.withPrepared(minutes(2))).toThrow(ConflictError);
  });

  it("is not prepared after its end", () => {
    const failed = startSession().withEnd("failed", minutes(1));

    expect(() => failed.withPrepared(minutes(2))).toThrow(ConflictError);
  });
});

describe("ChallengeSession bindings and reports", () => {
  it("keeps the bound User and the time it was bound", () => {
    const session = startSession().withUserBound("user-1", minutes(4));

    expect(session.userId).toBe("user-1");
    expect(session.entries).toEqual([{ kind: "user-bound", at: minutes(4), userId: "user-1" }]);
  });

  it("keeps the bound Organization and the time it was bound", () => {
    const session = startSession().withOrganizationBound("org-1", minutes(6));

    expect(session.organizationId).toBe("org-1");
    expect(session.entries).toEqual([
      { kind: "organization-bound", at: minutes(6), organizationId: "org-1" },
    ]);
  });

  it("binds only the first User and the first Organization", () => {
    const bound = startSession()
      .withUserBound("user-1", minutes(4))
      .withOrganizationBound("org-1", minutes(6));

    expect(() => bound.withUserBound("user-2", minutes(7))).toThrow(ConflictError);
    expect(() => bound.withOrganizationBound("org-2", minutes(7))).toThrow(ConflictError);
  });

  it("binds nothing after its end", () => {
    const ended = startSession().withEnd("signed-out", minutes(20));

    expect(() => ended.withUserBound("user-1", minutes(21))).toThrow(ConflictError);
  });

  it("keeps a reported download of its Organization's Permalink, whatever Task is active", () => {
    const withOrganization = startSession().withOrganizationBound("org-1", minutes(1));

    const session = withOrganization.withDataCarrierDownloaded(
      { at: minutes(30), permalinkId: "permalink-1", format: "png" },
      "org-1",
    );

    expect(session.entries.at(-1)).toEqual({
      kind: "data-carrier-downloaded",
      at: minutes(30),
      permalinkId: "permalink-1",
      format: "png",
    });
    expect(session.downloadedPermalinkIds).toEqual(["permalink-1"]);
  });

  it.each([
    ["of another Organization", "org-2"],
    ["of no Organization known", undefined],
  ])("refuses a reported download of a Permalink %s", (_, permalinkOrganizationId) => {
    const withOrganization = startSession().withOrganizationBound("org-1", minutes(1));
    const report = { at: minutes(30), permalinkId: "permalink-1", format: "png" } as const;

    expect(() =>
      withOrganization.withDataCarrierDownloaded(report, permalinkOrganizationId),
    ).toThrow(NotFoundError);
  });

  it("refuses a reported download while it has no Organization", () => {
    const report = { at: minutes(30), permalinkId: "permalink-1", format: "png" } as const;

    expect(() => startSession().withDataCarrierDownloaded(report, "org-1")).toThrow(NotFoundError);
  });
});
