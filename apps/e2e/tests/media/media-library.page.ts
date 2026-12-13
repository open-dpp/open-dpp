import { expect, type Locator, type Page } from "@playwright/test";
import { EnvConfig } from "../config";
import { MediaGrid, type MediaItem } from "./media-grid";

/** The media library of the selected organization. */
export class MediaLibraryPage {
  readonly media: MediaGrid;
  /** The drawer with the details of the selected file. */
  readonly details: Locator;

  constructor(public readonly page: Page) {
    this.media = new MediaGrid(page);
    this.details = page.locator("#media-sidebar");
  }

  async goto(): Promise<void> {
    await this.page.goto(`${EnvConfig.OPEN_DPP_URL}/media`);
    await expect(this.media.uploadButton).toBeVisible();
  }

  /** Selects the file, which opens its details. The drawer has slid in when this returns. */
  async openDetails(item: MediaItem): Promise<void> {
    await item.root.click();
    await expect(this.details).toBeVisible();
    await expect
      .poll(() => this.details.evaluate((drawer) => drawer.getAnimations().length))
      .toBe(0);
  }

  /** Closes the details of the selected file. */
  async closeDetails(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await expect(this.details).toBeHidden();
  }

  /** Deletes the file from its details and confirms the question that follows. */
  async delete(item: MediaItem): Promise<void> {
    const deleteFile = /^(Datei löschen|Delete File)$/;
    await this.openDetails(item);
    await this.details.getByRole("button", { name: deleteFile }).click();
    await this.page.getByRole("alertdialog").getByRole("button", { name: deleteFile }).click();
    await expect(this.details).toBeHidden();
  }
}
