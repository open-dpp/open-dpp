import { v4 as uuidv4 } from "uuid";
import { EnvConfig } from "../config";
import { expect, test } from "../fixtures";
import { MailpitClient } from "../helpers/mailpit";

// The query makes the way back recognizable: only the mail sent from this page leads here, the
// sign-up mail leads to "/".
const CREATE_ORGANIZATION = `${EnvConfig.OPEN_DPP_URL}/organizations/create?hideInvitations=true`;
const VERIFICATION_SUBJECT = "Verify E-Mail address";

// The requirement is an instance setting, and every other spec creates organizations on the same
// instance, so it is switched on for this page alone by rewriting the public settings. That the
// server refuses an unverified user is covered by the backend's organizations.controller.spec.ts.
test("a user with an unverified email verifies it from the create-organization page and creates an organization", async ({
  makeDisposableUser,
  mailpit,
}) => {
  const { page, user } = await makeDisposableUser({ verified: false });
  const signUpMail = await mailpit.waitForMessage({
    to: user.email,
    subjectContains: VERIFICATION_SUBJECT,
  });
  await page.route("**/instance-settings/public", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), organizationCreationRequiresVerifiedEmail: true },
    });
  });

  await page.goto(CREATE_ORGANIZATION);

  await expect(page.getByTestId("verify-email-first")).toContainText(user.email);
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveCount(0);

  await page.getByRole("button", { name: "Verifizierungs-E-Mail erneut senden" }).click();
  let resentMailId = "";
  await expect
    .poll(
      async () => {
        const mails = await mailpit.search(`to:${user.email}`);
        resentMailId =
          mails.find(
            (mail) => mail.Subject.includes(VERIFICATION_SUBJECT) && mail.ID !== signUpMail.ID,
          )?.ID ?? "";
        return resentMailId;
      },
      { timeout: 20000 },
    )
    .not.toBe("");
  await page.goto(MailpitClient.getVerifyLink(await mailpit.getMessageById(resentMailId)));

  // Back on the page, still signed in, and now with the form
  await expect(page).toHaveURL(CREATE_ORGANIZATION);
  await expect(page.getByTestId("verify-email-first")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Name" }).fill(`Verified-${uuidv4()}`);
  await page.getByRole("button", { name: "Erstellen" }).click();
  // The navigation of the new organization, not the URL: the Vite dev server may reload the page
  // on the way to the passport list while it optimizes dependencies it sees for the first time.
  await expect(page.getByRole("link", { name: "Passvorlagen", exact: true })).toBeVisible();
});
