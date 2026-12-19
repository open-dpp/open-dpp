import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { INestApplication } from "@nestjs/common";
import type { ChallengeAvailabilityDto, IssuedAccessCodeDto } from "@open-dpp/dto";
import { EventEmitterModule } from "@nestjs/event-emitter";
import type { Auth } from "better-auth";
import { ObjectId } from "mongodb";
import request from "supertest";
import { schemaValidationError } from "../../../test/utils.for.test";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { SessionsService } from "../../identity/auth/application/services/sessions.service";
import { AUTH } from "../../identity/auth/auth.provider";
import {
  API_PATH,
  type AuthTestContext,
  createAuthTestContext,
} from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { OrganizationsService } from "../../identity/organizations/application/services/organizations.service";
import { UsersService } from "../../identity/users/application/services/users.service";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { TRUSTED_CLIENT_GRANT_COLLECTIONS } from "../../identity/auth/infrastructure/adapters/trusted-client-grants.repository";
import { idFilter } from "../../identity/lib/better-auth-id";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { TemplateAssetsService } from "../../templates/application/services/template-assets.service";
import { OfficialTemplateRepository } from "../../templates/infrastructure/official-template.repository";
import { ChallengeSessionEndingService } from "../application/services/challenge-session-ending.service";
import { CHALLENGE_PREPARATION_TIMEOUT_MS } from "../application/services/challenge-start.service";
import { ChallengeModeModule } from "../challenge-mode.module";
import { AccessCodeRepository } from "../infrastructure/adapters/access-code.repository";
import { LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS } from "../domain/definitions/light-means-of-transport";
import { ChallengeSessionRepository } from "../infrastructure/adapters/challenge-session.repository";
import { CHALLENGE_COOKIE_NAME } from "./challenge-cookie";
import {
  ACCESS_CODES_PATH,
  availabilityPath,
  BACKGROUND_WORK,
  browserCookies,
  challengeCookieOf,
  FakeOfficialTemplates,
  SESSIONS_PATH,
  SETTINGS_PATH,
  setCookiesOf,
  templateFile,
} from "./challenge-mode.test-helpers";

const CONTROLLER = "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden";
const NOTICE_URL = "https://nordwerk.example/privacy/usability";
/** Short, so a test can wait it out; the real limit is 60 seconds, which the other tests keep. */
const SHORT_PREPARATION_TIMEOUT_MS = 1_500;
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

