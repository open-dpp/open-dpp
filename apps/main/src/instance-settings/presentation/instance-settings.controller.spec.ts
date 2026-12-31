// Must stay the first import: it links the legal documents before the env is validated.
import "../../../test/legal-links.test-env";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { INestApplication } from "@nestjs/common";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { EnvService } from "@open-dpp/env";
import request from "supertest";
import { TEST_LEGAL_LINKS } from "../../../test/legal-links.test-env";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import {
  API_PATH,
  createAuthTestContext,
} from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { InstanceSettingsService } from "../application/services/instance-settings.service";
import { InstanceSettings } from "../domain/instance-settings";
import { InstanceSettingsModule } from "../instance-settings.module";
import { InstanceSettingsController } from "./instance-settings.controller";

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

describe("InstanceSettingsController — mailEnabled", () => {
  const settings = InstanceSettings.create().withEnvOverrides({ mailEnabled: false });
  const controller = new InstanceSettingsController(
    { getSettings: vi.fn(async () => settings) } as unknown as InstanceSettingsService,
    { get: () => "https://dpp.example.com" } as unknown as EnvService,
  );

  it("does not tell anonymous callers whether mail is enabled", async () => {
    const dto = await controller.getPublicSettings(UserRole.ANONYMOUS);

    expect(dto).not.toHaveProperty("mailEnabled");
    expect(dto).not.toHaveProperty("organizationCreationEnabled");
  });

  it("includes the mailEnabled setting with its lock state for admins", async () => {
    const dto = await controller.getSettings();

    expect(dto.mailEnabled).toEqual({ value: false, locked: true });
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
