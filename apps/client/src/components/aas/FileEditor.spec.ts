import { flushPromises, mount } from "@vue/test-utils";
import Button from "primevue/button";
import PrimeVue from "primevue/config";
import Tooltip from "primevue/tooltip";
import { createI18n } from "vue-i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The media store is the boundary to the media API.
const { fetchMedia } = vi.hoisted(() => ({ fetchMedia: vi.fn() }));
vi.mock("../../stores/media.ts", () => ({
  useMediaStore: () => ({ fetchMedia }),
}));
// Kept out of this spec's module graph: they reach api-client.ts's module-level config
// fetch (base form, picker dialog, preview) or import every editor component (aas-drawer).
vi.mock("./SubmodelBaseForm.vue", () => ({
  default: { name: "SubmodelBaseForm", template: `<div />` },
}));
vi.mock("../media/MediaModal.vue", () => ({
  default: { name: "MediaModal", props: ["modelValue"], template: `<div />` },
}));
vi.mock("../media/MediaPreview.vue", () => ({
  default: { name: "MediaPreview", props: ["media"], template: `<div />` },
}));
vi.mock("../../composables/aas-drawer.ts", () => ({
  EditorMode: { CREATE: "CREATE", EDIT: "EDIT" },
}));
// The permission system has its own spec (aas-ability.spec.ts); here every edit is allowed.
vi.mock("../../composables/aas-ability.ts", () => ({
  useAasAbility: () => ({ can: () => true }),
}));

import FileEditor from "./FileEditor.vue";

const i18n = createI18n({
  locale: "en",
  legacy: false,
  messages: {
    en: {
      aasEditor: { formLabels: { value: "Value" } },
      common: { edit: "Edit", remove: "Remove" },
      file: { noSelection: "No file selected" },
      media: { deletedFile: "Deleted File" },
    },
  },
});

const PermissionsFormStub = {
  name: "PermissionsForm",
  methods: { savePermissions: async () => {} },
  template: `<div />`,
};

async function mountFileEditor() {
  const callback = vi.fn().mockResolvedValue(undefined);
  const wrapper = mount(FileEditor, {
    props: {
      data: {
        modelType: "File",
        idShort: "Manual",
        displayName: [{ language: "en", text: "Manual" }],
        description: [],
        contentType: "application/pdf",
        value: "media-1",
      },
      path: { submodelId: "submodel-1", idShortPathIncludingSubmodel: "Docs.Manual" },
      callback,
      isReadOnly: false,
      isEditingRestrictedToData: false,
      getAccessPermissionRules: () => [],
      modifyShell: vi.fn(),
      deletePolicyBySubjectAndObject: vi.fn(),
    } as any,
    global: {
      plugins: [i18n, PrimeVue],
      components: { Button, PermissionsForm: PermissionsFormStub },
      directives: { tooltip: Tooltip },
    },
  });
  await flushPromises();
  return { wrapper, callback };
}

describe("FileEditor", () => {
  beforeEach(() => {
    fetchMedia.mockReset();
    fetchMedia.mockResolvedValue({
      blob: null,
      mediaInfo: { id: "media-1", mimeType: "application/pdf", size: 10, title: "manual.pdf" },
    });
  });

  // The backend reads a missing value as "leave the file as it is", so a removal has to
  // arrive as an explicit null.
  it("saves a removed file as an explicit empty value with the generic content type", async () => {
    const { wrapper, callback } = await mountFileEditor();

    await wrapper.find('button[aria-label="Remove"]').trigger("click");
    await (wrapper.vm as unknown as { submit: () => Promise<void> }).submit();
    await flushPromises();

    expect(callback).toHaveBeenCalledTimes(1);
    const saved = callback.mock.calls[0]![0];
    expect(saved.value).toBeNull();
    expect(saved.contentType).toBe("application/octet-stream");
  });
});
