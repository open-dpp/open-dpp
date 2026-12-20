import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReplayDto, ReplaySegmentDto } from "@open-dpp/dto";
import { schemaValidationError } from "../../../test/utils.for.test";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { API_PATH } from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { newChallengeCookieToken } from "../domain/challenge-cookie-token";
import type { ChallengeSession } from "../domain/challenge-session";
import { startSessionOf } from "../domain/challenge-session.test-helpers";
import { onboarding } from "../domain/definitions/onboarding";
import { REPLAY_CAP_BYTES } from "../domain/replay-summary";
import { ReplayBatchRepository } from "../infrastructure/adapters/replay-batch.repository";
import { CHALLENGE_COOKIE_NAME } from "./challenge-cookie";
import {
  CHALLENGE_MODE_ON,
  createParticipantTestApp,
  CURRENT_PATH,
  type ParticipantTestApp,
} from "./challenge-participant.test-helpers";

const UPLOAD_PATH = `${CURRENT_PATH}/replay-batches`;
const SECOND_MS = 1_000;
const TIME_LIMIT_MS = 3 * 60 * 60 * SECOND_MS;
const MB = 1024 * 1024;

function replayPath(challengeSessionId: string) {
  return `${API_PATH}/challenge-mode/sessions/${challengeSessionId}/replay`;
}

function eventsPath(challengeSessionId: string, segmentId: string) {
  return `${replayPath(challengeSessionId)}/segments/${segmentId}/events`;
}

/** Browser time of the first event in the specs' batches: 2027-03-01T10:00:00Z. */
const FIRST_EVENT_MS = 1_803_895_200_000;

/** A page view and a mouse move, 138 bytes as stored JSON text. */
const EVENTS = [
  { type: 4, data: { href: "https://nordrad.example/" }, timestamp: FIRST_EVENT_MS },
  { type: 3, data: { source: 2 }, timestamp: FIRST_EVENT_MS + 1_500 },
];

/** The same events, `ms` later on the browser clock. */
function later(ms: number) {
  return EVENTS.map((event) => ({ ...event, timestamp: event.timestamp + ms }));
}

/**
 * A segment id of this test. A segment belongs to the Challenge Session of its first batch, and
 * every test starts its own, so ids are as random as a recorder's.
 */
let testRun = "";
function seg(name: string) {
  return `${name}-${testRun}`;
}

function batch(overrides: Record<string, unknown> = {}) {
  return {
    tabId: "tab-1",
    segmentId: seg("segment-a"),
    number: 0,
    // the browser sent it two seconds before the server receives it
    sentAt: Date.now() - 2_000,
    events: EVENTS,
    ...overrides,
  };
}

