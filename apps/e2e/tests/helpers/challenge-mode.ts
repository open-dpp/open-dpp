import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";
import { ApiBase, AuthBase, EnvConfig } from "../config";
import { newAnonymousRequestContext } from "./anonymous";

/** The Challenge cookie the start sets, the Participant's only credential for Challenge actions. */
export const CHALLENGE_COOKIE = "open_dpp_challenge";

/**
 * Fails with what to set when the instance can't start the Challenge, instead of letting a test
 * time out on a page without a form.
 */
export async function expectChallengeCanStart(challengeId: string): Promise<void> {
  const anonymous = await newAnonymousRequestContext();
  try {
    const res = await anonymous.get(
      `${ApiBase}/challenge-mode/challenges/${challengeId}/availability`,
    );
    const body = await res.json();
    if (!res.ok() || !body.availability?.available) {
      throw new Error(
        `Challenge "${challengeId}" can't start (${res.status()}, ${JSON.stringify(body.availability)}). ` +
          "Set OPEN_DPP_INSTANCE_CHALLENGE_MODE_ENABLED=true, OPEN_DPP_INSTANCE_CHALLENGE_RECORDING_CONTROLLER " +
          "and OPEN_DPP_INSTANCE_CHALLENGE_PRIVACY_NOTICE_URL for the backend.",
      );
    }
  } finally {
    await anonymous.dispose();
  }
}

/**
 * A request context signed in as the instance admin seeded from OPEN_DPP_AUTH_ADMIN_USERNAME /
 * _PASSWORD, of its own, so no test's session changes. Dispose it after use.
 */
async function signedInAdmin(): Promise<APIRequestContext> {
  const admin = await newAnonymousRequestContext();
  try {
    await signInAsAdmin(admin);
  } catch (error) {
    await admin.dispose();
    throw error;
  }
  return admin;
}

async function signInAsAdmin(request: APIRequestContext): Promise<void> {
  const email = EnvConfig.OPEN_DPP_AUTH_ADMIN_USERNAME;
  const password = EnvConfig.OPEN_DPP_AUTH_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "Challenge Mode's admin calls need the seeded instance admin: set OPEN_DPP_AUTH_ADMIN_USERNAME and OPEN_DPP_AUTH_ADMIN_PASSWORD.",
    );
  }
  // Better Auth refuses a sign-in without an Origin; browsers always send it.
  const signIn = await request.post(`${AuthBase}/sign-in/email`, {
    data: { email, password },
    headers: { Origin: EnvConfig.OPEN_DPP_URL },
  });
  if (!signIn.ok()) {
    throw new Error(`Admin sign-in failed (${signIn.status()}): ${await signIn.text()}`);
  }
}

/**
 * Signs the seeded instance admin in within a browser context of its own, so its pages open the
 * admin area. Make the context with `newAnonymousContext`.
 */
export async function signInAdminIn(context: BrowserContext): Promise<void> {
  await signInAsAdmin(context.request);
}

/** A one-time Access Code for one Challenge, and the id the admin page lists it under. */
export async function issueAccessCodeWithId(
  challengeId: string,
): Promise<{ code: string; id: string }> {
  const admin = await signedInAdmin();
  try {
    const issued = await admin.post(`${ApiBase}/challenge-mode/access-codes`, {
      data: { challengeId },
    });
    if (!issued.ok()) {
      throw new Error(`Issuing an Access Code failed (${issued.status()}): ${await issued.text()}`);
    }
    const { code, id } = await issued.json();
    return { code, id };
  } finally {
    await admin.dispose();
  }
}

/** Issues a one-time Access Code for one Challenge as the seeded instance admin. */
export async function issueAccessCode(challengeId: string): Promise<string> {
  return (await issueAccessCodeWithId(challengeId)).code;
}

/** One segment of a Replay as an instance admin reads it, with its events. */
export interface ReplaySegmentWithEvents {
  id: string;
  tabId: string;
  events: { type: number; timestamp: number; data?: Record<string, unknown> }[];
}

/**
 * Reads Replays as the seeded instance admin, signed in once for every read. Dispose it after use.
 */
export async function adminReplayReader() {
  const admin = await signedInAdmin();
  const getJson = async (path: string) => {
    const res = await admin.get(`${ApiBase}${path}`);
    if (!res.ok()) {
      throw new Error(`GET ${path} failed (${res.status()}): ${await res.text()}`);
    }
    return res.json();
  };
  return {
    /** The Replay of the Challenge Session the Access Code started: its segments, with events. */
    async segmentsOf(accessCodeId: string): Promise<ReplaySegmentWithEvents[]> {
      const codes: { id: string; challengeSession: { id: string } | null }[] = await getJson(
        "/challenge-mode/access-codes",
      );
      const sessionId = codes.find((code) => code.id === accessCodeId)?.challengeSession?.id;
      if (!sessionId) {
        throw new Error(`Access Code ${accessCodeId} has started no Challenge Session`);
      }
      const replay: { segments: { id: string; tabId: string }[] } = await getJson(
        `/challenge-mode/sessions/${sessionId}/replay`,
      );
      return Promise.all(
        replay.segments.map(async ({ id, tabId }) => ({
          id,
          tabId,
          events: await getJson(
            `/challenge-mode/sessions/${sessionId}/replay/segments/${id}/events`,
          ),
        })),
      );
    },
    dispose: () => admin.dispose(),
  };
}

/**
 * Starts an Onboarding session through its start page, in English, and waits for the sign-in page
 * it lands on. The page's browser then holds the Challenge cookie.
 */
export async function startOnboardingIn(page: Page, accessCode: string): Promise<void> {
  await page.goto(`${EnvConfig.OPEN_DPP_URL}/challenge/onboarding`);
  await page.getByRole("button", { name: "English" }).click();
  await page.getByLabel("Your name").fill("E2E Participant");
  await page.getByLabel("Access code").fill(accessCode);
  await page.locator("#challenge-consent").check();
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL((url) => url.pathname === "/signin", { timeout: 30_000 });
}
