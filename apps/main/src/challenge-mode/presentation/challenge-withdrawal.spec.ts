import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccessCodeDto, ChallengeProgressDto, ReplayDto } from "@open-dpp/dto";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { API_PATH } from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { UsersRepository } from "../../identity/users/infrastructure/adapters/users.repository";
import { newChallengeCookieToken } from "../domain/challenge-cookie-token";
import { startSessionOf } from "../domain/challenge-session.test-helpers";
import { onboarding } from "../domain/definitions/onboarding";
import { CHALLENGE_COOKIE_NAME } from "./challenge-cookie";
import { ACCESS_CODES_PATH, FakeOfficialTemplates } from "./challenge-mode.test-helpers";
import {
  CHALLENGE_MODE_ON,
  createParticipantTestApp,
  CURRENT_PATH,
  type ParticipantTestApp,
} from "./challenge-participant.test-helpers";

const STOP_AND_DELETE_PATH = `${CURRENT_PATH}/withdrawal`;
const WITHDRAWALS_PATH = `${API_PATH}/challenge-mode/withdrawals`;

function replayPath(challengeSessionId: string) {
  return `${API_PATH}/challenge-mode/sessions/${challengeSessionId}/replay`;
}

/** Browser time of the specs' events: 2027-03-01T10:00:00Z. */
const FIRST_EVENT_MS = 1_803_895_200_000;

