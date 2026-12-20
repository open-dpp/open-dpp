import { type Browser, type BrowserContext, expect, test } from "@playwright/test";
import { EnvConfig } from "../config";
import { newAnonymousContext } from "../helpers/anonymous";
import {
  expectChallengeCanStart,
  issueAccessCode,
  startOnboardingIn,
} from "../helpers/challenge-mode";

// Onboarding only, as in start.spec.ts: First Passport downloads the official Templates from
// GitHub. Every browser is a cookie-less context of its own: starting signs out whoever is signed in.
test.describe("Challenge withdrawal page", () => {
  const contexts: BrowserContext[] = [];

  async function newBrowser(browser: Browser) {
    const context = await newAnonymousContext(browser);
    contexts.push(context);
    return context.newPage();
  }

  test.afterEach(async () => {
    await Promise.all(contexts.splice(0).map((context) => context.close()));
  });

  test("deletes the recording of a session from another browser with its Access Code", async ({
    browser,
  }) => {
    await expectChallengeCanStart("onboarding");
    const accessCode = await issueAccessCode("onboarding");
    await startOnboardingIn(await newBrowser(browser), accessCode);

    const elsewhere = await newBrowser(browser);
    await elsewhere.goto(`${EnvConfig.OPEN_DPP_URL}/challenge/withdraw`);
    await elsewhere.getByRole("button", { name: "English" }).click();
    await expect(elsewhere.getByRole("heading", { level: 1 })).toHaveText("Delete your recording");
    await elsewhere.getByLabel("Access code").fill(accessCode.toLowerCase());
    await elsewhere.getByRole("button", { name: "Delete recording" }).click();

    await expect(elsewhere.getByRole("status")).toHaveText("Your recording has been deleted.");

    await elsewhere.reload();
    await elsewhere.getByLabel("Access code").fill(accessCode);
    await elsewhere.getByRole("button", { name: "Delete recording" }).click();
    await expect(elsewhere.getByRole("status")).toHaveText(
      "There is no recording for this code any more.",
    );
  });
});
