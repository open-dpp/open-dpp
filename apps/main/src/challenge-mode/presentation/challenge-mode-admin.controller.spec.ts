import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { INestApplication } from "@nestjs/common";
import type { AccessCodeDto } from "@open-dpp/dto";
import { EventEmitterModule } from "@nestjs/event-emitter";
import request from "supertest";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import {
  API_PATH,
  createAuthTestContext,
} from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { DateTime } from "../../lib/date-time";
import { ChallengeModeModule } from "../challenge-mode.module";

const ACCESS_CODES_PATH = `${API_PATH}/challenge-mode/access-codes`;
const CHALLENGES_PATH = `${API_PATH}/challenge-mode/challenges`;
const SETTINGS_PATH = `${API_PATH}/instance-settings`;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const CODE_FORMAT = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

describe("ChallengeModeAdminController", () => {
  let app: INestApplication;
  let betterAuthHelper: BetterAuthHelper;
  let adminCookie: string;
  let userCookie: string;

  beforeAll(async () => {
    const testApp = await createAuthTestContext({
      imports: [EventEmitterModule.forRoot(), InstanceSettingsModule, ChallengeModeModule],
      withAuthGuard: true,
    });
    app = testApp.app;
    betterAuthHelper = testApp.betterAuthHelper;
    const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
    adminCookie = await betterAuthHelper.signAsUser(admin.id);
    const { user } = await betterAuthHelper.createUser();
    userCookie = await betterAuthHelper.signAsUser(user.id);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await switchChallengeMode(true);
  });

  afterAll(async () => {
    await app.close();
  });

  function server() {
    return request(app.getHttpServer());
  }

  async function switchChallengeMode(enabled: boolean) {
    const response = await server()
      .patch(SETTINGS_PATH)
      .set("Cookie", adminCookie)
      .send({ challengeModeEnabled: enabled });
    expect(response.status).toBe(200);
  }

  function issue(challengeId: string, cookie = adminCookie) {
    return server().post(ACCESS_CODES_PATH).set("Cookie", cookie).send({ challengeId });
  }

  function list(cookie = adminCookie) {
    return server().get(ACCESS_CODES_PATH).set("Cookie", cookie);
  }

  function remove(id: string, cookie = adminCookie) {
    return server().delete(`${ACCESS_CODES_PATH}/${id}`).set("Cookie", cookie);
  }

  // One after the other: parallel supertest calls on a server that is not listening reset
  async function statusesInTurn(requests: Array<() => request.Test>): Promise<number[]> {
    const statuses: number[] = [];
    for (const send of requests) {
      statuses.push((await send()).status);
    }
    return statuses;
  }

  function listedCode(body: AccessCodeDto[], id: string) {
    return body.find((accessCode) => accessCode.id === id);
  }

  beforeAll(async () => {
    await switchChallengeMode(true);
  });

  describe("the Challenges", () => {
    it("lists each Challenge with its title in every display language", async () => {
      const response = await server().get(CHALLENGES_PATH).set("Cookie", adminCookie);

      expect(response.status).toBe(200);
      expect(response.body).toEqual([
        { id: "onboarding", title: { en: "Getting started", de: "Der Einstieg" } },
        {
          id: "first-passport",
          title: { en: "Your first passport", de: "Ihr erster Produktpass" },
        },
      ]);
    });

    it("are listed even while Challenge Mode is off", async () => {
      await switchChallengeMode(false);

      const response = await server().get(CHALLENGES_PATH).set("Cookie", adminCookie);

      expect(response.status).toBe(200);
    });
  });

  describe("issuing", () => {
    it("shows the code once, for one Challenge, valid for 7 days", async () => {
      const before = Date.now();

      const response = await issue("first-passport");

      expect(response.status).toBe(201);
      expect(response.body.code).toMatch(CODE_FORMAT);
      expect(response.body.challengeId).toBe("first-passport");
      expect(response.body.hint).toBe(response.body.code.slice(0, 4));
      expect(response.body.state).toBe("unused");
      const issuedAt = new Date(response.body.issuedAt).getTime();
      expect(issuedAt).toBeGreaterThanOrEqual(before);
      expect(new Date(response.body.expiresAt).getTime()).toBe(issuedAt + 7 * ONE_DAY_MS);
    });

    it("never shows the code again", async () => {
      const issued = (await issue("onboarding")).body;

      const response = await list();

      expect(listedCode(response.body, issued.id)).toBeDefined();
      expect(JSON.stringify(response.body)).not.toContain(issued.code);
      expect(JSON.stringify(response.body)).not.toContain(issued.code.replace("-", ""));
    });

    it("refuses an unknown Challenge", async () => {
      const response = await issue("no-such-challenge");

      expect(response.status).toBe(400);
    });

    it("is refused while Challenge Mode is off", async () => {
      await switchChallengeMode(false);

      const response = await issue("first-passport");

      expect(response.status).toBe(409);
    });
  });

  describe("the list", () => {
    it("shows each code by its hint, Challenge, issuing admin and state, newest first", async () => {
      const older = (await issue("onboarding")).body;
      const newer = (await issue("first-passport")).body;

      const response = await list();

      expect(response.status).toBe(200);
      const ids = (response.body as AccessCodeDto[]).map((accessCode) => accessCode.id);
      expect(ids.indexOf(newer.id)).toBeLessThan(ids.indexOf(older.id));
      expect(listedCode(response.body, newer.id)).toEqual({
        id: newer.id,
        challengeId: "first-passport",
        hint: newer.code.slice(0, 4),
        issuedAt: newer.issuedAt,
        issuedByName: "First Last",
        expiresAt: newer.expiresAt,
        state: "unused",
        usedAt: null,
        challengeSession: null,
      });
    });

    it("shows a code as expired 7 days after it was issued", async () => {
      const issued = (await issue("first-passport")).body;
      vi.spyOn(DateTime, "now").mockReturnValue(
        new Date(new Date(issued.issuedAt).getTime() + 7 * ONE_DAY_MS),
      );

      const response = await list();

      expect(listedCode(response.body, issued.id)?.state).toBe("expired");
    });

    it("stays readable while Challenge Mode is off", async () => {
      const issued = (await issue("first-passport")).body;
      await switchChallengeMode(false);

      const response = await list();

      expect(response.status).toBe(200);
      expect(listedCode(response.body, issued.id)).toBeDefined();
    });
  });

  describe("deleting", () => {
    it("removes an unused code at once", async () => {
      const issued = (await issue("first-passport")).body;

      const response = await remove(issued.id);

      expect(response.status).toBe(204);
      expect(listedCode((await list()).body, issued.id)).toBeUndefined();
    });

    it("refuses an expired code, which cleanup removes", async () => {
      const issued = (await issue("first-passport")).body;
      vi.spyOn(DateTime, "now").mockReturnValue(
        new Date(new Date(issued.issuedAt).getTime() + 7 * ONE_DAY_MS),
      );

      const response = await remove(issued.id);

      expect(response.status).toBe(409);
      expect(listedCode((await list()).body, issued.id)).toBeDefined();
    });

    it("answers 404 for a code that does not exist", async () => {
      const response = await remove("no-such-code");

      expect(response.status).toBe(404);
    });
  });

  describe("access", () => {
    it("refuses a signed-in user who is not an instance admin, on every endpoint", async () => {
      const issued = (await issue("first-passport")).body;

      const statuses = await statusesInTurn([
        () => server().get(CHALLENGES_PATH).set("Cookie", userCookie),
        () => list(userCookie),
        () => issue("first-passport", userCookie),
        () => remove(issued.id, userCookie),
      ]);

      expect(statuses).toEqual([403, 403, 403, 403]);
      expect(listedCode((await list()).body, issued.id)).toBeDefined();
    });

    it("refuses an anonymous caller, on every endpoint", async () => {
      const statuses = await statusesInTurn([
        () => server().get(CHALLENGES_PATH),
        () => server().get(ACCESS_CODES_PATH),
        () => server().post(ACCESS_CODES_PATH).send({ challengeId: "first-passport" }),
        () => server().delete(`${ACCESS_CODES_PATH}/any`),
      ]);

      // The AuthGuard refuses a request without a session with 403, as everywhere in the API
      expect(statuses).toEqual([403, 403, 403, 403]);
    });
  });
});
