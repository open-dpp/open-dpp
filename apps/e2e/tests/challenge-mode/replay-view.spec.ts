import { type BrowserContext, expect, type Response, test } from "@playwright/test";
import { ApiBase, EnvConfig } from "../config";
import { newAnonymousContext } from "../helpers/anonymous";
import {
  expectChallengeCanStart,
  issueAccessCodeWithId,
  signInAdminIn,
  startOnboardingIn,
} from "../helpers/challenge-mode";

const ONBOARDING_TASKS = ["own-access", "email-proof", "organization"];

function isStoredBatch(response: Response) {
  return (
    response.request().method() === "POST" &&
    new URL(response.url()).pathname.endsWith("/challenge-mode/sessions/current/replay-batches") &&
    response.status() === 204
  );
}

// Onboarding only, as in start.spec.ts: First Passport downloads the official Templates from
// GitHub. The Participant and the admin each get a cookie-less context of their own: starting
// signs out whoever is signed in.
test.describe("Challenge Replay view", () => {
  const contexts: BrowserContext[] = [];

  test.afterEach(async () => {
    await Promise.all(contexts.map((context) => context.close()));
    contexts.length = 0;
  });

  test("plays a Replay of two tabs on one timeline with its Task sections", async ({ browser }) => {
    await expectChallengeCanStart("onboarding");
    const accessCode = await issueAccessCodeWithId("onboarding");
    const participant = await newAnonymousContext(browser);
    contexts.push(participant);
    const first = await participant.newPage();
    const firstBatch = first.waitForResponse(isStoredBatch);
    await startOnboardingIn(first, accessCode.code);
    await firstBatch;
    const second = await participant.newPage();
    const secondBatch = second.waitForResponse(isStoredBatch);
    await second.goto(`${EnvConfig.OPEN_DPP_URL}/signup`);
    await secondBatch;
    // a few seconds of activity in the second tab, stored with its next batch (one every 5 s), so
    // its segment lasts long enough to be played rather than stepped over
    const secondActivity = second.waitForResponse(isStoredBatch, { timeout: 15_000 });
    await second.mouse.move(40, 40);
    await second.mouse.move(400, 300, { steps: 30 });
    await secondActivity;
    // giving up every Task ends the session, and each Task leaves a section
    for (const taskId of ONBOARDING_TASKS) {
      const giveUp = await participant.request.post(
        `${ApiBase}/challenge-mode/sessions/current/tasks/${taskId}/give-up`,
      );
      expect(giveUp.status()).toBe(200);
    }

    const admin = await newAnonymousContext(browser);
    contexts.push(admin);
    await signInAdminIn(admin);
    const page = await admin.newPage();
    await page.goto(`${EnvConfig.OPEN_DPP_URL}/admin/challenge-mode`);
    const row = page
      .getByTestId("access-code-row")
      .filter({ hasText: `${accessCode.code.slice(0, 4)}-····` });
    await expect(row.getByText("Used", { exact: true })).toBeVisible();
    await expect(row.getByTestId("session-task-icon")).toHaveCount(3);

    await row.getByTestId("watch-replay").click();

    await expect(page).toHaveURL(/\/admin\/challenge-mode\?replay=[^&]+$/);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("replay-lane")).toHaveText(["Tab 1", "Tab 2"]);
    await expect(dialog.getByTestId("task-section")).toHaveCount(3);
    await expect(dialog.getByTestId("session-outcome")).toHaveCount(3);
    // the first picture: the sign-in page the start landed on, rebuilt in rrweb's sandbox
    const replay = dialog.getByTestId("replay-stage").frameLocator("iframe");
    await expect(dialog.getByTestId("replay-tab-badge")).toHaveText("Tab 1");
    await expect(replay.getByRole("button", { name: /sign in/i })).toBeVisible();

    // playing on, the second tab takes over once it starts recording: the sign-up page
    await dialog.getByTestId("replay-play").click();
    await expect(dialog.getByTestId("replay-tab-badge")).toHaveText("Tab 2", { timeout: 20_000 });
    await expect(replay.locator('input[name="given-name"]')).toBeAttached();

    // the address opens the dialog again
    await page.reload();
    await expect(page.getByRole("dialog").getByTestId("replay-lane")).toHaveCount(2);
  });
});
