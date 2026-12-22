import { type BrowserContext, expect, type Page, type Response, test } from "@playwright/test";
import { newAnonymousContext } from "../helpers/anonymous";
import {
  expectChallengeCanStart,
  issueAccessCode,
  startOnboardingIn,
} from "../helpers/challenge-mode";

const DAY_MS = 24 * 60 * 60 * 1000;
const CURRENT_SESSION_PATH = "/challenge-mode/sessions/current";

function isAnswerTo(method: string, pathEnd: string) {
  return (response: Response) =>
    response.request().method() === method && new URL(response.url()).pathname.endsWith(pathEnd);
}

/** Within the few seconds a tick of the dock and the round trips may take. */
const AGREEMENT_MS = 5_000;

/**
 * How far the time the dock's Simulated Clock shows runs ahead of the browser's real time. The dock
 * ticks once a second, so this is up to a second short.
 */
async function shownOffsetIn(page: Page) {
  const datetime = await page
    .getByTestId("challenge-dock-clock")
    .locator("time")
    .getAttribute("datetime");
  const browserNow = await page.evaluate(() => Date.now());
  return new Date(datetime ?? "").getTime() - browserNow;
}

// Onboarding only, as in start.spec.ts: First Passport downloads the official Templates from
// GitHub. A cookie-less context of its own: starting signs out whoever is signed in.
test.describe("Challenge dock", () => {
  let context: BrowserContext | undefined;

  test.afterEach(async () => {
    await context?.close();
    context = undefined;
  });

  test("moves the Simulated Clock by a day, and both sides still agree after a reload", async ({
    browser,
  }) => {
    await expectChallengeCanStart("onboarding");
    const accessCode = await issueAccessCode("onboarding");
    context = await newAnonymousContext(browser);
    const page = await context.newPage();
    await startOnboardingIn(page, accessCode);

    // the sheet opens by itself at the start, with the clock in it
    const clock = page.getByTestId("challenge-dock-clock");
    await expect(clock).toBeVisible();
    const moved = page.waitForResponse(isAnswerTo("POST", `${CURRENT_SESSION_PATH}/clock-moves`));
    await clock.getByRole("button", { name: "+1 day" }).click();
    expect((await (await moved).json()).clockOffsetMs).toBe(DAY_MS);
    await expect
      .poll(async () => Math.abs((await shownOffsetIn(page)) - DAY_MS))
      .toBeLessThan(AGREEMENT_MS);

    const polled = page.waitForResponse(isAnswerTo("GET", CURRENT_SESSION_PATH));
    await page.reload();
    const backendOffset: number = (await (await polled).json()).clockOffsetMs;
    await expect(clock).toBeVisible();

    expect(backendOffset).toBe(DAY_MS);
    expect(Math.abs((await shownOffsetIn(page)) - backendOffset)).toBeLessThan(AGREEMENT_MS);
  });
});
