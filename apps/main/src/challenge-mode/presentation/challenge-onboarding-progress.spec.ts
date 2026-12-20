import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { AUTH_BASE_PATH } from "../../identity/auth/auth-base-path";
import { API_PATH } from "../../identity/auth/infrastructure/oauth-provider/auth.test.context";
import { UsersService } from "../../identity/users/application/services/users.service";
import {
  BACKGROUND_WORK,
  browserCookies,
  FakeOfficialTemplates,
  setCookiesOf,
} from "./challenge-mode.test-helpers";
import {
  CHALLENGE_MODE_ON,
  createParticipantTestApp,
  type ParticipantTestApp,
} from "./challenge-participant.test-helpers";

const SIGN_UP_PATH = `${AUTH_BASE_PATH}/sign-up/email`;
const ORGANIZATIONS_PATH = `${API_PATH}/organizations`;

describe("A Participant's Tasks in Getting started", () => {
  let harness: ParticipantTestApp;
  let emailCount = 0;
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

  /** Signs up as the sign-up page does, in the browser that holds `cookie`. */
  async function signUp(cookie: string) {
    emailCount += 1;
    const email = `participant-${Date.now()}-${emailCount}@nordrad.example`;
    const response = await harness.server().post(SIGN_UP_PATH).set("Cookie", cookie).send({
      email,
      password: "a-long-enough-password-1",
      firstName: "Mara",
      lastName: "Lind",
      name: "Mara Lind",
      termsAccepted: true,
    });
    expect(response.status).toBe(200);
    return { email, cookie: browserCookies(setCookiesOf(response), cookie) };
  }

  /** As the link in the verification email does. */
  async function verifyEmail(email: string) {
    await harness.moduleRef.get(UsersService, { strict: false }).setUserEmailVerified(email, true);
  }

  async function createOrganization(cookie: string) {
    const response = await harness
      .server()
      .post(ORGANIZATIONS_PATH)
      .set("Cookie", cookie)
      .send({ name: "Nordrad Mobility" });
    expect(response.status).toBe(201);
  }

  it("completes Task 1 once the Participant has signed up in this browser", async () => {
    const { cookie } = await harness.startIn("onboarding");
    expect((await harness.poll(cookie)).tasks[0]).toMatchObject({ state: "active" });

    await signUp(cookie);

    expect((await harness.poll(cookie)).tasks[0]).toMatchObject({
      id: "own-access",
      state: "awaiting-rating",
    });
  });

  it("completes Task 2 once the email address is verified, and not before", async () => {
    const { cookie: started } = await harness.startIn("onboarding");
    const { email, cookie } = await signUp(started);
    await harness.poll(cookie);
    await harness.rate(cookie, "own-access", { outcome: "skipped" });
    expect((await harness.poll(cookie)).tasks[1]).toMatchObject({ state: "active" });

    await verifyEmail(email);

    expect((await harness.poll(cookie)).tasks[1]).toMatchObject({
      id: "email-proof",
      state: "awaiting-rating",
    });
  });

  it("completes Task 3 once the Participant's Organization exists, and ends the session after its rating", async () => {
    const { cookie: started } = await harness.startIn("onboarding");
    const { email, cookie } = await signUp(started);
    await harness.poll(cookie);
    await harness.rate(cookie, "own-access", { outcome: "skipped" });
    await verifyEmail(email);
    await harness.poll(cookie);
    await harness.rate(cookie, "email-proof", { outcome: "skipped" });

    await createOrganization(cookie);
    await vi.waitFor(async () => {
      expect((await harness.poll(cookie)).tasks[2]).toMatchObject({
        id: "organization",
        state: "awaiting-rating",
      });
    }, BACKGROUND_WORK);
    const response = await harness.rate(cookie, "organization", { outcome: "sent", score: 3 });

    expect(response.body).toMatchObject({
      finished: true,
      end: { reason: "finished" },
    });
  });

  it("leaves Task 2 to giving up when no User was bound", async () => {
    const { cookie } = await harness.startIn("onboarding");
    await harness.giveUp(cookie, "own-access");

    expect((await harness.poll(cookie)).tasks[1]).toMatchObject({
      id: "email-proof",
      state: "active",
    });
  });
});
