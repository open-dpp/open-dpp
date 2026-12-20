import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Logger,
  Module,
  Post,
} from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import { EnvService } from "@open-dpp/env";
import { z } from "zod";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { API_PATH } from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { AllowAnonymous } from "../../identity/auth/presentation/decorators/allow-anonymous.decorator";
import { Clock } from "../../lib/clock";
import { schemaValidationError } from "../../../test/utils.for.test";
import { ChallengeModeModule } from "../challenge-mode.module";
import { newChallengeCookieToken } from "../domain/challenge-cookie-token";
import { startSessionOf } from "../domain/challenge-session.test-helpers";
import { onboarding } from "../domain/definitions/onboarding";
import { ChallengeSessionRepository } from "../infrastructure/adapters/challenge-session.repository";
import { CHALLENGE_COOKIE_NAME } from "./challenge-cookie";
import { firstPassportActions } from "./challenge-first-passport.test-helpers";
import { FakeOfficialTemplates } from "./challenge-mode.test-helpers";
import {
  CHALLENGE_MODE_ON,
  createParticipantTestApp,
  type ParticipantTestApp,
} from "./challenge-participant.test-helpers";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const WEEK_MS = 604_800_000;

const PROBE_PATH = `${API_PATH}/clock-probe`;
const PROBE_EVENT = "clock-probe.read";

/** Tells what `Clock.now()` says while a request is handled. Registered only in this spec. */
@Controller("clock-probe")
class ClockProbeController {
  constructor(
    private readonly sessions: ChallengeSessionRepository,
    private readonly events: EventEmitter2,
  ) {}

  @Get()
  @AllowAnonymous()
  now(): { now: string } {
    return { now: Clock.now().toISOString() };
  }

  /** After a parsed body, a database query and inside an event listener. */
  @Post()
  @AllowAnonymous()
  @HttpCode(HttpStatus.OK)
  async hops(
    @Body({ schema: z.object({ note: z.string() }) }) body: { note: string },
  ): Promise<{ note: string; inHandler: string; afterQuery: string; inListener: string }> {
    const inHandler = Clock.now().toISOString();
    await this.sessions.findOneById("no-such-session");
    const afterQuery = Clock.now().toISOString();
    const [inListener] = (await this.events.emitAsync(PROBE_EVENT)) as Date[];
    return { note: body.note, inHandler, afterQuery, inListener: inListener.toISOString() };
  }
}

@Injectable()
class ClockProbeListener {
  @OnEvent(PROBE_EVENT)
  read(): Date {
    return Clock.now();
  }
}

@Module({
  imports: [ChallengeModeModule],
  controllers: [ClockProbeController],
  providers: [ClockProbeListener],
})
class ClockProbeModule {}

/** A time read during a request, with the real-time window the request ran in. */
interface TimedRead {
  read: Date;
  before: number;
  after: number;
}

/** The read lies `offsetMs` ahead of real time, give or take the time the request took. */
function expectAheadBy({ read, before, after }: TimedRead, offsetMs: number): void {
  expect(read.getTime()).toBeGreaterThanOrEqual(before + offsetMs);
  expect(read.getTime()).toBeLessThanOrEqual(after + offsetMs);
}

