import { expect, type Page, test } from "@playwright/test";
import { ApiBase } from "../config";
import {
  acceptDeleteConfirm,
  createBlankPassport,
  ORG_ID_HEADER,
  publishPassport,
} from "../helpers/passport";
import { type PermalinkRow, PermalinkListViewPage } from "./permalink-list-view.page";

/** Creates a further permalink and returns its row, which the list shows first. */
async function addPermalink(
  permalinks: PermalinkListViewPage,
  { makeOfficial }: { makeOfficial: boolean },
): Promise<PermalinkRow> {
  const before = await permalinks.rows.count();
  const dialog = await permalinks.openCreateDialog();
  await expect(dialog.officialCheckbox).toBeChecked();
  if (!makeOfficial) await dialog.officialCheckbox.uncheck();
  await dialog.submit();
  await expect(permalinks.rows).toHaveCount(before + 1);
  return permalinks.firstRow();
}

async function expectOfficial(permalinks: PermalinkListViewPage, row: PermalinkRow): Promise<void> {
  await expect(row.officialBadge).toBeVisible();
  await expect(permalinks.officialBadges).toHaveCount(1);
}

async function openPermalinksOfNewPassport(page: Page) {
  const ids = await createBlankPassport(page);
  const permalinks = new PermalinkListViewPage(page, ids);
  await permalinks.goto();
  await expect(permalinks.rows).toHaveCount(1);
  return { ids, permalinks, first: await permalinks.firstRow() };
}

test("the official permalink of a draft is chosen on creation, moved, and handed on when deleted", async ({
  page,
}) => {
  const { permalinks, first } = await openPermalinksOfNewPassport(page);
  await expectOfficial(permalinks, first);
  await expect(first.makeOfficialButton).toHaveCount(0);

  const second = await addPermalink(permalinks, { makeOfficial: true });
  await expectOfficial(permalinks, second);

  const third = await addPermalink(permalinks, { makeOfficial: false });
  await expectOfficial(permalinks, second);

  await first.makeOfficialButton.click();
  await expectOfficial(permalinks, first);

  const successorUrl = await third.publicUrl.innerText();
  await expect(await first.openDeleteConfirm()).toContainText(successorUrl);
  await acceptDeleteConfirm(page);

  await expect(permalinks.rows).toHaveCount(2);
  await expectOfficial(permalinks, third);
});

test("publishing locks the official permalink", async ({ page }) => {
  const { ids, permalinks, first } = await openPermalinksOfNewPassport(page);
  const second = await addPermalink(permalinks, { makeOfficial: false });
  await expect(second.makeOfficialButton).toBeVisible();

  await publishPassport(page, ids);
  await permalinks.reload();

  await expect(permalinks.frozenInfo).toBeVisible();
  await expectOfficial(permalinks, first);
  await expect(permalinks.makeOfficialButtons).toHaveCount(0);
  const move = await page.request.post(`${ApiBase}/permalinks/${second.id}/official`, {
    headers: { [ORG_ID_HEADER]: ids.orgId },
  });
  expect(move.status(), "the API refuses to move the official flag").toBe(409);

  const dialog = await permalinks.openCreateDialog();
  await expect(dialog.submitButton).toBeVisible();
  await expect(dialog.officialCheckbox).toHaveCount(0);
  await dialog.submit();

  await expect(permalinks.rows).toHaveCount(3);
  await expectOfficial(permalinks, first);
});
