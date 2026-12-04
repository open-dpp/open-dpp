import { expect, type Locator, type Page } from "@playwright/test";
import { EnvConfig } from "../config";
import type { UploadFile } from "./media-grid";
import { MediaPreview } from "./media-preview";
import { MediaPickerDialog } from "./passport-product-images";

/** A table of a template: the dot-separated path of the section and the table inside it. */
export type TemplateTable = { orgId: string; templateId: string; path: string };

/**
 * The file cells of a table in the template editor. The drawer of the table lists its rows, and
 * a file cell previews its file and offers to choose another one.
 */
export class TemplateTableFileCells {
  private readonly rows: Locator;

  constructor(
    private readonly page: Page,
    private readonly table: TemplateTable,
  ) {
    this.rows = page.locator(".p-drawer tbody").getByRole("row");
  }

  /** Opens the template editor with the drawer of the table. */
  async goto(): Promise<void> {
    const { orgId, templateId, path } = this.table;
    await this.page.goto(
      `${EnvConfig.OPEN_DPP_URL}/organizations/${orgId}/templates/${templateId}?edit=${path}`,
    );
    await expect(this.rows.first()).toBeVisible();
  }

  /**
   * Expects the button that chooses the file of the row, counted from 1, to be in view once the
   * row is: the table needs no scrolling to the side.
   */
  async expectEditButtonInView(row: number): Promise<void> {
    const cells = this.rows.nth(row - 1);
    // The row menu is the first cell of the row, so bringing it into view only scrolls down.
    await cells.getByRole("button").first().scrollIntoViewIfNeeded();
    await expect(this.editButton(cells)).toBeInViewport({ ratio: 1 });
  }

  /**
   * Uploads the file in the media picker and puts it into the file cell of the row, counted
   * from 1. The cell saves it right away.
   */
  async choose(row: number, file: UploadFile): Promise<MediaPreview> {
    const cells = this.rows.nth(row - 1);
    await this.editButton(cells).click();
    const picker = new MediaPickerDialog(this.page);
    await picker.media.upload(file);
    await picker.select(file.name);
    await expect(cells).toContainText(file.name);
    return new MediaPreview(cells);
  }

  /** The button of the row's file cell that opens the media picker. */
  private editButton(cells: Locator): Locator {
    return cells.getByRole("button", { name: /^(Editieren|Edit)$/ });
  }
}
