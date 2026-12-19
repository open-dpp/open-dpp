import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type INestApplication, Logger } from "@nestjs/common";
import { EventEmitterModule } from "@nestjs/event-emitter";
import type { ChallengeAvailabilityDto, IssuedAccessCodeDto } from "@open-dpp/dto";
import { ConflictError } from "@open-dpp/exception";
import request from "supertest";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { AUTH_BASE_PATH } from "../../identity/auth/auth-base-path";
import {
  API_PATH,
  type AuthTestContext,
  createAuthTestContext,
} from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { OfficialTemplateRepository } from "../../templates/infrastructure/official-template.repository";
import { ChallengeBindingService } from "../application/services/challenge-binding.service";
import { ChallengeSessionEndingService } from "../application/services/challenge-session-ending.service";
import { ChallengeModeModule } from "../challenge-mode.module";
import { newChallengeCookieToken } from "../domain/challenge-cookie-token";
import type { ChallengeSession } from "../domain/challenge-session";
import { startSessionOf } from "../domain/challenge-session.test-helpers";
import { onboarding } from "../domain/definitions/onboarding";
import { AccessCodeRepository } from "../infrastructure/adapters/access-code.repository";
import { ChallengeSessionRepository } from "../infrastructure/adapters/challenge-session.repository";
import { CHALLENGE_COOKIE_NAME } from "./challenge-cookie";
import {
  ACCESS_CODES_PATH,
  availabilityPath,
  BACKGROUND_WORK,
  browserCookies,
  FakeOfficialTemplates,
  SESSIONS_PATH,
  SETTINGS_PATH,
  setCookiesOf,
} from "./challenge-mode.test-helpers";

const ORGANIZATIONS_PATH = `${API_PATH}/organizations`;
const SIGN_UP_PATH = `${AUTH_BASE_PATH}/sign-up/email`;
const SIGN_IN_PATH = `${AUTH_BASE_PATH}/sign-in/email`;
const PASSWORD = "a-long-enough-password-1";

