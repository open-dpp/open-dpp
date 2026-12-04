import { expect, test } from "@playwright/test";
import { BATTERY_LABELS_TABLE, createBatteryTemplate, deleteTemplate } from "../api/templates";
import { getOrganizationId } from "../helpers/organizations";
import { MediaLibraryPage } from "./media-library.page";
import { MediaPreview } from "./media-preview";
import { TemplateTableFileCells } from "./template-table-file-cells";
import { type ImageSize, uniquePngFile } from "./upload-files";

/** Taller than every preview, so a preview that grows with its image gives itself away. */
const TALL_PHOTO: ImageSize = { width: 600, height: 1800 };
/** Smaller than every preview in both directions. */
const SMALL_PHOTO: ImageSize = { width: 120, height: 80 };

test("a tall photo gets the same preview as a small one in the media details", async ({ page }) => {
  const library = new MediaLibraryPage(page);
  const preview = new MediaPreview(library.details);
  await library.goto();
  const tall = await uniquePngFile(page, TALL_PHOTO);
  const small = await uniquePngFile(page, SMALL_PHOTO);
  await library.media.upload(tall);
  await library.media.reveal(tall.name);
  await library.media.upload(small);

  await library.openDetails(await library.media.reveal(small.name));
  await preview.expectImageFitsTheBox();
  const sizeForSmall = await preview.size();
  await library.closeDetails();
  await library.openDetails(await library.media.reveal(tall.name));

  await preview.expectImageFitsTheBox();
  expect(await preview.size()).toEqual(sizeForSmall);
});

test("a tall photo gets the same preview as a small one in a file cell of a table", async ({
  page,
}) => {
  const orgId = await getOrganizationId(page);
  if (!orgId) throw new Error("the setup should have selected an organization");
  // Through the API: the file cells are under test here, not the editor that builds a table.
  const templateId = (await createBatteryTemplate(page.request, orgId)).id;
  const fileCells = new TemplateTableFileCells(page, {
    orgId,
    templateId,
    path: BATTERY_LABELS_TABLE,
  });
  await fileCells.goto();

  const previewOfSmall = await fileCells.choose(1, await uniquePngFile(page, SMALL_PHOTO));
  const previewOfTall = await fileCells.choose(2, await uniquePngFile(page, TALL_PHOTO));

  await previewOfSmall.expectImageFitsTheBox();
  await previewOfTall.expectImageFitsTheBox();
  expect(await previewOfTall.size()).toEqual(await previewOfSmall.size());

  await deleteTemplate(page.request, orgId, templateId);
});
