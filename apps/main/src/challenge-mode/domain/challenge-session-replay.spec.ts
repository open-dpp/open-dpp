import { describe, expect, it } from "vitest";
import { ConflictError, ValueError } from "@open-dpp/exception";
import {
  type ChallengeSession,
  type ExplicitEndReason,
  ReplayClosedError,
  ReplayCutOffError,
  ReplaySegmentElsewhereError,
} from "./challenge-session";
import { minutesAfterStart as minutes, startSessionOf } from "./challenge-session.test-helpers";
import { onboarding } from "./definitions/onboarding";
import type { MeasuredReplayBatch } from "./replay-summary";

const MB = 1024 * 1024;

/** The given number of seconds after `at`. */
function secondsAfter(at: Date, count: number): Date {
  return new Date(at.getTime() + count * 1000);
}

/** A batch as the backend measured it: 2 kB of events from 10:00:00 to 10:00:05 browser time. */
function measured(overrides: Partial<MeasuredReplayBatch> = {}): MeasuredReplayBatch {
  return {
    tabId: "tab-1",
    segmentId: "segment-a",
    bytes: 2_000,
    firstEventAt: new Date("2027-03-01T10:00:00.000Z"),
    lastEventAt: new Date("2027-03-01T10:00:05.000Z"),
    ...overrides,
  };
}

/** Counts a batch of a segment no other Challenge Session holds. */
function withBatch(session: ChallengeSession, at: Date, batch = measured()) {
  return session.withReplayBatch(batch, at, undefined);
}

describe("ChallengeSession Replay", () => {
  it("has no recording until a batch is stored", () => {
    expect(startSessionOf(onboarding).replay).toBeUndefined();
  });

  it("counts a stored batch in its Replay summary", () => {
    const { refusal, challengeSession } = withBatch(startSessionOf(onboarding), minutes(1));

    expect(refusal).toBeUndefined();
    expect(challengeSession.replay).toEqual({
      bytes: 2_000,
      batchCount: 1,
      firstEventAt: new Date("2027-03-01T10:00:00.000Z"),
      lastEventAt: new Date("2027-03-01T10:00:05.000Z"),
    });
  });

  it("adds up the batches and spans their events", () => {
    const first = withBatch(startSessionOf(onboarding), minutes(1)).challengeSession;
    const { challengeSession } = withBatch(
      first,
      minutes(2),
      measured({
        segmentId: "segment-b",
        bytes: 500,
        firstEventAt: new Date("2027-03-01T09:59:58.000Z"),
        lastEventAt: new Date("2027-03-01T10:00:09.000Z"),
      }),
    );

    expect(challengeSession.replay).toEqual({
      bytes: 2_500,
      batchCount: 2,
      firstEventAt: new Date("2027-03-01T09:59:58.000Z"),
      lastEventAt: new Date("2027-03-01T10:00:09.000Z"),
    });
  });

  it("refuses a batch measured as empty", () => {
    expect(() => withBatch(startSessionOf(onboarding), minutes(1), measured({ bytes: 0 }))).toThrow(
      ValueError,
    );
  });

  describe("a segment", () => {
    it("takes more batches of a segment it holds itself", () => {
      const session = startSessionOf(onboarding);

      const { refusal } = session.withReplayBatch(measured(), minutes(1), session.id);

      expect(refusal).toBeUndefined();
    });

    it("takes no batch of a segment another Challenge Session holds", () => {
      expect(() =>
        startSessionOf(onboarding).withReplayBatch(measured(), minutes(1), "earlier-session"),
      ).toThrow(ReplaySegmentElsewhereError);
    });
  });

  describe("after the end", () => {
    it.each<ExplicitEndReason>(["signed-out", "replaced"])(
      "still takes a batch 30 seconds after it ended as %s",
      (reason) => {
        const ended = startSessionOf(onboarding).withEnd(reason, minutes(10));

        const { refusal } = withBatch(ended, secondsAfter(minutes(10), 30));

        expect(refusal).toBeUndefined();
      },
    );

    it("still takes a batch 30 seconds after the last Task ended", () => {
      const finished = onboarding.tasks.reduce(
        (session, task) => session.withTaskGivenUp(onboarding, task.id, minutes(10)),
        startSessionOf(onboarding),
      );
      expect(finished.end?.reason).toBe("finished");

      const { refusal } = withBatch(finished, secondsAfter(minutes(10), 30));

      expect(refusal).toBeUndefined();
    });

    it("still takes a batch 30 seconds after the time limit", () => {
      const { refusal } = withBatch(startSessionOf(onboarding), secondsAfter(minutes(180), 30));

      expect(refusal).toBeUndefined();
    });

    it("takes no batch later than 30 seconds after an ordinary end", () => {
      const ended = startSessionOf(onboarding).withEnd("signed-out", minutes(10));

      expect(() => withBatch(ended, secondsAfter(minutes(10), 31))).toThrow(ReplayClosedError);
      expect(() => withBatch(startSessionOf(onboarding), secondsAfter(minutes(180), 31))).toThrow(
        ReplayClosedError,
      );
    });

    it.each<ExplicitEndReason>(["withdrawn", "switched-off", "failed"])(
      "takes no batch at all once it ended as %s",
      (reason) => {
        const ended = startSessionOf(onboarding).withEnd(reason, minutes(10));

        expect(() => withBatch(ended, secondsAfter(minutes(10), 1))).toThrow(ConflictError);
      },
    );
  });

  describe("the cap of 100 MB", () => {
    /** A Challenge Session whose Replay holds 100 MB less `freeBytes`. */
    function nearlyFull(freeBytes: number) {
      const batch = measured({ bytes: 100 * MB - freeBytes });
      return withBatch(startSessionOf(onboarding), minutes(60), batch).challengeSession;
    }

    it("takes a batch that fills the Replay to exactly 100 MB", () => {
      const { refusal, challengeSession } = withBatch(nearlyFull(2_000), minutes(61));

      expect(refusal).toBeUndefined();
      expect(challengeSession.replay?.bytes).toBe(100 * MB);
    });

    it("cuts the Replay off instead of storing a batch that would pass it", () => {
      const { refusal, challengeSession } = withBatch(
        nearlyFull(1_999),
        minutes(61),
        measured({ tabId: "tab-2", segmentId: "segment-b" }),
      );

      expect(refusal).toBeInstanceOf(ReplayCutOffError);
      expect(challengeSession.replay).toMatchObject({
        bytes: 100 * MB - 1_999,
        batchCount: 1,
        cutOff: { at: minutes(61), tabId: "tab-2", segmentId: "segment-b" },
      });
    });

    it("takes no batch once the Replay is cut off, however small", () => {
      const { challengeSession } = withBatch(nearlyFull(1_999), minutes(61));

      expect(() => withBatch(challengeSession, minutes(62), measured({ bytes: 1 }))).toThrow(
        ReplayCutOffError,
      );
    });

    it("lets the Challenge Session run on", () => {
      const { challengeSession } = withBatch(nearlyFull(1_999), minutes(61));

      expect(challengeSession.isRunningAt(minutes(62))).toBe(true);
      expect(challengeSession.end).toBeUndefined();
    });
  });
});