describe("Replay storage", () => {
  let harness: ParticipantTestApp;

  beforeAll(async () => {
    harness = await createParticipantTestApp();
  });

  beforeEach(async () => {
    testRun = randomUUID().slice(0, 8);
    vi.spyOn(UserOrIpThrottlerGuard.prototype, "canActivate").mockResolvedValue(true);
    await harness.updateSettings(CHALLENGE_MODE_ON);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await harness.app.close();
  });

  function upload(cookie: string, body: Record<string, unknown>) {
    return harness.server().post(UPLOAD_PATH).set("Cookie", cookie).send(body);
  }

  /**
   * A Challenge Session saved directly, for states a browser can't reach quickly: started at
   * `startedAt`, then changed by `change`.
   */
  async function recordOnboardingSession(
    startedAt: Date,
    change: (session: ChallengeSession) => ChallengeSession = (session) => session,
  ) {
    const cookieToken = newChallengeCookieToken();
    const challengeSession = await harness.sessions.save(
      change(startSessionOf(onboarding, { startedAt, cookieTokenHash: cookieToken.hash })),
    );
    return { challengeSession, cookie: `${CHALLENGE_COOKIE_NAME}=${cookieToken.token}` };
  }

  function secondsAgo(count: number) {
    return new Date(Date.now() - count * SECOND_MS);
  }

  function replayOf(challengeSessionId: string) {
    return harness.server().get(replayPath(challengeSessionId)).set("Cookie", harness.adminCookie);
  }

  async function segmentsOf(challengeSessionId: string): Promise<ReplaySegmentDto[]> {
    const response = await replayOf(challengeSessionId);
    expect(response.status).toBe(200);
    return (response.body as ReplayDto).segments;
  }

  function eventsOf(challengeSessionId: string, segmentId: string) {
    return harness
      .server()
      .get(eventsPath(challengeSessionId, segmentId))
      .set("Cookie", harness.adminCookie);
  }

  it("stores a batch from the Participant's browser, which an instance admin sees as a segment", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");

    const response = await upload(cookie, batch());
    const replay = await replayOf(challengeSession.id);

    expect(response.status).toBe(204);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual({
      cutOff: null,
      segments: [
        {
          id: seg("segment-a"),
          tabId: "tab-1",
          startedAt: "2027-03-01T10:00:00.000Z",
          endedAt: "2027-03-01T10:00:01.500Z",
          clockDifferenceMs: expect.any(Number),
          bytes: 138,
          batchCount: 1,
        },
      ],
    });
    expect(replay.body.segments[0].clockDifferenceMs).toBeGreaterThanOrEqual(2_000);
    expect(replay.body.segments[0].clockDifferenceMs).toBeLessThan(12_000);
  });

  it("stores a repeated batch once and answers it as stored", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");

    const first = await upload(cookie, batch());
    const repeated = await upload(cookie, batch({ sentAt: Date.now() }));
    const concurrent = await Promise.all([
      upload(cookie, batch({ number: 1 })),
      upload(cookie, batch({ number: 1 })),
    ]);

    expect([first.status, repeated.status, ...concurrent.map((r) => r.status)]).toEqual([
      204, 204, 204, 204,
    ]);
    expect(await segmentsOf(challengeSession.id)).toEqual([
      expect.objectContaining({ id: seg("segment-a"), batchCount: 2, bytes: 276 }),
    ]);
    expect((await harness.sessions.findOneByIdOrFail(challengeSession.id)).replay).toMatchObject({
      batchCount: 2,
      bytes: 276,
    });
  });

  it("starts a new segment with every new segment id, as after a reload or a given-up batch", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");

    // batch 1 of the first segment was given up; the recorder went on with a fresh snapshot
    await upload(cookie, batch());
    await upload(cookie, batch({ segmentId: seg("segment-b"), events: later(60_000) }));
    await upload(cookie, batch({ segmentId: seg("segment-b"), number: 1, events: later(65_000) }));
    await upload(
      cookie,
      batch({ tabId: "tab-2", segmentId: seg("other-tab"), events: later(1_000) }),
    );
    const segments = await segmentsOf(challengeSession.id);

    expect(
      segments.map((segment) => [segment.id, segment.tabId, segment.startedAt, segment.batchCount]),
    ).toEqual([
      [seg("segment-a"), "tab-1", "2027-03-01T10:00:00.000Z", 1],
      [seg("other-tab"), "tab-2", "2027-03-01T10:00:01.000Z", 1],
      [seg("segment-b"), "tab-1", "2027-03-01T10:01:00.000Z", 2],
    ]);
  });

  it("keeps a segment with the Challenge Session of its first batch, as when a new start replaced the cookie", async () => {
    const earlier = await harness.startIn("onboarding");
    const replacing = await harness.startIn("onboarding");
    await upload(earlier.cookie, batch());

    // the old tab records on, but the browser now holds the new start's cookie
    const response = await upload(replacing.cookie, batch({ number: 1, events: later(5_000) }));

    expect(response.status).toBe(409);
    expect(response.body.message).toMatch(/belongs to another Challenge Session/);
    expect(await segmentsOf(earlier.challengeSession.id)).toEqual([
      expect.objectContaining({ id: seg("segment-a"), batchCount: 1 }),
    ]);
    expect(await segmentsOf(replacing.challengeSession.id)).toEqual([]);
  });

  describe("after the end", () => {
    it("takes the batch that arrives just after the last Task", async () => {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      await harness.giveUpEveryTask(cookie, onboarding);

      const response = await upload(cookie, batch());

      expect(response.status).toBe(204);
      expect(await segmentsOf(challengeSession.id)).toHaveLength(1);
    });

    it("takes a batch up to 30 seconds after the time limit, and none later", async () => {
      const recent = await recordOnboardingSession(secondsAgo(TIME_LIMIT_MS / SECOND_MS + 20));
      const older = await recordOnboardingSession(secondsAgo(TIME_LIMIT_MS / SECOND_MS + 40));

      const inTime = await upload(recent.cookie, batch());
      const late = await upload(older.cookie, batch());

      expect(inTime.status).toBe(204);
      expect(late.status).toBe(409);
      expect(late.body.message).toMatch(/takes no more recording/);
      expect(await segmentsOf(older.challengeSession.id)).toEqual([]);
    });

    it("takes no batch more than 30 seconds after a sign-out", async () => {
      const { cookie } = await recordOnboardingSession(secondsAgo(600), (session) =>
        session.withEnd("signed-out", secondsAgo(31)),
      );

      expect((await upload(cookie, batch())).status).toBe(409);
    });

    it("takes no batch at all once the Participant withdrew", async () => {
      const { challengeSession, cookie } = await recordOnboardingSession(
        secondsAgo(600),
        (session) => session.withEnd("withdrawn", secondsAgo(1)),
      );

      const response = await upload(cookie, batch());

      expect(response.status).toBe(409);
      expect(await segmentsOf(challengeSession.id)).toEqual([]);
    });
  });

  it("takes nothing without a Challenge Session in the browser", async () => {
    const unknown = `${CHALLENGE_COOKIE_NAME}=${newChallengeCookieToken().token}`;

    const withoutCookie = await harness.server().post(UPLOAD_PATH).send(batch());
    const withUnknownCookie = await upload(unknown, batch());

    expect([withoutCookie.status, withUnknownCookie.status]).toEqual([403, 403]);
  });

  it("takes nothing while Challenge Mode is off, as if nothing were there", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");
    await harness.updateSettings({ challengeModeEnabled: false });

    const response = await upload(cookie, batch());

    expect(response.status).toBe(404);
    expect(await segmentsOf(challengeSession.id)).toEqual([]);
  });

  it.each<[string, Record<string, unknown>]>([
    ["no events", { events: [] }],
    ["an event without a numeric type", { events: [{ type: "4", timestamp: FIRST_EVENT_MS }] }],
    ["an event without a time", { events: [{ type: 4, data: {} }] }],
    ["a tab id with other characters", { tabId: "tab 1" }],
    ["a segment id longer than 64 characters", { segmentId: "s".repeat(65) }],
    ["a negative number", { number: -1 }],
    ["a field of its own", { offsetMs: 1_000 }],
  ])("refuses a batch with %s", async (_, overrides) => {
    const { cookie } = await harness.startIn("onboarding");

    const response = await upload(cookie, batch(overrides));

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject(schemaValidationError());
  });

  describe("the cap of 100 MB", () => {
    /** Counts batches of another tab in the summary until only `freeBytes` are left. */
    async function fillUpTo(challengeSessionId: string, freeBytes: number) {
      const latest = await harness.sessions.findOneByIdOrFail(challengeSessionId);
      const { challengeSession } = latest.withReplayBatch(
        {
          tabId: "busy-tab",
          segmentId: "busy-segment",
          bytes: REPLAY_CAP_BYTES - (latest.replay?.bytes ?? 0) - freeBytes,
          firstEventAt: new Date(FIRST_EVENT_MS),
          lastEventAt: new Date(FIRST_EVENT_MS),
        },
        new Date(),
        undefined,
      );
      await harness.sessions.save(challengeSession);
    }

    it("cuts the Replay off at the batch that would pass it, and takes none after", async () => {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      await upload(cookie, batch());
      await fillUpTo(challengeSession.id, 100);

      // 138 bytes, 38 more than are left
      const passing = await upload(cookie, batch({ number: 1 }));
      const smaller = await upload(cookie, batch({ number: 2, events: [EVENTS[1]] }));
      const replay = await replayOf(challengeSession.id);

      expect([passing.status, smaller.status]).toEqual([409, 409]);
      expect(passing.body.message).toMatch(/is cut off/);
      expect(smaller.body.message).toMatch(/is cut off/);
      expect(replay.body).toEqual({
        cutOff: { at: expect.any(String), tabId: "tab-1", segmentId: seg("segment-a") },
        segments: [expect.objectContaining({ id: seg("segment-a"), batchCount: 1 })],
      });
    });

    it("tells where the Replay was cut off when the passing batch began a new segment", async () => {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      await upload(cookie, batch());
      await fillUpTo(challengeSession.id, 100);

      const fullSnapshot = await upload(
        cookie,
        batch({ tabId: "tab-2", segmentId: seg("after-reload"), events: later(60_000) }),
      );
      const replay = await replayOf(challengeSession.id);

      expect(fullSnapshot.status).toBe(409);
      expect(replay.body.cutOff).toEqual({
        at: expect.any(String),
        tabId: "tab-2",
        segmentId: seg("after-reload"),
      });
      expect(replay.body.segments.map((segment: ReplaySegmentDto) => segment.id)).toEqual([
        seg("segment-a"),
      ]);
    });

    it("lets the Challenge Session run on after the cut-off", async () => {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      await upload(cookie, batch());
      await fillUpTo(challengeSession.id, 0);

      await upload(cookie, batch({ number: 1 }));
      const progress = await harness.poll(cookie);
      const givenUp = await harness.giveUp(cookie, "own-access");

      expect(progress.end).toBeNull();
      expect(givenUp.status).toBe(200);
    });
  });

  it("takes at most 120 uploads a minute from one network", async () => {
    vi.restoreAllMocks();
    const { cookie } = await harness.startIn("onboarding");
    const statuses: number[] = [];

    for (let number = 0; number < 121; number += 1) {
      statuses.push((await upload(cookie, batch({ number }))).status);
    }

    expect(statuses.slice(0, 120)).toEqual(Array(120).fill(204));
    expect(statuses[120]).toBe(429);
  });

  describe("reading a Replay", () => {
    it("is for instance admins only", async () => {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      await upload(cookie, batch());
      const { user } = await harness.context.betterAuthHelper.createUser();
      const memberCookie = await harness.context.betterAuthHelper.signAsUser(user.id);
      const paths = [
        replayPath(challengeSession.id),
        eventsPath(challengeSession.id, seg("segment-a")),
      ];

      for (const path of paths) {
        const anonymous = await harness.server().get(path);
        const participant = await harness.server().get(path).set("Cookie", cookie);
        const member = await harness.server().get(path).set("Cookie", memberCookie);
        const admin = await harness.server().get(path).set("Cookie", harness.adminCookie);

        expect([anonymous.status, participant.status, member.status, admin.status]).toEqual([
          403, 403, 403, 200,
        ]);
      }
    });

    it("answers while Challenge Mode is off, so Replays stay reachable", async () => {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      await upload(cookie, batch());
      await harness.updateSettings({ challengeModeEnabled: false });

      expect(await segmentsOf(challengeSession.id)).toHaveLength(1);
    });

    it("answers a running Challenge Session too, with what arrived so far", async () => {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      await upload(cookie, batch());

      expect(await segmentsOf(challengeSession.id)).toHaveLength(1);
    });

    it("knows no Replay of an unknown Challenge Session", async () => {
      expect((await replayOf("no-such-session")).status).toBe(404);
    });

    it("shows a Challenge Session without recording as an empty Replay", async () => {
      const { challengeSession } = await harness.startIn("onboarding");

      expect((await replayOf(challengeSession.id)).body).toEqual({ cutOff: null, segments: [] });
    });
  });

  describe("one segment's events", () => {
    async function recordTwoSegments() {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      // batch 1 arrives before batch 0, and another segment in between
      await upload(cookie, batch({ number: 1, events: later(5_000) }));
      await upload(cookie, batch({ segmentId: seg("segment-b"), events: later(60_000) }));
      await upload(cookie, batch({ number: 0 }));
      return challengeSession;
    }

    it("are one array of the segment's batches in their order, compressed", async () => {
      const challengeSession = await recordTwoSegments();

      const response = await eventsOf(challengeSession.id, seg("segment-a")).set(
        "Accept-Encoding",
        "gzip",
      );

      expect(response.status).toBe(200);
      expect(response.headers["content-type"]).toMatch(/^application\/json/);
      expect(response.headers["content-encoding"]).toBe("gzip");
      expect(response.body).toEqual([...EVENTS, ...later(5_000)]);
    });

    it("are sent plain to a client that takes no gzip", async () => {
      const challengeSession = await recordTwoSegments();

      const response = await eventsOf(challengeSession.id, seg("segment-b")).set(
        "Accept-Encoding",
        "identity",
      );

      expect(response.status).toBe(200);
      expect(response.headers["content-encoding"]).toBeUndefined();
      expect(response.body).toEqual(later(60_000));
    });

    it("are not there for an unknown segment or Challenge Session", async () => {
      const challengeSession = await recordTwoSegments();

      const unknownSegment = await eventsOf(challengeSession.id, "segment-z");
      const unknownSession = await eventsOf("no-such-session", seg("segment-a"));

      expect([unknownSegment.status, unknownSession.status]).toEqual([404, 404]);
    });

    it("are refused for a segment id no recorder makes", async () => {
      const challengeSession = await recordTwoSegments();

      expect((await eventsOf(challengeSession.id, "segment%20a")).status).toBe(400);
    });

    it("answer a plain server error when reading them fails before anything was sent", async () => {
      const challengeSession = await recordTwoSegments();
      vi.spyOn(ReplayBatchRepository.prototype, "eventsJsonOf").mockImplementation(
        async function* failing() {
          yield* [];
          throw new Error("The database went away");
        },
      );

      const response = await eventsOf(challengeSession.id, seg("segment-a")).set(
        "Accept-Encoding",
        "gzip",
      );

      expect(response.status).toBe(500);
      expect(response.headers["content-encoding"]).toBeUndefined();
      expect(response.body).toMatchObject({ statusCode: 500 });
    });
  });
});

