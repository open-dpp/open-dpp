import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { newChallengeCookieToken } from "../domain/challenge-cookie-token";
import { startSessionOf } from "../domain/challenge-session.test-helpers";
import { onboarding } from "../domain/definitions/onboarding";
import { CHALLENGE_COOKIE_NAME } from "./challenge-cookie";
import { FakeOfficialTemplates } from "./challenge-mode.test-helpers";
import {
  CHALLENGE_MODE_ON,
  createParticipantTestApp,
  CURRENT_PATH,
  type ParticipantTestApp,
} from "./challenge-participant.test-helpers";

const HOUR_MS = 60 * 60 * 1000;

describe("The Participant's endpoints", () => {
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

  /** Every call a Participant's browser makes, one after another, with the given `Cookie` header. */
  async function everyCall(cookie?: string) {
    const calls = [
      () => harness.server().get(CURRENT_PATH),
      () => harness.server().post(`${CURRENT_PATH}/tasks/own-access/done`),
      () => harness.server().post(`${CURRENT_PATH}/tasks/own-access/give-up`),
      () =>
        harness
          .server()
          .post(`${CURRENT_PATH}/tasks/own-access/rating`)
          .send({ outcome: "skipped" }),
      () =>
        harness
          .server()
          .post(`${CURRENT_PATH}/reports`)
          .send({ kind: "data-carrier-downloaded", permalinkId: "p-1", format: "svg" }),
      () => harness.server().post(`${CURRENT_PATH}/clock-moves`).send({ step: "day" }),
      () => harness.server().delete(CURRENT_PATH),
    ];
    const statuses: number[] = [];
    for (const call of calls) {
      const response = await (cookie ? call().set("Cookie", cookie) : call());
      statuses.push(response.status);
    }
    return statuses;
  }

  /** A Challenge Session saved directly, for states a browser can't reach quickly. */
  async function recordOnboardingSession(startedAt: Date) {
    const cookieToken = newChallengeCookieToken();
    const challengeSession = await harness.sessions.save(
      startSessionOf(onboarding, { startedAt, cookieTokenHash: cookieToken.hash }),
    );
    return { challengeSession, cookie: `${CHALLENGE_COOKIE_NAME}=${cookieToken.token}` };
  }

  it("refuses every call without a Challenge cookie", async () => {
    expect(await everyCall()).toEqual([403, 403, 403, 403, 403, 403, 403]);
  });

  it("refuses every call whose Challenge cookie names no Challenge Session", async () => {
    const unknown = `${CHALLENGE_COOKIE_NAME}=${newChallengeCookieToken().token}`;

    expect(await everyCall(unknown)).toEqual([403, 403, 403, 403, 403, 403, 403]);
  });

  it("answers every call as if nothing were there while Challenge Mode is off", async () => {
    const { cookie } = await harness.startIn("onboarding");
    await harness.updateSettings({ challengeModeEnabled: false });

    expect(await everyCall(cookie)).toEqual([404, 404, 404, 404, 404, 404, 404]);
  });

  it("answers after the last Task how it ended, and refuses every further outcome", async () => {
    const { cookie } = await harness.startIn("onboarding");
    await harness.giveUpEveryTask(cookie, onboarding);

    const progress = await harness.poll(cookie);
    const repeated = await harness.giveUp(cookie, "organization");

    expect(progress).toMatchObject({ finished: true, end: { reason: "finished" } });
    expect(progress.tasks.map((task) => task.state)).toEqual(["given-up", "given-up", "given-up"]);
    expect(repeated.status).toBe(409);
  });

  it("shows the time limit as the end, and takes no outcome after it", async () => {
    const startedAt = new Date(Date.now() - 4 * HOUR_MS);
    const { cookie } = await recordOnboardingSession(startedAt);

    const progress = await harness.poll(cookie);
    const late = await harness.giveUp(cookie, "own-access");

    expect(progress.end).toEqual({
      at: new Date(startedAt.getTime() + 3 * HOUR_MS).toISOString(),
      reason: "time-limit",
    });
    expect(progress.tasks).toEqual([expect.objectContaining({ state: "active" })]);
    expect(late.status).toBe(409);
  });

  it("names the deletion date the Challenge Session promised at its start", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");

    const progress = await harness.poll(cookie);

    expect(progress.deletionDate).toBe(challengeSession.deletionDate.toISOString());
  });

  it("drops the Challenge cookie on Close once the Challenge Session has ended", async () => {
    const { cookie } = await harness.startIn("onboarding");
    await harness.giveUpEveryTask(cookie, onboarding);

    const response = await harness.server().delete(CURRENT_PATH).set("Cookie", cookie);

    expect(response.status).toBe(204);
    const dropped = [response.headers["set-cookie"] ?? []]
      .flat()
      .find((setCookie: string) => setCookie.startsWith(`${CHALLENGE_COOKIE_NAME}=`));
    expect(dropped).toMatch(new RegExp(`^${CHALLENGE_COOKIE_NAME}=;`));
    expect(dropped).toContain("Path=/");
    expect(dropped).toContain("HttpOnly");
    expect(dropped).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  });

  it("keeps the Challenge cookie on Close while the Challenge Session runs", async () => {
    const { cookie } = await harness.startIn("onboarding");

    const response = await harness.server().delete(CURRENT_PATH).set("Cookie", cookie);

    expect(response.status).toBe(409);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("only ever appends outcomes, never changes one", async () => {
    const { challengeSession, cookie } = await harness.startIn("onboarding");
    const snapshots = [challengeSession.entries];
    for (const taskId of ["own-access", "email-proof", "organization"]) {
      await harness.giveUp(cookie, taskId);
      snapshots.push((await harness.sessions.findOneByIdOrFail(challengeSession.id)).entries);
    }

    for (const [earlier, later] of snapshots
      .slice(1)
      .map((entries, index) => [snapshots[index], entries])) {
      expect(later.length).toBe(earlier.length + 1);
      expect(later.slice(0, earlier.length)).toEqual(earlier);
    }
  });
});
