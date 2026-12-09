import type { Locator } from "@playwright/test";
import { expectImageRenderedInside } from "./media-grid";
import type { ImageSize } from "./upload-files";

/**
 * The preview of a file: a box that shows an image scaled down to fit. Every place that previews
 * a file gives the box its size.
 */
export class MediaPreview {
  private readonly box: Locator;
  private readonly image: Locator;

  /** The preview inside the container, which holds only this one. */
  constructor(container: Locator) {
    this.box = container.getByTestId("media-preview");
    this.image = this.box.locator("img");
  }

  /** Waits until the image is painted inside the box, without reaching over its edges. */
  async expectImageFitsTheBox(): Promise<void> {
    await expectImageRenderedInside(this.image, this.box);
  }

  /** The size of the box in pixels. */
  async size(): Promise<ImageSize> {
    const box = await this.box.boundingBox();
    if (!box) throw new Error("the preview should be laid out");
    return { width: Math.round(box.width), height: Math.round(box.height) };
  }
}
