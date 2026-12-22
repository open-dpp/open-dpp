import { type BrowserContext, expect, type Page, type Response, test } from "@playwright/test";
import { EnvConfig } from "../config";
import { SignupPage } from "../guest-access/signup.page";
import { newAnonymousContext } from "../helpers/anonymous";
import {
  adminReplayReader,
  expectChallengeCanStart,
  issueAccessCodeWithId,
  type ReplaySegmentWithEvents,
  startOnboardingIn,
} from "../helpers/challenge-mode";
import { DEFAULT_PASSWORD } from "../helpers/disposable-user";

/** rrweb's event types and its source of an input event (`EventType`, `IncrementalSource`). */
const META = 4;
const FULL_SNAPSHOT = 2;
const INCREMENTAL = 3;
const INPUT_SOURCE = 5;

function isStoredBatch(response: Response) {
  return (
    response.request().method() === "POST" &&
    new URL(response.url()).pathname.endsWith("/challenge-mode/sessions/current/replay-batches") &&
    response.status() === 204
  );
}

/** Whether a segment holds an input event of `length` masked characters. */
function typedMasked({ events }: ReplaySegmentWithEvents, length: number): boolean {
  const masked = "*".repeat(length);
  return events.some(
    ({ type, data }) =>
      type === INCREMENTAL && data?.source === INPUT_SOURCE && data?.text === masked,
  );
}

function lastEventAt({ events }: ReplaySegmentWithEvents): number {
  return events.reduce((latest, { timestamp }) => Math.max(latest, timestamp), 0);
}

/** Folds the dock's sheet away: it opens by itself and covers the bottom of the page. */
async function foldDock(page: Page) {
  await expect(page.getByTestId("challenge-dock")).toBeVisible();
  if (await page.getByTestId("challenge-dock-sheet").isVisible()) {
    await page.getByTestId("challenge-dock-toggle").click();
  }
  await expect(page.getByTestId("challenge-dock-sheet")).toBeHidden();
}

/**
 * The browser's time once the page shows `text`, after a mouse move that the recorder sends with
 * the next batch: a segment that reaches this time holds what the page showed.
 */
async function shownAt(page: Page, text: string): Promise<number> {
  await expect(page.getByText(text).first()).toBeVisible();
  const at = await page.evaluate(() => Date.now());
  await page.mouse.move(40, 40);
  await page.mouse.move(200, 160, { steps: 5 });
  return at;
}

// Onboarding only, as in start.spec.ts: First Passport downloads the official Templates from
// GitHub. A cookie-less context of its own: starting signs out whoever is signed in.
test.describe("Challenge recorder", () => {
  let context: BrowserContext | undefined;

  test.afterEach(async () => {
    await context?.close();
    context = undefined;
  });

  test("records every tab in segments of its own, masking what the Participant types and who they are", async ({
    browser,
  }) => {
    await expectChallengeCanStart("onboarding");
    const accessCode = await issueAccessCodeWithId("onboarding");
    context = await newAnonymousContext(browser);
    const first = await context.newPage();
    const firstSnapshot = first.waitForResponse(isStoredBatch);
    await startOnboardingIn(first, accessCode.code);
    await firstSnapshot;

    // signing up is a page load of its own, so a second segment of the first tab
    const token = `${Date.now()}`;
    const firstName = `Quokka${token}`;
    const email = `replay-${token}@example.com`;
    const signup = new SignupPage(first);
    await signup.goto(`${EnvConfig.OPEN_DPP_URL}/signup`);
    await foldDock(first);
    await signup.emailInput().fill(email);
    await signup.signUp(firstName, `Lindqvist${token}`, DEFAULT_PASSWORD);
    // signed in at once, with the name in the top bar
    await first.waitForURL((url) => url.pathname === "/organizations/create");
    const firstShownAt = await shownAt(first, "Create a new organization.");

    // the profile shows the name and the address
    const second = await context.newPage();
    await second.goto(`${EnvConfig.OPEN_DPP_URL}/profile`);
    const secondShownAt = await shownAt(second, email);

    const replays = await adminReplayReader();
    try {
      // in the order they started: sign-in and sign-up in the first tab, the profile in the second
      const shown = ([, signupSegment, profileSegment]: ReplaySegmentWithEvents[]) =>
        signupSegment !== undefined &&
        profileSegment !== undefined &&
        lastEventAt(signupSegment) >= firstShownAt &&
        lastEventAt(profileSegment) >= secondShownAt;
      // a batch goes every 5 seconds
      await expect
        .poll(async () => shown(await replays.segmentsOf(accessCode.id)), { timeout: 30_000 })
        .toBe(true);
      const segments = await replays.segmentsOf(accessCode.id);

      const [signinSegment, signupSegment, profileSegment] = segments;
      expect(segments).toHaveLength(3);
      expect(signupSegment.tabId).toBe(signinSegment.tabId);
      expect(profileSegment.tabId).not.toBe(signinSegment.tabId);
      for (const { events } of segments) {
        expect(events.slice(0, 2).map(({ type }) => type)).toEqual([META, FULL_SNAPSHOT]);
      }
      expect(typedMasked(signupSegment, email.length)).toBe(true);
      // the name and the address were typed into the first tab and shown in the second
      expect(JSON.stringify(segments)).not.toContain(token);
    } finally {
      await replays.dispose();
    }
  });
});
