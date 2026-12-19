// Must stay the first import: it links the legal documents before the env is validated.
import "../../../test/legal-links.test-env";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import { EventEmitterModule } from "@nestjs/event-emitter";
import request from "supertest";
import { TEST_LEGAL_LINKS } from "../../../test/legal-links.test-env";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import {
  API_PATH,
  createAuthTestContext,
} from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { InstanceSettingsModule } from "../instance-settings.module";

describe("InstanceSettingsController — public settings", () => {
  let app: INestApplication;
  let betterAuthHelper: BetterAuthHelper;

  beforeAll(async () => {
    const testApp = await createAuthTestContext({
      imports: [EventEmitterModule.forRoot(), InstanceSettingsModule],
      withAuthGuard: true,
    });
    app = testApp.app;
    betterAuthHelper = testApp.betterAuthHelper;
  });

  afterAll(async () => {
    await app.close();
  });

  function getPublicSettings(cookie?: string) {
    const pending = request(app.getHttpServer()).get(`${API_PATH}/instance-settings/public`);
    return cookie ? pending.set("Cookie", cookie) : pending;
  }

  it("shows the legal links to anonymous visitors", async () => {
    const response = await getPublicSettings();

    expect(response.status).toBe(200);
    expect(response.body.legalLinks).toEqual(TEST_LEGAL_LINKS);
    expect(response.body).not.toHaveProperty("organizationCreationEnabled");
  });

  it("shows the legal links to signed-in users", async () => {
    const { user } = await betterAuthHelper.createUser();
    const cookie = await betterAuthHelper.signAsUser(user.id);

    const response = await getPublicSettings(cookie);

    expect(response.status).toBe(200);
    expect(response.body.legalLinks).toEqual(TEST_LEGAL_LINKS);
    expect(response.body.organizationCreationEnabled).toEqual(expect.any(Boolean));
  });
});

describe("InstanceSettingsController — verified email requirement for organization creation", () => {
  const SETTINGS_PATH = `${API_PATH}/instance-settings`;
  let app: INestApplication;
  let betterAuthHelper: BetterAuthHelper;
  let adminCookie: string;
  let userCookie: string;

  beforeAll(async () => {
    const testApp = await createAuthTestContext({
      imports: [EventEmitterModule.forRoot(), InstanceSettingsModule],
      withAuthGuard: true,
    });
    app = testApp.app;
    betterAuthHelper = testApp.betterAuthHelper;
    const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
    adminCookie = await betterAuthHelper.signAsUser(admin.id);
    const { user } = await betterAuthHelper.createUser();
    userCookie = await betterAuthHelper.signAsUser(user.id);
  });

  afterAll(async () => {
    await app.close();
  });

  function publicSettings(cookie?: string) {
    const pending = request(app.getHttpServer()).get(`${SETTINGS_PATH}/public`);
    return cookie ? pending.set("Cookie", cookie) : pending;
  }

  it("is off and not locked on a fresh instance", async () => {
    const response = await request(app.getHttpServer())
      .get(SETTINGS_PATH)
      .set("Cookie", adminCookie);

    expect(response.status).toBe(200);
    expect(response.body.organizationCreationRequiresVerifiedEmail).toEqual({ value: false });
  });

  it("tells signed-in users that it is off, and anonymous visitors nothing", async () => {
    const signedIn = await publicSettings(userCookie);
    const anonymous = await publicSettings();

    expect(signedIn.body.organizationCreationRequiresVerifiedEmail).toBe(false);
    expect(anonymous.status).toBe(200);
    expect(anonymous.body).not.toHaveProperty("organizationCreationRequiresVerifiedEmail");
  });

  it("refuses a user who is not an admin", async () => {
    const response = await request(app.getHttpServer())
      .patch(SETTINGS_PATH)
      .set("Cookie", userCookie)
      .send({ organizationCreationRequiresVerifiedEmail: true });

    expect(response.status).toBe(403);
    expect((await publicSettings(userCookie)).body.organizationCreationRequiresVerifiedEmail).toBe(
      false,
    );
  });

  it("rejects a value that is not a boolean", async () => {
    const response = await request(app.getHttpServer())
      .patch(SETTINGS_PATH)
      .set("Cookie", adminCookie)
      .send({ organizationCreationRequiresVerifiedEmail: "yes" });

    expect(response.status).toBe(400);
  });

  it("lets an admin turn it on, keeps the other settings, and tells signed-in users", async () => {
    const response = await request(app.getHttpServer())
      .patch(SETTINGS_PATH)
      .set("Cookie", adminCookie)
      .send({ organizationCreationRequiresVerifiedEmail: true });

    expect(response.status).toBe(200);
    expect(response.body.organizationCreationRequiresVerifiedEmail).toEqual({ value: true });
    expect(response.body.organizationCreationEnabled).toEqual({ value: true });
    expect(response.body.signupEnabled).toEqual({ value: true });

    const signedIn = await publicSettings(userCookie);
    expect(signedIn.body.organizationCreationRequiresVerifiedEmail).toBe(true);
    const anonymous = await publicSettings();
    expect(anonymous.body).not.toHaveProperty("organizationCreationRequiresVerifiedEmail");
  });
});

