import { Page } from "@playwright/test";
import { expect } from "../fixtures";

/** The "Danger zone" of the profile and of the guest profile, where users delete their account. */
export class DeleteAccountCard {
  constructor(public readonly page: Page) {}

  async deleteAccountWith(password: string) {
    await this.page.getByTestId("delete-account-open").click();
    await this.page.getByTestId("delete-account-password").fill(password);
    await this.page.getByTestId("delete-account-submit").click();
  }

  /** The sign-in page is loaded as a new page and tells the user that the account is gone. */
  async expectAccountDeleted() {
    await this.page.waitForURL((url) => url.pathname.endsWith("/signin"), { timeout: 15000 });
    await expect(this.page.getByText("Dein Konto wurde gelöscht")).toBeVisible();
  }
}
