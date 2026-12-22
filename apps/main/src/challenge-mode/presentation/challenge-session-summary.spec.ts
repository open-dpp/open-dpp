import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccessCodeDto } from "@open-dpp/dto";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { ChallengeSession } from "../domain/challenge-session";
import { onboarding } from "../domain/definitions/onboarding";
import { ACCESS_CODES_PATH, FakeOfficialTemplates } from "./challenge-mode.test-helpers";
import {
  CHALLENGE_MODE_ON,
  createParticipantTestApp,
  CURRENT_PATH,
  type ParticipantTestApp,
} from "./challenge-participant.test-helpers";

const HOUR_MS = 60 * 60 * 1000;

/** Browser time of the specs' events: 2027-03-01T10:00:00Z. */
const FIRST_EVENT_MS = 1_803_895_200_000;

const [ownAccess, emailProof, organization] = onboarding.tasks;

describe("The Challenge Session of each used Access Code, as the Challenge Mode page lists it", () => {
  let harness: ParticipantTestApp;
  const officialTemplates = new FakeOfficialTemplates();

  beforeAll(async () => {
    harness = await createParticipantTestApp(officialTemplates);
  });

  beforeEach(async () => {
    vi.spyOn(UserOrIpThrottlerGuard.prototype, "canActivate").mockResolvedValue(true);
    officialTemplates.serveLightMeansOfTransport();
    await harness.updateSettings(CHALLENGE_MODE_ON);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await harness.app.close();
  });

  async function listedSessionOf(challengeSessionId: string) {
    const response = await harness
      .server()
      .get(ACCESS_CODES_PATH)
      .set("Cookie", harness.adminCookie);
    expect(response.status).toBe(200);
    const accessCode = (response.body as AccessCodeDto[]).find(
      (candidate) => candidate.challengeSession?.id === challengeSessionId,
    );
    return accessCode?.challengeSession;
  }

  /** Stores the Challenge Session as `change` makes it, as if the Participant had done so. */
  async function rewrite(
    challengeSessionId: string,
    change: (challengeSession: ChallengeSession) => ChallengeSession,
  ) {
    const stored = await harness.sessions.findOneByIdOrFail(challengeSessionId);
    await harness.sessions.save(change(stored));
  }

  function upload(cookie: string) {
    return harness
      .server()
      .post(`${CURRENT_PATH}/replay-batches`)
      .set("Cookie", cookie)
      .send({
        tabId: "tab-1",
        segmentId: `segment-${randomUUID()}`,
        number: 0,
        sentAt: Date.now(),
        events: [
          { type: 4, data: { href: "https://nordrad.example/" }, timestamp: FIRST_EVENT_MS },
        ],
      });
  }

  it("shows a running session's Participant, start, deletion date and every Task so far", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");
    expect((await harness.giveUp(cookie, ownAccess.id)).status).toBe(200);
    const givenUpAt = (await harness.sessions.findOneByIdOrFail(challengeSession.id)).entries[0].at;

    expect(await listedSessionOf(challengeSession.id)).toEqual({
      id: challengeSession.id,
      participantName: "Mara L.",
      startedAt: challengeSession.startedAt.toISOString(),
      end: null,
      deletionDate: challengeSession.deletionDate.toISOString(),
      recorded: false,
      replayDeletion: null,
      tasks: [
        {
          id: ownAccess.id,
          goal: ownAccess.goal,
          outcome: "given-up",
          cameUpAt: challengeSession.startedAt.toISOString(),
          endedAt: givenUpAt.toISOString(),
          alreadyMet: false,
          rating: null,
        },
        {
          id: emailProof.id,
          goal: emailProof.goal,
          outcome: "active",
          cameUpAt: givenUpAt.toISOString(),
          endedAt: null,
          alreadyMet: false,
          rating: null,
        },
        {
          id: organization.id,
          goal: organization.goal,
          outcome: "not-reached",
          cameUpAt: null,
          endedAt: null,
          alreadyMet: false,
          rating: null,
        },
      ],
      clockMoves: [],
    });
  });

  it("shows an ended session's end, ratings, clock moves and that it was recorded", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");
    const completedAt = new Date(challengeSession.startedAt.getTime() + 60_000);
    const ratedAt = new Date(completedAt.getTime() + 30_000);
    await rewrite(challengeSession.id, (session) =>
      session
        .withTaskCompleted(onboarding, ownAccess.id, { at: completedAt, alreadyMet: false })
        .withRatingSent(onboarding, ownAccess.id, { at: ratedAt, score: 2, comment: "Hard" }),
    );
    expect((await harness.moveClock(cookie, { step: "day" })).status).toBe(200);
    expect((await upload(cookie)).status).toBe(204);
    expect((await harness.giveUp(cookie, emailProof.id)).status).toBe(200);
    expect((await harness.giveUp(cookie, organization.id)).status).toBe(200);
    const stored = await harness.sessions.findOneByIdOrFail(challengeSession.id);

    const listed = await listedSessionOf(challengeSession.id);

    expect(listed).toMatchObject({
      end: { at: stored.end?.at.toISOString(), reason: "finished" },
      recorded: true,
      clockMoves: [
        {
          at: stored.entries.find((entry) => entry.kind === "clock-moved")?.at.toISOString(),
          offsetMs: 24 * HOUR_MS,
        },
      ],
    });
    expect(listed?.tasks[0]).toEqual({
      id: ownAccess.id,
      goal: ownAccess.goal,
      outcome: "done",
      cameUpAt: challengeSession.startedAt.toISOString(),
      endedAt: completedAt.toISOString(),
      alreadyMet: false,
      rating: { outcome: "sent", score: 2, comment: "Hard" },
    });
    expect(listed?.tasks[1]).toMatchObject({
      outcome: "given-up",
      cameUpAt: ratedAt.toISOString(),
    });
  });

  it("tells a skipped rating from none", async () => {
    const { challengeSession } = await harness.startIn("onboarding");
    const at = new Date(challengeSession.startedAt.getTime() + 60_000);
    await rewrite(challengeSession.id, (session) =>
      session
        .withTaskCompleted(onboarding, ownAccess.id, { at, alreadyMet: false })
        .withRatingSkipped(onboarding, ownAccess.id, at),
    );

    expect((await listedSessionOf(challengeSession.id))?.tasks[0]).toMatchObject({
      outcome: "done",
      rating: { outcome: "skipped" },
    });
  });

  it("shows the time limit as the end of a session nobody ended", async () => {
    const { challengeSession } = await harness.startIn("onboarding");
    const startedAt = new Date(Date.now() - 4 * HOUR_MS);
    await rewrite(challengeSession.id, (session) =>
      ChallengeSession.fromPlain({ ...session.toPlain(), startedAt }),
    );

    expect((await listedSessionOf(challengeSession.id))?.end).toEqual({
      at: new Date(startedAt.getTime() + 3 * HOUR_MS).toISOString(),
      reason: "time-limit",
    });
  });

  it("keeps no name, Task or clock move of a deleted Replay", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");
    expect((await harness.moveClock(cookie, { step: "hour" })).status).toBe(200);
    expect(
      (await harness.server().post(`${CURRENT_PATH}/withdrawal`).set("Cookie", cookie)).status,
    ).toBe(200);

    expect(await listedSessionOf(challengeSession.id)).toMatchObject({
      participantName: null,
      end: { reason: "withdrawn" },
      recorded: false,
      replayDeletion: { by: "participant" },
      tasks: [],
      clockMoves: [],
    });
  });
});
