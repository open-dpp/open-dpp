import { type BrowserContext, expect, test } from "@playwright/test";
import { EnvConfig } from "../config";
import { newAnonymousContext } from "../helpers/anonymous";
import {
  CHALLENGE_COOKIE,
  expectChallengeCanStart,
  issueAccessCode,
} from "../helpers/challenge-mode";

// Only Onboarding starts here: First Passport downloads the official Templates from GitHub, whose
// API allows 60 requests an hour per IP, which a CI runner shares. Every test opens its own
// cookie-less context: starting signs out whoever is signed in, here the shared setup user.
test.describe("Challenge start page", () => {
  let context: BrowserContext | undefined;

  test.afterEach(async () => {
    await context?.close();
    context = undefined;
  });

  test("starts an Onboarding session from its link and lands on the sign-in page", async ({
    browser,
  }) => {
    await expectChallengeCanStart("onboarding");
    const accessCode = await issueAccessCode("onboarding");
    context = await newAnonymousContext(browser);
    const page = await context.newPage();

    await page.goto(`${EnvConfig.OPEN_DPP_URL}/challenge/onboarding`);
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Getting started");
    await page.getByLabel("Your name").fill("E2E Participant");
    // typed the way a Participant might: lower case, with a space instead of the hyphen
    await page.getByLabel("Access code").fill(accessCode.toLowerCase().replace("-", " "));
    await expect(page.getByLabel("Access code")).toHaveValue(accessCode);
    await page.locator("#challenge-consent").check();
    await page.getByRole("button", { name: "Start session" }).click();

    await page.waitForURL((url) => url.pathname === "/signin", { timeout: 30_000 });
    const cookies = await context.cookies();
    expect(cookies.map((cookie) => cookie.name)).toContain(CHALLENGE_COOKIE);
  });

  test("says that a link to an unknown Challenge leads to no session", async ({ browser }) => {
    context = await newAnonymousContext(browser);
    const page = await context.newPage();

    await page.goto(`${EnvConfig.OPEN_DPP_URL}/challenge/no-such-challenge`);
    await page.getByRole("button", { name: "English" }).click();

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "This link doesn't lead to a session",
    );
    await expect(
      page.getByText("/challenge/onboarding and /challenge/first-passport"),
    ).toBeVisible();
  });
});