describe("Withdrawal and deletion of a Challenge Session", () => {
  let harness: ParticipantTestApp;
  const officialTemplates = new FakeOfficialTemplates();

  beforeAll(async () => {
    harness = await createParticipantTestApp(officialTemplates);
    // Requests run in parallel here: on an app that does not listen, supertest closes the server
    // after the first answer and resets the others
    await harness.app.listen(0);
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

  /** A batch of a segment no other test uses: a segment belongs to the session of its first batch. */
  function upload(cookie: string, segmentId = `segment-${randomUUID()}`) {
    return harness
      .server()
      .post(`${CURRENT_PATH}/replay-batches`)
      .set("Cookie", cookie)
      .send({
        tabId: "tab-1",
        segmentId,
        number: 0,
        sentAt: Date.now(),
        events: [
          { type: 4, data: { href: "https://nordrad.example/" }, timestamp: FIRST_EVENT_MS },
        ],
      });
  }

  /** An Onboarding session with a stored batch and a given-up Task. */
  async function startWithOutcomes() {
    const started = await harness.startIn("onboarding");
    expect((await upload(started.cookie)).status).toBe(204);
    expect((await harness.giveUp(started.cookie, onboarding.tasks[0].id)).status).toBe(200);
    return started;
  }

  /** Ends a session started with outcomes by giving up the Tasks after the first. */
  async function finish(cookie: string) {
    for (const task of onboarding.tasks.slice(1)) {
      expect((await harness.giveUp(cookie, task.id)).status).toBe(200);
    }
  }

  async function segmentsOf(challengeSessionId: string) {
    const response = await harness
      .server()
      .get(replayPath(challengeSessionId))
      .set("Cookie", harness.adminCookie);
    expect(response.status).toBe(200);
    return (response.body as ReplayDto).segments;
  }

  function stopAndDelete(cookie: string) {
    return harness.server().post(STOP_AND_DELETE_PATH).set("Cookie", cookie);
  }

  function withdraw(accessCode: string) {
    return harness.server().post(WITHDRAWALS_PATH).send({ accessCode });
  }

  function deleteReplay(challengeSessionId: string) {
    return harness
      .server()
      .delete(replayPath(challengeSessionId))
      .set("Cookie", harness.adminCookie);
  }

  async function accessCodeOf(challengeSessionId: string): Promise<AccessCodeDto> {
    const response = await harness
      .server()
      .get(ACCESS_CODES_PATH)
      .set("Cookie", harness.adminCookie);
    expect(response.status).toBe(200);
    const found = (response.body as AccessCodeDto[]).find(
      (accessCode) => accessCode.challengeSession?.id === challengeSessionId,
    );
    expect(found).toBeDefined();
    return found!;
  }

  type Started = Awaited<ReturnType<ParticipantTestApp["startIn"]>>;

  const WAYS = [
    {
      way: "Stop and delete recording",
      by: "participant",
      remove: ({ cookie }: Started) => stopAndDelete(cookie),
    },
    {
      way: "withdrawal with the Access Code",
      by: "participant",
      remove: ({ accessCode }: Started) => withdraw(accessCode),
    },
    {
      way: "an instance admin's delete",
      by: "admin",
      remove: ({ challengeSession }: Started) => deleteReplay(challengeSession.id),
    },
  ] as const;

  it.each(WAYS)(
    "$way leaves the same state: only the consent record and the ids remain",
    async ({ by, remove }) => {
      const started = await startWithOutcomes();
      await finish(started.cookie);
      const {
        participantName,
        entries,
        replay,
        revision: _revision,
        ...kept
      } = (await harness.sessions.findOneByIdOrFail(started.challengeSession.id)).toPlain();
      expect([participantName, entries.length, replay?.batchCount]).toEqual(["Mara L.", 3, 1]);

      const response = await remove(started);

      expect(response.status).toBeLessThan(300);
      const after = await harness.sessions.findOneByIdOrFail(started.challengeSession.id);
      expect(after.toPlain()).toEqual({
        ...kept,
        entries: [],
        replayDeletion: { at: expect.any(Date), by },
        revision: expect.any(Number),
      });
      expect(await segmentsOf(started.challengeSession.id)).toEqual([]);
      expect((await harness.poll(started.cookie)).tasks).toEqual([]);
      expect(
        (await accessCodeOf(started.challengeSession.id)).challengeSession?.replayDeletion?.by,
      ).toBe(by);
    },
  );

  it("leaves no batch of uploads that race a deletion", async () => {
    for (let round = 0; round < 5; round += 1) {
      const { challengeSession, cookie } = await startWithOutcomes();

      const [withdrawn, ...uploads] = await Promise.all([
        stopAndDelete(cookie),
        upload(cookie),
        upload(cookie),
        upload(cookie),
      ]);

      expect(withdrawn.status).toBe(200);
      for (const uploaded of uploads) {
        expect([204, 409]).toContain(uploaded.status);
      }
      expect(await segmentsOf(challengeSession.id)).toEqual([]);
      expect(
        (await harness.sessions.findOneByIdOrFail(challengeSession.id)).replay,
      ).toBeUndefined();
    }
  });

  describe("the User the session is bound to", () => {
    async function namesOf(userId: string | undefined) {
      const user = await harness.moduleRef.get(UsersRepository).findOneById(userId!);
      return { firstName: user?.firstName, name: user?.name };
    }

    it("renames First Passport's throwaway User neutrally, since it carried the Participant's name", async () => {
      const { challengeSession, cookie } = await harness.startIn("first-passport");
      expect(await namesOf(challengeSession.userId)).toEqual({
        firstName: "Mara L.",
        name: "Mara L.",
      });

      expect((await stopAndDelete(cookie)).status).toBe(200);

      expect(await namesOf(challengeSession.userId)).toEqual({
        firstName: "Teilnehmer*in",
        name: "Teilnehmer*in",
      });
    });

    it("leaves Onboarding's User alone: it is the Participant's own account", async () => {
      const { user } = await harness.context.betterAuthHelper.createUser();
      const cookieToken = newChallengeCookieToken();
      const started = startSessionOf(onboarding, {
        startedAt: new Date(),
        cookieTokenHash: cookieToken.hash,
      });
      const challengeSession = await harness.sessions.save(
        started.withUserBound(user.id, new Date()),
      );

      const before = await namesOf(user.id);
      expect(before.name).toEqual(expect.any(String));

      const response = await stopAndDelete(`${CHALLENGE_COOKIE_NAME}=${cookieToken.token}`);

      expect(response.status).toBe(200);
      expect((await harness.sessions.findOneByIdOrFail(challengeSession.id)).userId).toBe(user.id);
      expect(await namesOf(user.id)).toEqual(before);
    });
  });

  describe("Stop and delete recording", () => {
    it("ends the running session as withdrawn and deletes its Replay, name and outcomes", async () => {
      const { challengeSession, cookie } = await startWithOutcomes();

      const response = await stopAndDelete(cookie);

      expect(response.status).toBe(200);
      const progress = response.body as ChallengeProgressDto;
      expect(progress.end).toEqual({ at: expect.any(String), reason: "withdrawn" });
      expect(progress.replayDeletedAt).toBe(progress.end?.at);
      expect(progress.tasks).toEqual([]);
      expect(await segmentsOf(challengeSession.id)).toEqual([]);
      const stored = await harness.sessions.findOneByIdOrFail(challengeSession.id);
      expect(stored.participantName).toBeUndefined();
      expect(stored.entries).toEqual([]);
      expect(stored.replay).toBeUndefined();
    });

    it("answers 409 once there is nothing left to delete", async () => {
      const { cookie } = await startWithOutcomes();

      const first = await stopAndDelete(cookie);
      const second = await stopAndDelete(cookie);

      expect([first.status, second.status]).toEqual([200, 409]);
    });
  });

  describe("withdrawal with the Access Code", () => {
    it("deletes the Replay, name and outcomes of an ended session from any browser, which keeps how it ended", async () => {
      const { challengeSession, cookie, accessCode } = await startWithOutcomes();
      await finish(cookie);

      const response = await withdraw(accessCode.toLowerCase().replace("-", " "));

      expect(response.status).toBe(204);
      expect(await segmentsOf(challengeSession.id)).toEqual([]);
      const stored = await harness.sessions.findOneByIdOrFail(challengeSession.id);
      expect(stored.end?.reason).toBe("finished");
      expect(stored.replayDeletion).toEqual({ at: expect.any(Date), by: "participant" });
      expect(stored.participantName).toBeUndefined();
      expect(stored.entries).toEqual([]);
    });

    it("ends a session that still runs as withdrawn", async () => {
      const { challengeSession, cookie, accessCode } = await startWithOutcomes();

      const response = await withdraw(accessCode);

      expect(response.status).toBe(204);
      const progress = await harness.poll(cookie);
      expect(progress.end?.reason).toBe("withdrawn");
      expect(progress.replayDeletedAt).toEqual(expect.any(String));
      expect(
        (await harness.sessions.findOneByIdOrFail(challengeSession.id)).replay,
      ).toBeUndefined();
    });

    it("works while Challenge Mode is off", async () => {
      const { challengeSession, accessCode } = await startWithOutcomes();
      await harness.updateSettings({ challengeModeEnabled: false });

      const response = await withdraw(accessCode);

      expect(response.status).toBe(204);
      expect(await segmentsOf(challengeSession.id)).toEqual([]);
      expect(
        (await harness.sessions.findOneByIdOrFail(challengeSession.id)).replayDeletion,
      ).toEqual({ at: expect.any(Date), by: "participant" });
    });

    it("answers 409 once there is nothing left to delete", async () => {
      const { cookie, accessCode } = await startWithOutcomes();
      await stopAndDelete(cookie);

      const response = await withdraw(accessCode);

      expect(response.status).toBe(409);
    });

    it("refuses with one answer every code that started no Challenge Session", async () => {
      const unused = await harness.issueCode("onboarding");

      const statuses = [
        (await withdraw(unused.code)).status,
        (await withdraw("ZZZZ-ZZZZ")).status,
        (await withdraw("not a code")).status,
        (await withdraw("")).status,
      ];

      expect(statuses).toEqual([403, 403, 403, 403]);
    });

    it("allows 5 tries a minute from one network", async () => {
      vi.restoreAllMocks();

      const statuses: number[] = [];
      for (let count = 0; count < 6; count += 1) {
        statuses.push((await withdraw("ZZZZ-ZZZZ")).status);
      }

      expect(statuses).toEqual([403, 403, 403, 403, 403, 429]);
    });
  });

  describe("an instance admin's delete", () => {
    it("deletes an ended session's Replay, name and outcomes; its code then reads deleted", async () => {
      const { challengeSession, cookie } = await startWithOutcomes();
      await finish(cookie);

      const response = await deleteReplay(challengeSession.id);

      expect(response.status).toBe(204);
      expect(await segmentsOf(challengeSession.id)).toEqual([]);
      const accessCode = await accessCodeOf(challengeSession.id);
      expect(accessCode.state).toBe("used");
      expect(accessCode.challengeSession).toMatchObject({
        id: challengeSession.id,
        replayDeletion: { at: expect.any(String), by: "admin" },
      });
    });

    it("leaves a withdrawn session's code reading withdrawn", async () => {
      const { challengeSession, cookie } = await startWithOutcomes();
      await stopAndDelete(cookie);

      const accessCode = await accessCodeOf(challengeSession.id);

      expect(accessCode.challengeSession?.replayDeletion?.by).toBe("participant");
    });

    it("lists a session nobody deleted without a deletion", async () => {
      const { challengeSession } = await startWithOutcomes();

      expect((await accessCodeOf(challengeSession.id)).challengeSession).toMatchObject({
        id: challengeSession.id,
        replayDeletion: null,
      });
    });

    it("refuses with 409 while the session runs: no admin action ends one", async () => {
      const { challengeSession } = await startWithOutcomes();

      const response = await deleteReplay(challengeSession.id);

      expect(response.status).toBe(409);
      expect((await harness.sessions.findOneByIdOrFail(challengeSession.id)).participantName).toBe(
        "Mara L.",
      );
    });

    it("works while Challenge Mode is off, answers 404 for an unknown session and 403 to anyone else", async () => {
      const { challengeSession, cookie } = await startWithOutcomes();
      await finish(cookie);
      await harness.updateSettings({ challengeModeEnabled: false });

      const anonymous = await harness.server().delete(replayPath(challengeSession.id));
      const unknown = await deleteReplay(randomUUID());
      const deleted = await deleteReplay(challengeSession.id);

      expect([anonymous.status, unknown.status, deleted.status]).toEqual([403, 404, 204]);
    });
  });
});
