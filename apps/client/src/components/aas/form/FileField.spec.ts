import { flushPromises, mount } from "@vue/test-utils";
import Button from "primevue/button";
import PrimeVue from "primevue/config";
import Tooltip from "primevue/tooltip";
import { createI18n } from "vue-i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The media store is the boundary to the media API.
const { fetchMedia } = vi.hoisted(() => ({ fetchMedia: vi.fn() }));
vi.mock("../../../stores/media.ts", () => ({
  useMediaStore: () => ({ fetchMedia }),
}));
// The picker dialog and the preview pull in upload and rendering code this spec does not drive.
vi.mock("../../media/MediaModal.vue", () => ({
  default: { name: "MediaModal", props: ["modelValue"], template: `<div />` },
}));
vi.mock("../../media/MediaPreview.vue", () => ({
  default: { name: "MediaPreview", props: ["media"], template: `<div data-cy="preview" />` },
}));

import FileField from "./FileField.vue";

const i18n = createI18n({
  locale: "en",
  legacy: false,
  messages: {
    en: {
      common: { edit: "Edit", remove: "Remove" },
      file: { noSelection: "No file selected" },
      media: { deletedFile: "Deleted File" },
    },
  },
});

const picture = { id: "media-1", mimeType: "image/png", size: 10, title: "picture.png" };
const report = { id: "media-2", mimeType: "application/pdf", size: 20, title: "report.pdf" };

/** Keeps every download open until the test finishes it with the media info of its file. */
function holdDownloads() {
  const pending = new Map<string, (result: unknown) => void>();
  fetchMedia.mockImplementation(
    (mediaId: string) => new Promise((resolve) => pending.set(mediaId, resolve)),
  );
  return (media: { id: string }) => pending.get(media.id)!({ blob: null, mediaInfo: media });
}

async function mountFileField(props: {
  modelValue?: string | null;
  contentType?: string;
  disabled?: boolean;
}) {
  const wrapper = mount(FileField, {
    props: {
      ...props,
      "onUpdate:modelValue": (modelValue: string | null | undefined) =>
        wrapper.setProps({ modelValue }),
      "onUpdate:contentType": (contentType: string | undefined) =>
        wrapper.setProps({ contentType }),
    },
    global: { plugins: [i18n, PrimeVue], components: { Button }, directives: { tooltip: Tooltip } },
  });
  await flushPromises();
  return wrapper;
}

const removeButtonSelector = 'button[aria-label="Remove"]';

describe("FileField", () => {
  beforeEach(() => {
    fetchMedia.mockReset();
    fetchMedia.mockResolvedValue({ blob: null, mediaInfo: picture });
  });

  it("removes the chosen file and resets the content type", async () => {
    const wrapper = await mountFileField({ modelValue: "media-1", contentType: "image/png" });
    expect(wrapper.text()).toContain("picture.png");

    await wrapper.find(removeButtonSelector).trigger("click");
    await flushPromises();

    expect(wrapper.props("modelValue")).toBeNull();
    expect(wrapper.props("contentType")).toBe("application/octet-stream");
    expect(wrapper.text()).toContain("No file selected");
    expect(wrapper.text()).not.toContain("picture.png");
  });

  it("removes the reference to a file that no longer exists", async () => {
    fetchMedia.mockRejectedValue(new Error("not found"));
    const wrapper = await mountFileField({ modelValue: "gone", contentType: "image/png" });
    expect(wrapper.text()).toContain("Deleted File");

    await wrapper.find(removeButtonSelector).trigger("click");
    await flushPromises();

    expect(wrapper.props("modelValue")).toBeNull();
    expect(wrapper.text()).toContain("No file selected");
    expect(wrapper.text()).not.toContain("Deleted File");
  });

  it("stays empty when the file is taken out while it is still loading", async () => {
    let finishLoading!: (result: unknown) => void;
    fetchMedia.mockReturnValue(new Promise((resolve) => (finishLoading = resolve)));
    const wrapper = await mountFileField({ modelValue: "media-1", contentType: "image/png" });

    // E.g. "Clear row values" on a table row whose file cells have not finished loading.
    await wrapper.setProps({ modelValue: null });
    finishLoading({ blob: null, mediaInfo: picture });
    await flushPromises();

    expect(wrapper.text()).toContain("No file selected");
    expect(wrapper.text()).not.toContain("picture.png");
    expect(wrapper.find(removeButtonSelector).exists()).toBe(false);
  });

  it("shows the newly chosen file when the previous one finishes loading later", async () => {
    const finishDownload = holdDownloads();
    const wrapper = await mountFileField({ modelValue: "media-1", contentType: "image/png" });

    await wrapper.setProps({ modelValue: "media-2", contentType: "application/pdf" });
    finishDownload(report);
    await flushPromises();
    finishDownload(picture);
    await flushPromises();

    expect(wrapper.text()).toContain("report.pdf");
    expect(wrapper.text()).not.toContain("picture.png");
  });

  it("loads the files of two fields independently", async () => {
    const finishDownload = holdDownloads();
    // E.g. two file cells of a table: the first is still loading when the second starts.
    const first = await mountFileField({ modelValue: "media-1", contentType: "image/png" });
    const second = await mountFileField({ modelValue: "media-2", contentType: "application/pdf" });

    finishDownload(report);
    await flushPromises();
    finishDownload(picture);
    await flushPromises();

    expect(first.text()).toContain("picture.png");
    expect(second.text()).toContain("report.pdf");
  });

  it("offers no removal while no file is selected", async () => {
    const wrapper = await mountFileField({ contentType: "application/octet-stream" });

    expect(wrapper.text()).toContain("No file selected");
    expect(wrapper.find('button[aria-label="Edit"]').exists()).toBe(true);
    expect(wrapper.find(removeButtonSelector).exists()).toBe(false);
  });

  it("blocks removal while the field is disabled", async () => {
    const wrapper = await mountFileField({
      modelValue: "media-1",
      contentType: "image/png",
      disabled: true,
    });

    expect(wrapper.find(removeButtonSelector).attributes("disabled")).toBeDefined();
  });
});