describe("InstanceSettingsController — Challenge Mode settings", () => {
  const SETTINGS_PATH = `${API_PATH}/instance-settings`;
  let app: INestApplication;
  let adminCookie: string;
  let userCookie: string;

  beforeAll(async () => {
    const testApp = await createAuthTestContext({
      imports: [EventEmitterModule.forRoot(), InstanceSettingsModule],
      withAuthGuard: true,
    });
    app = testApp.app;
    const { user: admin } = await testApp.betterAuthHelper.createUser({ role: UserRole.ADMIN });
    adminCookie = await testApp.betterAuthHelper.signAsUser(admin.id);
    const { user } = await testApp.betterAuthHelper.createUser();
    userCookie = await testApp.betterAuthHelper.signAsUser(user.id);
  });

  afterAll(async () => {
    await app.close();
  });

  function readSettings() {
    return request(app.getHttpServer()).get(SETTINGS_PATH).set("Cookie", adminCookie);
  }

  function changeSettings(body: Record<string, unknown>, cookie = adminCookie) {
    return request(app.getHttpServer()).patch(SETTINGS_PATH).set("Cookie", cookie).send(body);
  }

  it("is off and not locked on a fresh instance", async () => {
    const response = await readSettings();

    expect(response.status).toBe(200);
    expect(response.body.challengeModeEnabled).toEqual({ value: false });
  });

  it("refuses to switch Challenge Mode on for a user who is not an admin", async () => {
    const response = await changeSettings({ challengeModeEnabled: true }, userCookie);

    expect(response.status).toBe(403);
    expect((await readSettings()).body.challengeModeEnabled).toEqual({ value: false });
  });

  it("lets an admin switch Challenge Mode on and keeps it on", async () => {
    const response = await changeSettings({ challengeModeEnabled: true });

    expect(response.status).toBe(200);
    expect(response.body.challengeModeEnabled).toEqual({ value: true });
    expect((await readSettings()).body.challengeModeEnabled).toEqual({ value: true });
  });

  describe("who records", () => {
    const CONTROLLER = "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden, privacy@nordwerk.example";

    it("is not set on a fresh instance", async () => {
      expect((await readSettings()).body.challengeRecordingController).toEqual({ value: null });
    });

    it("stores the name and address an admin enters, without surrounding spaces", async () => {
      const response = await changeSettings({ challengeRecordingController: `  ${CONTROLLER} ` });

      expect(response.status).toBe(200);
      expect(response.body.challengeRecordingController).toEqual({ value: CONTROLLER });
      expect((await readSettings()).body.challengeRecordingController).toEqual({
        value: CONTROLLER,
      });
    });

    it("is cleared again by an admin", async () => {
      await changeSettings({ challengeRecordingController: CONTROLLER });

      const response = await changeSettings({ challengeRecordingController: null });

      expect(response.status).toBe(200);
      expect(response.body.challengeRecordingController).toEqual({ value: null });
    });

    it.each([
      ["empty", "   "],
      ["longer than 200 characters", "x".repeat(201)],
      ["more than one line", "Nordwerk GmbH\nHauptstr. 1"],
    ])("rejects a value that is %s", async (_case: string, value: string) => {
      const response = await changeSettings({ challengeRecordingController: value });

      expect(response.status).toBe(400);
    });

    it("accepts exactly 200 characters", async () => {
      const response = await changeSettings({ challengeRecordingController: "x".repeat(200) });

      expect(response.status).toBe(200);
    });
  });

  describe("privacy notice for recordings", () => {
    const NOTICE_URL = "https://nordwerk.example/datenschutz/usability-interviews";

    it("is not set on a fresh instance", async () => {
      expect((await readSettings()).body.challengePrivacyNoticeUrl).toEqual({ value: null });
    });

    it("stores the link an admin enters and clears it again", async () => {
      const stored = await changeSettings({ challengePrivacyNoticeUrl: NOTICE_URL });

      expect(stored.status).toBe(200);
      expect(stored.body.challengePrivacyNoticeUrl).toEqual({ value: NOTICE_URL });
      expect((await readSettings()).body.challengePrivacyNoticeUrl).toEqual({ value: NOTICE_URL });

      const cleared = await changeSettings({ challengePrivacyNoticeUrl: null });

      expect(cleared.status).toBe(200);
      expect(cleared.body.challengePrivacyNoticeUrl).toEqual({ value: null });
    });

    it.each([
      "nordwerk.example/datenschutz",
      "ftp://nordwerk.example/notice",
      "javascript:alert(1)",
    ])("rejects %p, which is not an http(s) link", async (value: string) => {
      const response = await changeSettings({ challengePrivacyNoticeUrl: value });

      expect(response.status).toBe(400);
    });
  });

  describe("how long recordings are kept", () => {
    it("is 90 days on a fresh instance", async () => {
      expect((await readSettings()).body.challengeReplayRetentionDays).toEqual({ value: 90 });
    });

    it.each([1, 30, 365])("stores %p days an admin enters", async (days: number) => {
      const response = await changeSettings({ challengeReplayRetentionDays: days });

      expect(response.status).toBe(200);
      expect(response.body.challengeReplayRetentionDays).toEqual({ value: days });
      expect((await readSettings()).body.challengeReplayRetentionDays).toEqual({ value: days });
    });

    it.each([
      ["no days", 0],
      ["more than a year", 366],
      ["part of a day", 1.5],
      ["a text", "90"],
      ["nothing", null],
    ])("rejects %s", async (_case: string, value: unknown) => {
      await changeSettings({ challengeReplayRetentionDays: 30 });

      const response = await changeSettings({ challengeReplayRetentionDays: value });

      expect(response.status).toBe(400);
      expect((await readSettings()).body.challengeReplayRetentionDays).toEqual({ value: 30 });
    });
  });
});
