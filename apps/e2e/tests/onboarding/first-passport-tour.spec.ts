import type { Page } from "@playwright/test";
import { EnvConfig } from "../config";
import { expect, test } from "../fixtures";
import { signInViaUi } from "../helpers/disposable-user";
import { newAnonymousContext } from "../helpers/anonymous";

const startModal = (page: Page) => page.getByTestId("first-passport-tour-start");
const card = (page: Page) => page.locator(".tour-card");

async function expectStation(page: Page, title: string | RegExp) {
  await expect(card(page).locator(".driver-popover-title")).toHaveText(title, { timeout: 15_000 });
}

const next = (page: Page) => card(page).getByRole("button", { name: "Weiter" }).click();

async function createOrganization(page: Page) {
  await page.goto(`${EnvConfig.OPEN_DPP_URL}/organizations/create`);
  await page.getByRole("textbox", { name: "Name" }).fill("Tour organization");
  await page.getByRole("button", { name: "Erstellen" }).click();
}

const passportRows = (page: Page) => page.locator("[data-document-id]");

test("a new user creates a sample passport and deletes it again, and is not asked a second time", async ({
  makeDisposableUser,
  browser,
}) => {
  const { page, user } = await makeDisposableUser({ withTour: true });
  await createOrganization(page);

  await startModal(page).getByTestId("first-passport-tour-confirm").click();

  await expectStation(page, "Am Anfang steht die Vorlage");
  // only the highlighted control can be used
  const passportsLink = page.getByRole("link", { name: "Produktpässe", exact: true });
  await expect(passportsLink.click({ timeout: 1_000 })).rejects.toThrow();
  await page.getByRole("link", { name: "Passvorlagen", exact: true }).click();

  const template = card(page).locator(".driver-popover-title");
  await expect(card(page)).toContainText("Das ist eine Vorlage", { timeout: 15_000 });
  const templateName = (await template.textContent())!;
  await expect(page.locator("tr.driver-active-element")).toContainText(templateName);
  await next(page);

  await expectStation(page, "Weiter zu den Produktpässen");
  await passportsLink.click();
  await expectStation(page, "Einen Produktpass hinzufügen");
  await page.getByRole("button", { name: "Hinzufügen" }).click();

  // Escape closes the dialog and leads back to the button
  await expectStation(page, "Eine Vorlage auswählen");
  await page.keyboard.press("Escape");
  await expectStation(page, "Einen Produktpass hinzufügen");
  await page.getByRole("button", { name: "Hinzufügen" }).click();

  await expectStation(page, "Eine Vorlage auswählen");
  const templateSelect = page.getByRole("dialog").getByRole("combobox");
  // the first Escape closes the options, the second one the dialog
  await templateSelect.click();
  await expect(page.getByRole("option").first()).toBeVisible();
  // disabled, and deaf to keys, while it loads
  await expect(templateSelect).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expectStation(page, "Eine Vorlage auswählen");
  await page.keyboard.press("Escape");
  await expectStation(page, "Einen Produktpass hinzufügen");
  await page.getByRole("button", { name: "Hinzufügen" }).click();

  await expectStation(page, "Eine Vorlage auswählen");
  await templateSelect.click();
  await page.getByRole("option", { name: templateName }).first().click();
  await expectStation(page, "Den Produktpass erstellen");
  await page.getByRole("button", { name: "Erstellen", exact: true }).click();

  await expectStation(page, "Ihr Produktpass ist fertig");
  await next(page);
  await expectStation(page, "So sieht ihn Ihre Kundschaft");
  await next(page);
  await expectStation(page, "Das Beispiel löschen");
  await page.locator('[data-tour="delete-document"]').click();
  await expectStation(page, "Das Löschen bestätigen");
  await page.locator(".p-confirmdialog-accept-button").click();

  await expectStation(page, "Jetzt kennen Sie den Weg");
  await expect(passportRows(page)).toHaveCount(0);
  await card(page).getByRole("button", { name: "Fertig" }).click();
  await expect(card(page)).toHaveCount(0);

  const otherBrowser = await newAnonymousContext(browser);
  try {
    const otherPage = await otherBrowser.newPage();
    const tourState = otherPage.waitForResponse(
      (response) => response.url().endsWith("/users/me/tours") && response.ok(),
    );
    await signInViaUi(otherPage, user.email, user.password);
    // the list is empty, so the client asks for the state, and nothing opens after the answer
    await tourState;
    await expect(otherPage.locator('[data-tour="add-passport"]')).toBeVisible();
    await expect(startModal(otherPage)).toHaveCount(0);
  } finally {
    await otherBrowser.close();
  }
});