describe("Starting an Onboarding Challenge Session", () => {
  let context: AuthTestContext;
  let app: INestApplication;
  let adminCookie: string;
  let sessions: ChallengeSessionRepository;
  let accessCodes: AccessCodeRepository;
  let emailCount = 0;
  const officialTemplates = new FakeOfficialTemplates();

  beforeAll(async () => {
    context = await createAuthTestContext({
      imports: [EventEmitterModule.forRoot(), InstanceSettingsModule, ChallengeModeModule],
      withAuthGuard: true,
      overrides: [{ provide: OfficialTemplateRepository, useValue: officialTemplates }],
    });
    app = context.app;
    sessions = context.moduleRef.get(ChallengeSessionRepository);
    accessCodes = context.moduleRef.get(AccessCodeRepository);
    const { user: admin } = await context.betterAuthHelper.createUser({ role: UserRole.ADMIN });
    adminCookie = await context.betterAuthHelper.signAsUser(admin.id);
  });

  beforeEach(async () => {
    vi.spyOn(UserOrIpThrottlerGuard.prototype, "canActivate").mockResolvedValue(true);
    officialTemplates.serveLightMeansOfTransport();
    await updateSettings({
      challengeModeEnabled: true,
      challengeRecordingController: "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden",
      challengePrivacyNoticeUrl: "https://nordwerk.example/privacy/usability",
      signupEnabled: true,
      organizationCreationEnabled: true,
      organizationCreationRequiresVerifiedEmail: false,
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

  async function issueCode(challengeId = "onboarding"): Promise<IssuedAccessCodeDto> {
    const response = await server()
      .post(ACCESS_CODES_PATH)
      .set("Cookie", adminCookie)
      .send({ challengeId });
    expect(response.status).toBe(201);
    return response.body;
  }

  function startBody(code: string, challengeId = "onboarding") {
    return {
      challengeId,
      participantName: "Mara L.",
      accessCode: code,
      consent: true,
      language: "de",
    };
  }

  /** Starts a Challenge in a fresh browser: its Challenge Session and the cookies the browser holds. */
  async function startIn(challengeId = "onboarding") {
    const issued = await issueCode(challengeId);
    const response = await server().post(SESSIONS_PATH).send(startBody(issued.code, challengeId));
    expect(response.status).toBe(201);
    const used = await accessCodes.findOneByIdOrFail(issued.id);
    const challengeSession = await sessions.findOneByIdOrFail(used.use!.challengeSessionId);
    return { challengeSession, cookie: browserCookies(setCookiesOf(response)) };
  }

  function uniqueEmail() {
    emailCount += 1;
    return `participant-${Date.now()}-${emailCount}@nordrad.example`;
  }

  /**
   * Signs up as the sign-up page does: the browser then holds the new User's sign-in. It accepts
   * the terms, which an instance that links them requires, and the others ignore.
   */
  async function signUp(cookie?: string) {
    const email = uniqueEmail();
    const call = server().post(SIGN_UP_PATH).send({
      email,
      password: PASSWORD,
      firstName: "Mara",
      lastName: "Lind",
      name: "Mara Lind",
      termsAccepted: true,
    });
    const response = await (cookie ? call.set("Cookie", cookie) : call);
    expect(response.status).toBe(200);
    const userId: string = response.body.user.id;
    return { userId, email, cookie: browserCookies(setCookiesOf(response), cookie) };
  }

  async function createOrganization(cookie: string, name = "Nordrad Mobility") {
    const response = await server().post(ORGANIZATIONS_PATH).set("Cookie", cookie).send({ name });
    expect(response.status).toBe(201);
    return response.body.id as string;
  }

  /** A Challenge Session saved directly, for states a browser cannot reach while the mode is on. */
  async function recordOnboardingSession(change: (session: ChallengeSession) => ChallengeSession) {
    const cookieToken = newChallengeCookieToken();
    const saved = await sessions.save(
      change(
        startSessionOf(onboarding, { startedAt: new Date(), cookieTokenHash: cookieToken.hash }),
      ),
    );
    return { challengeSession: saved, cookie: `${CHALLENGE_COOKIE_NAME}=${cookieToken.token}` };
  }

  describe("availability", () => {
    it.each([
      ["sign-up is closed", { signupEnabled: false }, "sign-up-closed"],
      [
        "Organization creation is closed",
        { organizationCreationEnabled: false },
        "organization-creation-closed",
      ],
    ])(
      "says why Onboarding can't start while %s, and the start is refused",
      async (_case, closed, reason) => {
        const issued = await issueCode();
        await updateSettings(closed);

        const availability = await server().get(availabilityPath("onboarding"));
        const started = await server().post(SESSIONS_PATH).send(startBody(issued.code));

        expect(availability.status).toBe(200);
        const body: ChallengeAvailabilityDto = availability.body;
        expect(body.availability).toEqual({ available: false, reason });
        expect(body.consent).toBeNull();
        expect(started.status).toBe(409);
        expect((await accessCodes.findOneByIdOrFail(issued.id)).use).toBeUndefined();
      },
    );

    it("lets First Passport start while sign-up is closed", async () => {
      await updateSettings({ signupEnabled: false, organizationCreationEnabled: false });

      const availability = await server().get(availabilityPath("first-passport"));

      expect(availability.body.availability).toEqual({ available: true });
    });
  });

  describe("binding the User at sign-up", () => {
    it("binds the User who signs up in the browser of the Challenge Session", async () => {
      const { challengeSession, cookie } = await startIn();

      const { userId } = await signUp(cookie);

      const bound = await sessions.findOneByIdOrFail(challengeSession.id);
      expect(bound.userId).toBe(userId);
      expect(bound.entries).toEqual([{ kind: "user-bound", at: expect.any(Date), userId }]);
    });

    it("changes nothing for a sign-up without the Challenge cookie", async () => {
      const { challengeSession } = await startIn();

      await signUp();

      const untouched = await sessions.findOneByIdOrFail(challengeSession.id);
      expect(untouched.userId).toBeUndefined();
      expect(untouched.entries).toEqual([]);
    });

    it("binds only the first User that signs up in the browser", async () => {
      const { challengeSession, cookie } = await startIn();
      const first = await signUp(cookie);

      await signUp(cookie);

      expect((await sessions.findOneByIdOrFail(challengeSession.id)).userId).toBe(first.userId);
    });

    it("binds nobody who signs in with an existing account", async () => {
      const existing = await signUp();
      const { challengeSession, cookie } = await startIn();

      const response = await server()
        .post(SIGN_IN_PATH)
        .set("Cookie", cookie)
        .send({ email: existing.email, password: PASSWORD });

      expect(response.status).toBe(200);
      expect((await sessions.findOneByIdOrFail(challengeSession.id)).userId).toBeUndefined();
    });

    it("binds nobody to a Challenge Session that has ended", async () => {
      const { challengeSession, cookie } = await recordOnboardingSession((session) =>
        session.withEnd("withdrawn", new Date()),
      );

      await signUp(cookie);

      expect((await sessions.findOneByIdOrFail(challengeSession.id)).userId).toBeUndefined();
    });

    it("binds nobody while Challenge Mode is off", async () => {
      const { challengeSession, cookie } = await recordOnboardingSession((session) => session);
      // as if switching off had missed this Challenge Session
      vi.spyOn(ChallengeSessionEndingService.prototype, "endAllAsSwitchedOff").mockResolvedValue(0);
      await updateSettings({ challengeModeEnabled: false });

      await signUp(cookie);

      expect((await sessions.findOneByIdOrFail(challengeSession.id)).userId).toBeUndefined();
    });

    it("binds nobody to a First Passport session, which has its own User", async () => {
      const { challengeSession, cookie } = await startIn("first-passport");
      const challengeCookie = cookie
        .split("; ")
        .find((pair) => pair.startsWith(`${CHALLENGE_COOKIE_NAME}=`))!;

      await signUp(challengeCookie);

      const unchanged = await sessions.findOneByIdOrFail(challengeSession.id);
      expect(unchanged.userId).toBe(challengeSession.userId);
    });

    it("tries again when another tab saved the Challenge Session in between", async () => {
      const { challengeSession, cookie } = await startIn();
      vi.spyOn(sessions, "save").mockImplementationOnce(async () => {
        throw new ConflictError("changed in the meantime");
      });

      const { userId } = await signUp(cookie);

      expect((await sessions.findOneByIdOrFail(challengeSession.id)).userId).toBe(userId);
    });

    it("tries a save that failed for another reason again", async () => {
      const { challengeSession, cookie } = await startIn();
      vi.spyOn(sessions, "save").mockRejectedValueOnce(new Error("connection reset"));

      const { userId } = await signUp(cookie);

      expect((await sessions.findOneByIdOrFail(challengeSession.id)).userId).toBe(userId);
    });

    it("binds nobody for a Challenge cookie no Challenge Session holds", async () => {
      const { userId } = await signUp(`${CHALLENGE_COOKIE_NAME}=no-such-token`);

      await expect(sessions.findOneByUserId(userId)).resolves.toBeNull();
    });

    it("never breaks a sign-up when the binding fails three times, and logs both ids", async () => {
      const { challengeSession, cookie } = await startIn();
      const save = vi.spyOn(sessions, "save").mockRejectedValue(new Error("database is down"));
      const logged = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});

      const { userId } = await signUp(cookie);

      expect(save).toHaveBeenCalledTimes(3);
      expect((await sessions.findOneByIdOrFail(challengeSession.id)).userId).toBeUndefined();
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining(`User ${userId}`),
        expect.any(Error),
      );
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining(`Challenge Session ${challengeSession.id}`),
        expect.any(Error),
      );
    });
  });

  describe("binding the Organization", () => {
    it("binds the first Organization the bound User creates", async () => {
      const { challengeSession, cookie } = await startIn();
      const signedUp = await signUp(cookie);

      const organizationId = await createOrganization(signedUp.cookie);
      await createOrganization(signedUp.cookie, "Nordrad Two");

      await vi.waitFor(async () => {
        const bound = await sessions.findOneByIdOrFail(challengeSession.id);
        expect(bound.organizationId).toBe(organizationId);
      }, BACKGROUND_WORK);
      const bound = await sessions.findOneByIdOrFail(challengeSession.id);
      expect(bound.entries.filter((entry) => entry.kind === "organization-bound")).toEqual([
        { kind: "organization-bound", at: expect.any(Date), organizationId },
      ]);
    });

    it("binds no Organization that someone else creates", async () => {
      const { challengeSession, cookie } = await startIn();
      const participant = await signUp(cookie);
      const stranger = await signUp();

      await createOrganization(stranger.cookie, "Someone Else");
      const organizationId = await createOrganization(participant.cookie);

      // had the stranger's been bound first, the Participant's would have been refused
      await vi.waitFor(async () => {
        const bound = await sessions.findOneByIdOrFail(challengeSession.id);
        expect(bound.organizationId).toBe(organizationId);
      }, BACKGROUND_WORK);
    });

    it("tries again when another tab saved the Challenge Session in between", async () => {
      const { challengeSession, cookie } = await startIn();
      const signedUp = await signUp(cookie);
      vi.spyOn(sessions, "save").mockImplementationOnce(async () => {
        throw new ConflictError("changed in the meantime");
      });

      const organizationId = await createOrganization(signedUp.cookie);

      await vi.waitFor(async () => {
        const bound = await sessions.findOneByIdOrFail(challengeSession.id);
        expect(bound.organizationId).toBe(organizationId);
      }, BACKGROUND_WORK);
    });

    it.each([
      [
        "after the end",
        async (challengeSessionId: string) => {
          const running = await sessions.findOneByIdOrFail(challengeSessionId);
          await sessions.save(running.withEnd("withdrawn", new Date()));
        },
      ],
      [
        "while Challenge Mode is off",
        async () => {
          // as if switching off had missed this Challenge Session
          vi.spyOn(
            ChallengeSessionEndingService.prototype,
            "endAllAsSwitchedOff",
          ).mockResolvedValue(0);
          await updateSettings({ challengeModeEnabled: false });
        },
      ],
    ])("binds no Organization %s", async (_case, stop) => {
      const { challengeSession, cookie } = await startIn();
      const signedUp = await signUp(cookie);
      await stop(challengeSession.id);
      const binding = vi.spyOn(ChallengeBindingService.prototype, "bindCreatedOrganization");

      await createOrganization(signedUp.cookie);

      await vi.waitFor(() => expect(binding).toHaveBeenCalled(), BACKGROUND_WORK);
      await binding.mock.results[0].value;
      expect(
        (await sessions.findOneByIdOrFail(challengeSession.id)).organizationId,
      ).toBeUndefined();
    });

    it("leaves First Passport's Organization bound once", async () => {
      const { challengeSession } = await startIn("first-passport");

      const prepared = await sessions.findOneByIdOrFail(challengeSession.id);

      expect(prepared.entries.filter((entry) => entry.kind === "organization-bound")).toHaveLength(
        1,
      );
    });
  });
});