describe("The Simulated Clock", () => {
  let harness: ParticipantTestApp;
  const officialTemplates = new FakeOfficialTemplates();

  beforeAll(async () => {
    harness = await createParticipantTestApp(officialTemplates, [ClockProbeModule]);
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

  async function probe(cookie?: string): Promise<TimedRead> {
    const before = Date.now();
    const request = harness.server().get(PROBE_PATH);
    const response = await (cookie ? request.set("Cookie", cookie) : request);
    const after = Date.now();
    expect(response.status).toBe(200);
    return { read: new Date(response.body.now), before, after };
  }

  describe("who it shifts", () => {
    it("runs on real time for a request without a Challenge cookie", async () => {
      expectAheadBy(await probe(), 0);
    });

    it("runs ahead by the Participant's moves for their browser's requests", async () => {
      const { cookie } = await harness.startIn("onboarding");
      const unmoved = await probe(cookie);
      await harness.moveClock(cookie, { step: "day" });
      const afterOneDay = await probe(cookie);
      await harness.moveClock(cookie, { step: "hour" });
      const afterOneMore = await probe(cookie);

      expectAheadBy(unmoved, 0);
      expectAheadBy(afterOneDay, DAY_MS);
      expectAheadBy(afterOneMore, DAY_MS + HOUR_MS);
    });

    it("keeps the offset after the request body, a database query and in an event listener", async () => {
      const { cookie } = await harness.startIn("onboarding");
      await harness.moveClock(cookie, { step: "week" });

      const before = Date.now();
      const response = await harness
        .server()
        .post(PROBE_PATH)
        .set("Cookie", cookie)
        .send({ note: "a body to parse" });
      const after = Date.now();

      expect(response.status).toBe(200);
      expect(response.body.note).toBe("a body to parse");
      for (const read of [
        response.body.inHandler,
        response.body.afterQuery,
        response.body.inListener,
      ]) {
        expectAheadBy({ read: new Date(read), before, after }, WEEK_MS);
      }
    });

    it("runs on real time for a Challenge cookie that names no Challenge Session", async () => {
      const unknown = `${CHALLENGE_COOKIE_NAME}=${newChallengeCookieToken().token}`;

      expectAheadBy(await probe(unknown), 0);
    });

    it("runs on real time for another browser's requests running at the same time", async () => {
      const participant = await harness.startIn("onboarding");
      const other = await harness.startIn("onboarding");
      await harness.moveClock(participant.cookie, { step: "week" });

      const reads = await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          index % 2 === 0 ? probe(participant.cookie) : probe(other.cookie),
        ),
      );

      reads.forEach((read, index) => expectAheadBy(read, index % 2 === 0 ? WEEK_MS : 0));
    });

    it("runs on real time once the Challenge Session has ended", async () => {
      const { cookie } = await harness.startIn("onboarding");
      await harness.moveClock(cookie, { step: "day" });
      await harness.giveUpEveryTask(cookie, onboarding);

      expectAheadBy(await probe(cookie), 0);
      expect((await harness.poll(cookie)).clockOffsetMs).toBe(0);
    });

    it("runs on real time once the Challenge Session has reached its time limit", async () => {
      const startedAt = new Date(Date.now() - 4 * HOUR_MS);
      const cookieToken = newChallengeCookieToken();
      await harness.sessions.save(
        startSessionOf(onboarding, { startedAt, cookieTokenHash: cookieToken.hash }).withClockMoved(
          "week",
          new Date(startedAt.getTime() + 60_000),
        ),
      );

      expectAheadBy(await probe(`${CHALLENGE_COOKIE_NAME}=${cookieToken.token}`), 0);
    });

    it("runs on real time once Challenge Mode is switched off", async () => {
      const { cookie } = await harness.startIn("onboarding");
      await harness.moveClock(cookie, { step: "day" });

      await harness.updateSettings({ challengeModeEnabled: false });

      expectAheadBy(await probe(cookie), 0);
    });

    it("runs on real time while the environment locks Challenge Mode off", async () => {
      const { cookie } = await harness.startIn("onboarding");
      await harness.moveClock(cookie, { step: "day" });
      const envGet = EnvService.prototype.get;
      vi.spyOn(EnvService.prototype, "get").mockImplementation(function (this: EnvService, key) {
        return key === "OPEN_DPP_INSTANCE_CHALLENGE_MODE_ENABLED" ? false : envGet.call(this, key);
      });

      expectAheadBy(await probe(cookie), 0);
    });

    it("runs a request on real time, and logs why, when its Simulated Clock cannot be read", async () => {
      const { cookie } = await harness.startIn("onboarding");
      await harness.moveClock(cookie, { step: "day" });
      vi.spyOn(
        ChallengeSessionRepository.prototype,
        "findOneByCookieTokenHash",
      ).mockRejectedValueOnce(new Error("The database is away"));
      const logError = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

      expectAheadBy(await probe(cookie), 0);
      expect(logError).toHaveBeenCalledWith(
        "Could not read the Simulated Clock of a Challenge cookie; the request runs on real time",
        expect.any(Error),
      );
    });
  });

  describe("moving it", () => {
    it.each([
      ["hour", HOUR_MS],
      ["day", DAY_MS],
      ["week", WEEK_MS],
    ])("moves it forward by exactly one %s and answers with the progress", async (step, offset) => {
      const { cookie } = await harness.startIn("onboarding");

      const response = await harness.moveClock(cookie, { step });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ challengeId: "onboarding", clockOffsetMs: offset });
    });

    it("tells every tab the new offset with the next poll", async () => {
      const { cookie } = await harness.startIn("onboarding");
      await harness.moveClock(cookie, { step: "week" });
      await harness.moveClock(cookie, { step: "day" });

      expect((await harness.poll(cookie)).clockOffsetMs).toBe(WEEK_MS + DAY_MS);
    });

    it.each([
      { step: "minute" },
      { step: "month" },
      { step: "-day" },
      { step: -1 },
      { step: "day", offsetMs: -DAY_MS },
      { offsetMs: DAY_MS },
      {},
    ])("refuses a move of any other size or one the browser sizes: %j", async (body) => {
      const { cookie } = await harness.startIn("onboarding");

      const response = await harness.moveClock(cookie, body);

      expect(response.body).toEqual(schemaValidationError());
      expect((await harness.poll(cookie)).clockOffsetMs).toBe(0);
    });

    it("counts two moves made at the same time", async () => {
      const { cookie } = await harness.startIn("onboarding");

      const responses = await Promise.all([
        harness.moveClock(cookie, { step: "day" }),
        harness.moveClock(cookie, { step: "day" }),
      ]);

      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      expect((await harness.poll(cookie)).clockOffsetMs).toBe(2 * DAY_MS);
    });

    it("refuses a move once the Challenge Session has ended", async () => {
      const { cookie } = await harness.startIn("onboarding");
      await harness.giveUpEveryTask(cookie, onboarding);

      const response = await harness.moveClock(cookie, { step: "day" });

      expect(response.status).toBe(409);
    });

    it("records each move with its real time", async () => {
      const { challengeSession, cookie } = await harness.startIn("onboarding");
      await harness.moveClock(cookie, { step: "week" });

      const before = Date.now();
      await harness.moveClock(cookie, { step: "day" });
      const after = Date.now();

      const stored = await harness.sessions.findOneByIdOrFail(challengeSession.id);
      const lastMove = stored.entries.at(-1);
      expect(lastMove).toEqual({
        kind: "clock-moved",
        at: expect.any(Date),
        offsetMs: WEEK_MS + DAY_MS,
      });
      expectAheadBy({ read: lastMove!.at, before, after }, 0);
    });

    it("gives a Passport created on a moved clock its real creation time", async () => {
      const actions = firstPassportActions(harness);
      const { challengeSession, cookie } = await harness.startIn("first-passport");
      const organizationId = challengeSession.organizationId!;
      const templateId = await actions.batteryTemplateIdOf(organizationId);
      await harness.moveClock(cookie, { step: "week" });

      const before = Date.now();
      const passport = await actions.createPassport(cookie, organizationId, templateId);
      const after = Date.now();

      expectAheadBy({ read: new Date(passport.createdAt), before, after }, 0);
    });
  });
});