describe("Starting a Challenge Session", () => {
  let context: AuthTestContext;
  let app: INestApplication;
  let adminCookie: string;
  let auth: Auth;
  let sessions: ChallengeSessionRepository;
  let accessCodes: AccessCodeRepository;
  const officialTemplates = new FakeOfficialTemplates();

  beforeAll(async () => {
    context = await createAuthTestContext({
      imports: [EventEmitterModule.forRoot(), InstanceSettingsModule, ChallengeModeModule],
      withAuthGuard: true,
      overrides: [{ provide: OfficialTemplateRepository, useValue: officialTemplates }],
    });
    app = context.app;
    auth = context.moduleRef.get<Auth>(AUTH);
    sessions = context.moduleRef.get(ChallengeSessionRepository);
    accessCodes = context.moduleRef.get(AccessCodeRepository);
    const { user: admin } = await context.betterAuthHelper.createUser({ role: UserRole.ADMIN });
    adminCookie = await context.betterAuthHelper.signAsUser(admin.id);
  });

  beforeEach(async () => {
    // each test starts a few times from one IP; the throttle has its own test below
    vi.spyOn(UserOrIpThrottlerGuard.prototype, "canActivate").mockResolvedValue(true);
    officialTemplates.serveLightMeansOfTransport();
    await updateSettings({
      challengeModeEnabled: true,
      challengeRecordingController: CONTROLLER,
      challengePrivacyNoticeUrl: NOTICE_URL,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  function server() {
    return request(app.getHttpServer());
  }

  async function updateSettings(updates: Record<string, unknown>) {
    const response = await server().patch(SETTINGS_PATH).set("Cookie", adminCookie).send(updates);
    expect(response.status).toBe(200);
  }

  async function issueCode(challengeId = "first-passport"): Promise<IssuedAccessCodeDto> {
    const response = await server()
      .post(ACCESS_CODES_PATH)
      .set("Cookie", adminCookie)
      .send({ challengeId });
    expect(response.status).toBe(201);
    return response.body;
  }

  function startBody(code: string, overrides: Record<string, unknown> = {}) {
    return {
      challengeId: "first-passport",
      participantName: "Mara L.",
      accessCode: code,
      consent: true,
      language: "de",
      ...overrides,
    };
  }

  function start(body: Record<string, unknown>, cookie?: string) {
    const call = server().post(SESSIONS_PATH).send(body);
    return cookie ? call.set("Cookie", cookie) : call;
  }

  /** Starts First Passport in a fresh browser: the cookies that browser then holds. */
  async function startFirstPassport(cookie?: string) {
    const issued = await issueCode();
    const response = await start(startBody(issued.code), cookie);
    expect(response.status).toBe(201);
    return { response, issued, cookie: browserCookies(setCookiesOf(response), cookie) };
  }

  async function signedInUserId(cookie: string): Promise<string | null> {
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    return session?.user.id ?? null;
  }

  async function sessionOfCode(issued: IssuedAccessCodeDto) {
    const accessCode = await accessCodes.findOneByIdOrFail(issued.id);
    const challengeSessionId = accessCode.use?.challengeSessionId;
    expect(challengeSessionId).toBeDefined();
    return sessions.findOneByIdOrFail(challengeSessionId!);
  }

  describe("availability", () => {
    it("tells the start page that a Challenge can start, with its titles and the consent", async () => {
      const response = await server().get(availabilityPath("first-passport"));

      expect(response.status).toBe(200);
      const body: ChallengeAvailabilityDto = response.body;
      expect(body.challengeId).toBe("first-passport");
      expect(body.title).toEqual({ en: "Your first passport", de: "Ihr erster Produktpass" });
      expect(body.startKind).toBe("prepared-organization");
      expect(body.availability).toEqual({ available: true });
      expect(body.runningSession).toBeNull();
      expect(body.consent?.en.purpose).toContain(CONTROLLER);
      expect(body.consent?.de.items[2].label).toBe("Spätestens nach 90 Tagen gelöscht");
      expect(body.consent?.en.items[3].text).toContain("http://localhost:3000/challenge/withdraw");
      expect(body.consent?.en.privacyNotice).toEqual({
        label: "Privacy notice for this session",
        url: NOTICE_URL,
      });
    });

    it("says that Challenge Mode is off, and shows no consent", async () => {
      await updateSettings({ challengeModeEnabled: false });

      const response = await server().get(availabilityPath("first-passport"));

      expect(response.status).toBe(200);
      expect(response.body.availability).toEqual({
        available: false,
        reason: "challenge-mode-off",
      });
      expect(response.body.consent).toBeNull();
    });

    it("says that there is no Challenge at an unknown address", async () => {
      const response = await server().get(availabilityPath("no-such-challenge"));

      expect(response.status).toBe(200);
      expect(response.body.title).toBeNull();
      expect(response.body.startKind).toBeNull();
      expect(response.body.availability).toEqual({
        available: false,
        reason: "unknown-challenge",
      });
    });

    it("says that recording isn't set up while the privacy notice is missing", async () => {
      await updateSettings({ challengePrivacyNoticeUrl: null });

      const response = await server().get(availabilityPath("first-passport"));

      expect(response.body.availability).toEqual({
        available: false,
        reason: "recording-not-set-up",
      });
    });

    it("says that Onboarding starts before sign-up", async () => {
      const response = await server().get(availabilityPath("onboarding"));

      expect(response.body.startKind).toBe("before-sign-up");
    });

    it("reports a Challenge Session already running in this browser", async () => {
      const { cookie } = await startFirstPassport();

      const response = await server().get(availabilityPath("onboarding")).set("Cookie", cookie);

      expect(response.body.runningSession).toEqual({
        challengeId: "first-passport",
        title: { en: "Your first passport", de: "Ihr erster Produktpass" },
        startedAt: expect.any(String),
      });
    });
  });

  describe("First Passport", () => {
    it("lands the Participant signed in, inside the prepared Organization", async () => {
      const { response, cookie, issued } = await startFirstPassport();

      expect(response.body.landing).toEqual({
        kind: "passports",
        organizationId: expect.any(String),
      });
      const { organizationId } = response.body.landing;
      const userId = await signedInUserId(cookie);
      expect(userId).not.toBeNull();
      const user = await context.moduleRef.get(UsersService).findOneOrFail(userId!);
      expect(user.email).toMatch(/^participant-[a-z0-9]+@challenge\.invalid$/);
      expect(user.firstName).toBe("Mara L.");
      expect(user.emailVerified).toBe(true);
      expect(user.preferredLanguage).toBe("de");
      const organizations = await context.moduleRef
        .get(OrganizationsService)
        .getMemberOrganizations(userId!);
      expect(organizations.map((organization) => [organization.id, organization.name])).toEqual([
        [organizationId, "Nordrad Mobility"],
      ]);
      const session = await context.moduleRef
        .get(SessionsService)
        .getSession(new Headers({ cookie }));
      expect(session?.activeOrganizationId).toBe(organizationId);
      expect(
        await context.moduleRef
          .get(TemplateAssetsService)
          .holdsTemplateForAnyAsset(organizationId, LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS),
      ).toBe(true);
      expect((await accessCodes.findOneByIdOrFail(issued.id)).stateAt(new Date())).toBe("used");
    });

    it("records the Challenge Session first, then everything it made", async () => {
      const { response, issued } = await startFirstPassport();

      const challengeSession = await sessionOfCode(issued);
      expect(challengeSession.challengeId).toBe("first-passport");
      expect(challengeSession.participantName).toBe("Mara L.");
      expect(challengeSession.language).toBe("de");
      expect(challengeSession.organizationId).toBe(response.body.landing.organizationId);
      expect(challengeSession.userId).toEqual(expect.any(String));
      expect(challengeSession.preparedAt).toBeInstanceOf(Date);
      expect(challengeSession.preparedAt!.getTime()).toBeGreaterThanOrEqual(
        challengeSession.startedAt.getTime(),
      );
      expect(challengeSession.end).toBeUndefined();
      expect(challengeSession.entries.map((entry) => entry.kind)).toEqual([
        "user-bound",
        "organization-bound",
      ]);
      expect(challengeSession.deletionDate.getTime() - challengeSession.startedAt.getTime()).toBe(
        NINETY_DAYS_MS,
      );
    });

    it("stores the consent in the language of the session, as the backend showed it", async () => {
      const { issued } = await startFirstPassport();

      const { consent } = await sessionOfCode(issued);

      expect(consent.text.split("\n")[0]).toBe("Aufzeichnung dieser Sitzung");
      expect(consent.text).toContain(`[x] Ich willige ein, dass ${CONTROLLER}`);
      expect(consent.text).toContain(`Datenschutzhinweise für diese Sitzung: ${NOTICE_URL}`);
    });

    it("sets an HttpOnly Challenge cookie that lives until the deletion date", async () => {
      const { response, issued } = await startFirstPassport();

      const challengeCookie = challengeCookieOf(response);
      expect(challengeCookie).toBeDefined();
      expect(challengeCookie).toMatch(/HttpOnly/i);
      expect(challengeCookie).toMatch(/Path=\//);
      expect(challengeCookie).toMatch(/SameSite=Lax/i);
      const expires = new Date(/Expires=([^;]+)/i.exec(challengeCookie!)![1]);
      const { deletionDate } = await sessionOfCode(issued);
      expect(Math.abs(expires.getTime() - deletionDate.getTime())).toBeLessThan(1000);
    });

    it("signs the Participant in until the 3-hour limit, without renewal", async () => {
      const { response, cookie, issued } = await startFirstPassport();

      expect(setCookiesOf(response).some((setCookie) => setCookie.includes("dont_remember"))).toBe(
        true,
      );
      const challengeSession = await sessionOfCode(issued);
      const first = await auth.api.getSession({ headers: new Headers({ cookie }) });
      const again = await auth.api.getSession({ headers: new Headers({ cookie }) });
      const limit = challengeSession.startedAt.getTime() + THREE_HOURS_MS;
      expect(new Date(first!.session.expiresAt).getTime()).toBe(limit);
      expect(new Date(again!.session.expiresAt).getTime()).toBe(limit);
    });

    it("reads a typed code leniently", async () => {
      const issued = await issueCode();

      const response = await start(startBody(` ${issued.code.replace("-", "").toLowerCase()} `));

      expect(response.status).toBe(201);
    });
  });

  describe("refusals", () => {
    async function expectUnused(issued: IssuedAccessCodeDto) {
      const accessCode = await accessCodes.findOneByIdOrFail(issued.id);
      expect(accessCode.stateAt(new Date())).toBe("unused");
    }

    it("answers as if Challenge Mode did not exist while it is off", async () => {
      const issued = await issueCode();
      await updateSettings({ challengeModeEnabled: false });

      const response = await start(startBody(issued.code));

      expect(response.status).toBe(404);
      expect(challengeCookieOf(response)).toBeUndefined();
      await expectUnused(issued);
    });

    it("refuses an unknown Challenge", async () => {
      const issued = await issueCode();

      const response = await start(startBody(issued.code, { challengeId: "no-such-challenge" }));

      expect(response.status).toBe(404);
      await expectUnused(issued);
    });

    it("refuses while recording isn't set up", async () => {
      const issued = await issueCode();
      await updateSettings({ challengeRecordingController: null });

      const response = await start(startBody(issued.code));

      expect(response.status).toBe(409);
      await expectUnused(issued);
    });

    it.each([
      ["a code nobody issued", () => Promise.resolve("ZZZZ-ZZZZ")],
      ["a code of another Challenge", async () => (await issueCode("onboarding")).code],
    ])("refuses %s as not valid", async (_case, codeOf) => {
      const response = await start(startBody(await codeOf()));

      expect(response.status).toBe(403);
      expect(response.body.message).toBe("This code is not valid");
      expect(challengeCookieOf(response)).toBeUndefined();
    });

    it("refuses a code that has already started a Challenge Session", async () => {
      const { issued } = await startFirstPassport();

      const response = await start(startBody(issued.code));

      expect(response.status).toBe(403);
      expect(response.body.message).toBe("This code is not valid");
    });

    it("refuses an expired code", async () => {
      const issued = await issueCode();
      vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 8 * 24 * 60 * 60 * 1000 });
      try {
        const response = await start(startBody(issued.code));

        expect(response.status).toBe(403);
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([
      ["no consent", { consent: false }],
      ["a blank name", { participantName: "  " }],
      ["a name longer than 60 characters", { participantName: "M".repeat(61) }],
      ["a language open-dpp doesn't speak", { language: "fr" }],
    ])("refuses %s, and the code stays usable", async (_case, overrides) => {
      const issued = await issueCode();

      const response = await start(startBody(issued.code, overrides));

      expect(response.status).toBe(400);
      expect(response.body).toEqual(schemaValidationError());
      await expectUnused(issued);
    });
  });

  describe("a failed preparation", () => {
    it("leaves the code usable and names what it made on a failed Challenge Session", async () => {
      officialTemplates.files = { "textile.json": templateFile("urn:example:textile") };
      const issued = await issueCode();

      const response = await start(startBody(issued.code));

      expect(response.status).toBe(503);
      expect(challengeCookieOf(response)).toBeUndefined();
      expect(browserCookies(setCookiesOf(response))).toBe("");
      const failed = await onlySessionOtherThan(issued);
      expect(failed.end?.reason).toBe("failed");
      expect(failed.userId).toEqual(expect.any(String));
      expect(failed.organizationId).toEqual(expect.any(String));
      expect(failed.preparedAt).toBeUndefined();
      await expectUnusedAndRetry(issued);
    });

    /**
     * The record of the failed start, the newest Challenge Session started since the code was
     * issued: the code no longer points at it.
     */
    async function onlySessionOtherThan(issued: IssuedAccessCodeDto) {
      const [newest] = await context.connection
        .collection<{ _id: string }>("challenge_sessions")
        .find({ startedAt: { $gte: new Date(issued.issuedAt) } })
        .sort({ startedAt: -1 })
        .limit(1)
        .toArray();
      expect(newest).toBeDefined();
      return sessions.findOneByIdOrFail(newest._id);
    }

    async function expectUnusedAndRetry(issued: IssuedAccessCodeDto) {
      expect((await accessCodes.findOneByIdOrFail(issued.id)).stateAt(new Date())).toBe("unused");
      officialTemplates.serveLightMeansOfTransport();
      const retried = await start(startBody(issued.code));
      expect(retried.status).toBe(201);
    }
  });

  describe("switching off during a start", () => {
    /** Sign-ins of the User, whoever holds their cookies. */
    async function signInsOf(userId: string): Promise<number> {
      return context.connection.collection("session").countDocuments({ userId: idFilter(userId) });
    }

    it.each(["first-passport", "onboarding"])(
      "stops a start of %s that switching off missed, and signs nobody in",
      async (challengeId) => {
        const issued = await issueCode(challengeId);
        // as if switching off had read the running Challenge Sessions before this one was written
        vi.spyOn(ChallengeSessionEndingService.prototype, "endAllAsSwitchedOff").mockResolvedValue(
          0,
        );
        const save = sessions.save.bind(sessions);
        let recordedId: string | undefined;
        vi.spyOn(sessions, "save").mockImplementationOnce(async (session, options) => {
          const recorded = await save(session, options);
          recordedId = recorded.id;
          await updateSettings({ challengeModeEnabled: false });
          return recorded;
        });

        const response = await start(startBody(issued.code, { challengeId }));

        expect(response.status).toBe(503);
        expect(challengeCookieOf(response)).toBeUndefined();
        await vi.waitFor(async () => {
          const challengeSession = await sessions.findOneByIdOrFail(recordedId!);
          expect(challengeSession.end?.reason).toBe("switched-off");
        }, BACKGROUND_WORK);
        const challengeSession = await sessions.findOneByIdOrFail(recordedId!);
        if (challengeSession.userId) {
          expect(await signInsOf(challengeSession.userId)).toBe(0);
        }
        expect((await accessCodes.findOneByIdOrFail(issued.id)).use).toBeUndefined();
      },
    );

    it("signs nobody in when the Challenge Session ended just before its sign-in was made", async () => {
      const issued = await issueCode();
      // SessionsService is provided in more than one module: every instance shares the prototype
      const createSessionUntil = SessionsService.prototype.createSessionUntil;
      let throwawayUserId: string | undefined;
      vi.spyOn(SessionsService.prototype, "createSessionUntil").mockImplementationOnce(
        async function (this: SessionsService, userId: string, until: Date) {
          throwawayUserId = userId;
          // switching off ended it between the start's last look and the sign-in
          const recorded = await sessions.findOneByUserId(userId);
          await sessions.save(recorded!.withEnd("switched-off", new Date()));
          return createSessionUntil.call(this, userId, until);
        },
      );

      const response = await start(startBody(issued.code));

      expect(response.status).toBe(503);
      expect(await signInsOf(throwawayUserId!)).toBe(0);
    });
  });

  describe("a failed start leaves the browser alone", () => {
    it("keeps whoever is signed in, and the Challenge Session running in this browser", async () => {
      const first = await startFirstPassport();
      officialTemplates.files = { "textile.json": templateFile("urn:example:textile") };
      const issued = await issueCode();

      const response = await start(startBody(issued.code), first.cookie);

      expect(response.status).toBe(503);
      expect(setCookiesOf(response)).toEqual([]);
      expect(await signedInUserId(first.cookie)).not.toBeNull();
      expect((await sessionOfCode(first.issued)).end).toBeUndefined();
    });
  });

  describe("starting clears the browser", () => {
    it("ends a Challenge Session already running in this browser and signs its User out", async () => {
      const first = await startFirstPassport();

      const second = await startFirstPassport(first.cookie);

      const replaced = await sessionOfCode(first.issued);
      expect(replaced.end?.reason).toBe("replaced");
      expect(await signedInUserId(first.cookie)).toBeNull();
      expect(await signedInUserId(second.cookie)).not.toBeNull();
      expect(await signedInUserId(second.cookie)).not.toBe(replaced.userId);
    });

    it("signs out whoever was signed in", async () => {
      const { user } = await context.betterAuthHelper.createUser();
      const userCookie = await context.betterAuthHelper.signAsUser(user.id);
      const issued = await issueCode();

      await start(startBody(issued.code), userCookie).expect(201);

      expect(await signedInUserId(userCookie)).toBeNull();
    });

    it("changes nothing in the browser when the code is not valid", async () => {
      const first = await startFirstPassport();

      const response = await start(startBody("ZZZZ-ZZZZ"), first.cookie);

      expect(response.status).toBe(403);
      expect(await signedInUserId(first.cookie)).not.toBeNull();
      expect((await sessionOfCode(first.issued)).end).toBeUndefined();
    });
  });

  describe("Onboarding", () => {
    it("starts before sign-up: nobody is signed in and the Participant lands on sign-in", async () => {
      const issued = await issueCode("onboarding");

      const response = await start(startBody(issued.code, { challengeId: "onboarding" }));

      expect(response.status).toBe(201);
      expect(response.body.landing).toEqual({ kind: "sign-in" });
      const cookie = browserCookies(setCookiesOf(response));
      expect(cookie).toMatch(new RegExp(`^${CHALLENGE_COOKIE_NAME}=[^;]+$`));
      const challengeSession = await sessionOfCode(issued);
      expect(challengeSession.userId).toBeUndefined();
      expect(challengeSession.organizationId).toBeUndefined();
    });
  });

  describe("the end of a Challenge Session", () => {
    it("ends when the Participant signs out", async () => {
      const { cookie, issued } = await startFirstPassport();

      const response = await server()
        .post(`${API_PATH}/auth/sign-out`)
        .set("Cookie", cookie)
        .set("Origin", "http://localhost:3000")
        .send({});

      expect(response.status).toBe(200);
      await vi.waitFor(
        async () => expect((await sessionOfCode(issued)).end?.reason).toBe("signed-out"),
        BACKGROUND_WORK,
      );
    });

    it("signs out the throwaway User of an already ended session when switched off", async () => {
      const { cookie, issued } = await startFirstPassport();
      const ended = (await sessionOfCode(issued)).withEnd("withdrawn", new Date());
      await sessions.save(ended);

      await updateSettings({ challengeModeEnabled: false });

      await vi.waitFor(
        async () => expect(await signedInUserId(cookie)).toBeNull(),
        BACKGROUND_WORK,
      );
      expect((await sessionOfCode(issued)).end?.reason).toBe("withdrawn");
    });

    it("ends when Challenge Mode is switched off, and its throwaway User is signed out", async () => {
      const { cookie, issued } = await startFirstPassport();

      await updateSettings({ challengeModeEnabled: false });

      await vi.waitFor(
        async () => expect((await sessionOfCode(issued)).end?.reason).toBe("switched-off"),
        BACKGROUND_WORK,
      );
      expect(await signedInUserId(cookie)).toBeNull();
    });

    it("revokes the API keys of the throwaway User when switched off", async () => {
      const { issued } = await startFirstPassport();
      const throwawayUserId = (await sessionOfCode(issued)).userId!;
      const apiKey = await context.betterAuthHelper.createApiKey(throwawayUserId);
      const listOrganizations = () =>
        server().get(`${API_PATH}/organizations/member`).set("x-api-key", apiKey);
      expect((await listOrganizations()).status).toBe(200);

      await updateSettings({ challengeModeEnabled: false });

      await vi.waitFor(
        async () => expect((await listOrganizations()).status).toBe(403),
        BACKGROUND_WORK,
      );
    });

    it("revokes what the throwaway User granted the Trusted Client when switched off", async () => {
      const { issued } = await startFirstPassport();
      const throwawayUserId = (await sessionOfCode(issued)).userId!;
      for (const name of TRUSTED_CLIENT_GRANT_COLLECTIONS) {
        // as the OAuth Provider stores them: the User id as an ObjectId
        await context.connection
          .collection(name)
          .insertOne({ userId: new ObjectId(throwawayUserId), clientId: "trusted-client" });
      }
      const grantsLeft = async () => {
        const counts = await Promise.all(
          TRUSTED_CLIENT_GRANT_COLLECTIONS.map((name) =>
            context.connection
              .collection(name)
              .countDocuments({ userId: idFilter(throwawayUserId) }),
          ),
        );
        return counts.reduce((sum, count) => sum + count, 0);
      };
      expect(await grantsLeft()).toBe(TRUSTED_CLIENT_GRANT_COLLECTIONS.length);

      await updateSettings({ challengeModeEnabled: false });

      await vi.waitFor(async () => expect(await grantsLeft()).toBe(0), BACKGROUND_WORK);
    });
  });
});

describe("Starting a Challenge Session, throttled", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const context = await createAuthTestContext({
      imports: [EventEmitterModule.forRoot(), InstanceSettingsModule, ChallengeModeModule],
      withAuthGuard: true,
      overrides: [{ provide: OfficialTemplateRepository, useValue: new FakeOfficialTemplates() }],
    });
    app = context.app;
  });

  afterAll(async () => {
    await app.close();
  });

  it("allows 5 starts a minute from one network", async () => {
    const attempt = () =>
      request(app.getHttpServer()).post(SESSIONS_PATH).send({
        challengeId: "first-passport",
        participantName: "Mara",
        accessCode: "ZZZZ-ZZZZ",
        consent: true,
        language: "en",
      });

    const statuses: number[] = [];
    for (let count = 0; count < 6; count += 1) {
      statuses.push((await attempt()).status);
    }

    expect(statuses.slice(0, 5)).not.toContain(429);
    expect(statuses[5]).toBe(429);
  });
});

describe("Starting a Challenge Session, prepared too slowly", () => {
  let context: AuthTestContext;
  let adminCookie: string;
  const officialTemplates = new FakeOfficialTemplates();

  beforeAll(async () => {
    context = await createAuthTestContext({
      imports: [EventEmitterModule.forRoot(), InstanceSettingsModule, ChallengeModeModule],
      withAuthGuard: true,
      overrides: [
        { provide: OfficialTemplateRepository, useValue: officialTemplates },
        { provide: CHALLENGE_PREPARATION_TIMEOUT_MS, useValue: SHORT_PREPARATION_TIMEOUT_MS },
      ],
    });
    const { user: admin } = await context.betterAuthHelper.createUser({ role: UserRole.ADMIN });
    adminCookie = await context.betterAuthHelper.signAsUser(admin.id);
    await request(context.app.getHttpServer())
      .patch(SETTINGS_PATH)
      .set("Cookie", adminCookie)
      .send({
        challengeModeEnabled: true,
        challengeRecordingController: CONTROLLER,
        challengePrivacyNoticeUrl: NOTICE_URL,
      })
      .expect(200);
  });

  afterAll(async () => {
    await context.app.close();
  });

  it("gives up after the time limit, leaves the code usable and still names what it made", async () => {
    officialTemplates.serveLightMeansOfTransport();
    officialTemplates.delayMs = SHORT_PREPARATION_TIMEOUT_MS + 1_500;
    const server = request(context.app.getHttpServer());
    const issued: IssuedAccessCodeDto = (
      await server
        .post(ACCESS_CODES_PATH)
        .set("Cookie", adminCookie)
        .send({ challengeId: "first-passport" })
        .expect(201)
    ).body;

    const response = await request(context.app.getHttpServer()).post(SESSIONS_PATH).send({
      challengeId: "first-passport",
      participantName: "Mara L.",
      accessCode: issued.code,
      consent: true,
      language: "en",
    });

    expect(response.status).toBe(503);
    expect(browserCookies(setCookiesOf(response))).toBe("");
    const accessCodes = context.moduleRef.get(AccessCodeRepository);
    expect((await accessCodes.findOneByIdOrFail(issued.id)).stateAt(new Date())).toBe("unused");
    const [record] = await context.connection
      .collection<{ _id: string }>("challenge_sessions")
      .find({})
      .toArray();
    const sessions = context.moduleRef.get(ChallengeSessionRepository);
    const slow = await vi.waitFor(
      async () => {
        const found = await sessions.findOneByIdOrFail(record._id);
        expect(found.end?.reason).toBe("failed");
        return found;
      },
      { timeout: 15_000, interval: 200 },
    );
    expect(slow.organizationId).toEqual(expect.any(String));
    expect(slow.preparedAt).toBeUndefined();
  }, 30_000);
});
