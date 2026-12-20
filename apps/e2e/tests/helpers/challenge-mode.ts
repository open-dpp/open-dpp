import type { Page } from "@playwright/test";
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
 * Issues a one-time Access Code for one Challenge as the instance admin seeded from
 * OPEN_DPP_AUTH_ADMIN_USERNAME / _PASSWORD, in a request context of its own, so no test's
 * session changes.
 */
export async function issueAccessCode(challengeId: string): Promise<string> {
  const email = EnvConfig.OPEN_DPP_AUTH_ADMIN_USERNAME;
  const password = EnvConfig.OPEN_DPP_AUTH_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "Issuing an Access Code needs the seeded instance admin: set OPEN_DPP_AUTH_ADMIN_USERNAME and OPEN_DPP_AUTH_ADMIN_PASSWORD.",
    );
  }
  const admin = await newAnonymousRequestContext();
  try {
    // Better Auth refuses a sign-in without an Origin; browsers always send it.
    const headers = { Origin: EnvConfig.OPEN_DPP_URL };
    const signIn = await admin.post(`${AuthBase}/sign-in/email`, {
      headers,
      data: { email, password },
    });
    if (!signIn.ok()) {
      throw new Error(`Admin sign-in failed (${signIn.status()}): ${await signIn.text()}`);
    }
    const issued = await admin.post(`${ApiBase}/challenge-mode/access-codes`, {
      headers,
      data: { challengeId },
    });
    if (!issued.ok()) {
      throw new Error(`Issuing an Access Code failed (${issued.status()}): ${await issued.text()}`);
    }
    return (await issued.json()).code;
  } finally {
    await admin.dispose();
  }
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
