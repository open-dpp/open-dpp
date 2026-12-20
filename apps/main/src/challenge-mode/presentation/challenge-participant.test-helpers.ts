import { expect } from "vitest";
import type { ModuleMetadata } from "@nestjs/common";
import { EventEmitterModule } from "@nestjs/event-emitter";
import type { ChallengeProgressDto, IssuedAccessCodeDto } from "@open-dpp/dto";
import request from "supertest";
import {
  API_PATH,
  type AuthTestContext,
  type AuthTestContextOptions,
  createAuthTestContext,
} from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { OfficialTemplateRepository } from "../../templates/infrastructure/official-template.repository";
import { ChallengeModeModule } from "../challenge-mode.module";
import type { Challenge } from "../domain/challenge";
import { AccessCodeRepository } from "../infrastructure/adapters/access-code.repository";
import { ChallengeSessionRepository } from "../infrastructure/adapters/challenge-session.repository";
import {
  ACCESS_CODES_PATH,
  browserCookies,
  type FakeOfficialTemplates,
  SESSIONS_PATH,
  SETTINGS_PATH,
  setCookiesOf,
} from "./challenge-mode.test-helpers";

export const CURRENT_PATH = `${API_PATH}/challenge-mode/sessions/current`;

/** Challenge Mode on and set up, with sign-up and Organization creation open. */
export const CHALLENGE_MODE_ON = {
  challengeModeEnabled: true,
  challengeRecordingController: "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden",
  challengePrivacyNoticeUrl: "https://nordwerk.example/privacy/usability",
  signupEnabled: true,
  organizationCreationEnabled: true,
  organizationCreationRequiresVerifiedEmail: false,
} as const;

/**
 * The backend with Challenge Mode, an instance admin, and the calls a Participant's browser makes.
 * Official Templates come from `officialTemplates` if given, else from GitHub. `extraImports` adds
 * modules only a spec needs, such as a probe.
 */
export async function createParticipantTestApp(
  officialTemplates?: FakeOfficialTemplates,
  extraImports: NonNullable<ModuleMetadata["imports"]> = [],
  options: Pick<AuthTestContextOptions, "productionBodyParsing"> = {},
) {
  const context: AuthTestContext = await createAuthTestContext({
    imports: [
      EventEmitterModule.forRoot(),
      InstanceSettingsModule,
      ChallengeModeModule,
      ...extraImports,
    ],
    withAuthGuard: true,
    productionBodyParsing: options.productionBodyParsing,
    overrides: officialTemplates
      ? [{ provide: OfficialTemplateRepository, useValue: officialTemplates }]
      : [],
  });
  const { app, moduleRef } = context;
  const sessions = moduleRef.get(ChallengeSessionRepository);
  const accessCodes = moduleRef.get(AccessCodeRepository);
  const { user: admin } = await context.betterAuthHelper.createUser({ role: UserRole.ADMIN });
  const adminCookie = await context.betterAuthHelper.signAsUser(admin.id);

  function server() {
    return request(app.getHttpServer());
  }

  async function updateSettings(updates: Record<string, unknown>) {
    const response = await server().patch(SETTINGS_PATH).set("Cookie", adminCookie).send(updates);
    expect(response.status).toBe(200);
  }

  async function issueCode(challengeId: string): Promise<IssuedAccessCodeDto> {
    const response = await server()
      .post(ACCESS_CODES_PATH)
      .set("Cookie", adminCookie)
      .send({ challengeId });
    expect(response.status).toBe(201);
    return response.body;
  }

  /**
   * Starts a Challenge in a fresh browser: its Challenge Session, the cookies the browser holds and
   * the Access Code it started with.
   */
  async function startIn(challengeId: string) {
    const issued = await issueCode(challengeId);
    const response = await server().post(SESSIONS_PATH).send({
      challengeId,
      participantName: "Mara L.",
      accessCode: issued.code,
      consent: true,
      language: "de",
    });
    expect(response.status).toBe(201);
    const used = await accessCodes.findOneByIdOrFail(issued.id);
    const challengeSession = await sessions.findOneByIdOrFail(used.use!.challengeSessionId);
    return {
      challengeSession,
      cookie: browserCookies(setCookiesOf(response)),
      accessCode: issued.code,
    };
  }

  async function poll(cookie: string): Promise<ChallengeProgressDto> {
    const response = await server().get(CURRENT_PATH).set("Cookie", cookie);
    expect(response.status).toBe(200);
    return response.body;
  }

  function rate(cookie: string, taskId: string, rating: Record<string, unknown>) {
    return server()
      .post(`${CURRENT_PATH}/tasks/${taskId}/rating`)
      .set("Cookie", cookie)
      .send(rating);
  }

  function markDone(cookie: string, taskId: string) {
    return server().post(`${CURRENT_PATH}/tasks/${taskId}/done`).set("Cookie", cookie);
  }

  function giveUp(cookie: string, taskId: string) {
    return server().post(`${CURRENT_PATH}/tasks/${taskId}/give-up`).set("Cookie", cookie);
  }

  /** Ends the Challenge Session by giving up every Task of its Challenge, in order. */
  async function giveUpEveryTask(cookie: string, challenge: Challenge) {
    for (const task of challenge.tasks) {
      expect((await giveUp(cookie, task.id)).status).toBe(200);
    }
  }

  function moveClock(cookie: string, body: Record<string, unknown>) {
    return server().post(`${CURRENT_PATH}/clock-moves`).set("Cookie", cookie).send(body);
  }

  return {
    context,
    app,
    moduleRef,
    sessions,
    adminCookie,
    server,
    updateSettings,
    startIn,
    issueCode,
    poll,
    rate,
    markDone,
    giveUp,
    giveUpEveryTask,
    moveClock,
  };
}

export type ParticipantTestApp = Awaited<ReturnType<typeof createParticipantTestApp>>;
