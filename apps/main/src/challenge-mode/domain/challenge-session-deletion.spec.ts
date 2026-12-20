import { describe, expect, it } from "vitest";
import { ConflictError } from "@open-dpp/exception";
import {
  type ChallengeSession,
  ReplayAlreadyDeletedError,
  ReplayClosedError,
} from "./challenge-session";
import { minutesAfterStart as minutes, startSessionOf } from "./challenge-session.test-helpers";
import { onboarding } from "./definitions/onboarding";

/** A running Onboarding session with a bound User, a given-up Task and a stored batch. */
function sessionWithOutcomes(): ChallengeSession {
  const withOutcomes = startSessionOf(onboarding)
    .withUserBound("user-1", minutes(1))
    .withTaskGivenUp(onboarding, "own-access", minutes(2));
  return withOutcomes.withReplayBatch(
    {
      tabId: "tab-1",
      segmentId: "segment-a",
      bytes: 2_000,
      firstEventAt: minutes(1),
      lastEventAt: minutes(2),
    },
    minutes(2),
    undefined,
  ).challengeSession;
}

describe("ChallengeSession deletion of its Replay", () => {
  it("withdrawn while running, it ends as withdrawn and keeps only a nameless consent record", () => {
    const withdrawn = sessionWithOutcomes().withReplayDeleted({
      at: minutes(5),
      by: "participant",
    });

    expect(withdrawn.end).toEqual({ at: minutes(5), reason: "withdrawn" });
    expect(withdrawn.replayDeletion).toEqual({ at: minutes(5), by: "participant" });
    expect(withdrawn.participantName).toBeUndefined();
    expect(withdrawn.entries).toEqual([]);
    expect(withdrawn.replay).toBeUndefined();
    expect(withdrawn.consent).toEqual({
      text: "Mara agrees to the recording.",
      givenAt: minutes(0),
    });
  });

  it("refuses an admin's delete while the Challenge Session runs: no admin action ends one", () => {
    expect(() => sessionWithOutcomes().withReplayDeleted({ at: minutes(5), by: "admin" })).toThrow(
      ConflictError,
    );
  });

  it.each(["participant", "admin"] as const)(
    "deleted by the %s after an ordinary end, it keeps how it ended",
    (by) => {
      const finishedAt = minutes(10);
      const ended = sessionWithOutcomes().withEnd("signed-out", finishedAt);

      const deleted = ended.withReplayDeleted({ at: minutes(20), by });

      expect(deleted.end).toEqual({ at: finishedAt, reason: "signed-out" });
      expect(deleted.replayDeletion).toEqual({ at: minutes(20), by });
      expect(deleted.participantName).toBeUndefined();
      expect(deleted.entries).toEqual([]);
      expect(deleted.replay).toBeUndefined();
    },
  );

  it("refuses to delete a Replay twice", () => {
    const deleted = sessionWithOutcomes().withReplayDeleted({ at: minutes(5), by: "participant" });

    expect(() => deleted.withReplayDeleted({ at: minutes(6), by: "admin" })).toThrow(
      ReplayAlreadyDeletedError,
    );
  });

  it("shows no Task once the outcomes are deleted, and stays finished if it was", () => {
    const finished = onboarding.tasks.reduce(
      (session, task, index) => session.withTaskGivenUp(onboarding, task.id, minutes(3 + index)),
      startSessionOf(onboarding),
    );
    expect(finished.end?.reason).toBe("finished");

    const progress = finished
      .withReplayDeleted({ at: minutes(20), by: "admin" })
      .progress(onboarding);

    expect(progress).toEqual({ tasks: [], finished: true });
  });

  it("shows no Task once withdrawn while running, and is not finished", () => {
    const withdrawn = sessionWithOutcomes().withReplayDeleted({
      at: minutes(5),
      by: "participant",
    });

    expect(withdrawn.progress(onboarding)).toEqual({ tasks: [], finished: false });
  });

  it.each([
    ["de", "Teilnehmer*in"],
    ["en", "Participant"],
  ] as const)(
    "names the throwaway User after the Participant, then neutrally (%s) once the name is deleted",
    (language, neutral) => {
      const session = startSessionOf(onboarding, { language });

      const deleted = session.withReplayDeleted({ at: minutes(5), by: "participant" });

      expect(session.nameForThrowawayUser()).toBe("Mara");
      expect(deleted.nameForThrowawayUser()).toBe(neutral);
    },
  );

  it("takes no batch after a deletion, not even within 30 seconds of an ordinary end", () => {
    const endedAt = minutes(10);
    const deleted = sessionWithOutcomes()
      .withEnd("signed-out", endedAt)
      .withReplayDeleted({ at: new Date(endedAt.getTime() + 5_000), by: "admin" });

    expect(() =>
      deleted.withReplayBatch(
        {
          tabId: "tab-1",
          segmentId: "segment-a",
          bytes: 100,
          firstEventAt: endedAt,
          lastEventAt: endedAt,
        },
        new Date(endedAt.getTime() + 10_000),
        deleted.id,
      ),
    ).toThrow(ReplayClosedError);
  });
});