describe("Replay storage behind the production body parser", () => {
  let harness: ParticipantTestApp;

  beforeAll(async () => {
    harness = await createParticipantTestApp(undefined, [], { productionBodyParsing: true });
  });

  beforeEach(async () => {
    testRun = randomUUID().slice(0, 8);
    vi.spyOn(UserOrIpThrottlerGuard.prototype, "canActivate").mockResolvedValue(true);
    await harness.updateSettings(CHALLENGE_MODE_ON);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await harness.app.close();
  });

  /** A batch with one event carrying `bytes` of data, about that large as a request. */
  function batchOfSize(bytes: number) {
    return batch({ events: [{ type: 2, timestamp: FIRST_EVENT_MS, data: "x".repeat(bytes) }] });
  }

  it("takes a batch of almost 5 MB and refuses a larger one", async () => {
    const { cookie } = await harness.startIn("onboarding");

    const large = await harness
      .server()
      .post(UPLOAD_PATH)
      .set("Cookie", cookie)
      .send(batchOfSize(5 * MB - 1_000));
    const tooLarge = await harness
      .server()
      .post(UPLOAD_PATH)
      .set("Cookie", cookie)
      .send(batchOfSize(5 * MB + 1_000));

    expect(large.status).toBe(204);
    expect(tooLarge.status).toBe(413);
  });
});
