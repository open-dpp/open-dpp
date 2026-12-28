import { SubmodelElementListJsonSchema } from "@open-dpp/dto";
import { flushPromises, mount } from "@vue/test-utils";
import Button from "primevue/button";
import Column from "primevue/column";
import ColumnGroup from "primevue/columngroup";
import PrimeVue from "primevue/config";
import DataTable from "primevue/datatable";
import Row from "primevue/row";
import Tooltip from "primevue/tooltip";
import { createI18n } from "vue-i18n";
import { describe, expect, it, vi } from "vitest";

// Unlike SubmodelElementListEditor.spec.ts, this spec keeps the real FileField in the cell,
// so removing a file is driven through its button. The media store is the API boundary.
vi.mock("../../stores/media.ts", () => ({
  useMediaStore: () => ({
    fetchMedia: vi.fn().mockResolvedValue({
      blob: null,
      mediaInfo: { id: "media-1", mimeType: "application/pdf", size: 10, title: "row1.pdf" },
    }),
  }),
}));
// Kept out of this spec's module graph: they reach api-client.ts's module-level config fetch.
vi.mock("./SubmodelBaseForm.vue", () => ({
  default: { name: "SubmodelBaseForm", template: `<div />` },
}));
vi.mock("./form/FormContainer.vue", () => ({
  default: { name: "FormContainer", template: "<div><slot /></div>" },
}));
vi.mock("./PropertyValue.vue", () => ({
  default: { name: "PropertyValue", props: ["modelValue", "valueType"], template: "<span />" },
}));
vi.mock("../media/MediaModal.vue", () => ({
  default: { name: "MediaModal", props: ["modelValue"], template: `<div />` },
}));
vi.mock("../media/MediaPreview.vue", () => ({
  default: { name: "MediaPreview", props: ["media"], template: `<div />` },
}));
vi.mock("primevue/useconfirm", () => ({
  useConfirm: () => ({ require: vi.fn() }),
}));
// The permission system has its own spec (aas-ability.spec.ts); here every edit is allowed.
vi.mock("../../composables/aas-ability.ts", () => ({
  useAasAbility: () => ({ can: () => true }),
}));

import SubmodelElementListEditor from "./SubmodelElementListEditor.vue";

const i18n = createI18n({
  locale: "en",
  legacy: false,
  messages: {
    en: {
      aasEditor: {
        table: { entries: "Entries", addColumnEnd: "Add column", edit: "Edit" },
        security: { missingPermission: "Missing permissions" },
      },
      common: { edit: "Edit", remove: "Remove" },
      file: { noSelection: "No file selected" },
      media: { deletedFile: "Deleted File" },
    },
  },
});

const listData = SubmodelElementListJsonSchema.parse({
  idShort: "Attachments",
  typeValueListElement: "SubmodelElementCollection",
  value: [
    {
      modelType: "SubmodelElementCollection",
      idShort: "row1",
      value: [
        {
          modelType: "File",
          idShort: "Attachment",
          contentType: "application/pdf",
          value: "media-1",
        },
      ],
    },
  ],
});

describe("SubmodelElementListEditor — File cell", () => {
  it("saves a removed file as an empty cell with the generic content type", async () => {
    const modifyValueOfSubmodelElement = vi.fn().mockResolvedValue({ status: 200, data: listData });
    const wrapper = mount(SubmodelElementListEditor, {
      props: {
        id: "shell-1",
        data: listData,
        path: {
          submodelId: "submodel-1",
          idShortPath: "Attachments",
          idShortPathIncludingSubmodel: "Docs.Attachments",
        },
        callback: vi.fn(),
        openDrawer: vi.fn(),
        hideDrawer: vi.fn(),
        aasNamespace: { modifyValueOfSubmodelElement },
        errorHandlingStore: { logErrorWithNotification: vi.fn() },
        translate: (key: string) => key,
        getAccessPermissionRules: () => [],
        modifyShell: vi.fn(),
        deletePolicyBySubjectAndObject: vi.fn(),
        isReadOnly: false,
        isEditingRestrictedToData: false,
      } as any,
      global: {
        plugins: [i18n, PrimeVue],
        components: {
          Button,
          DataTable,
          Column,
          ColumnGroup,
          Row,
          PermissionsForm: { name: "PermissionsForm", template: `<div />` },
        },
        directives: { tooltip: Tooltip },
      },
    });
    await flushPromises();

    await wrapper.find('button[aria-label="Remove"]').trigger("click");
    await flushPromises();

    expect(modifyValueOfSubmodelElement).toHaveBeenCalledTimes(1);
    expect(modifyValueOfSubmodelElement).toHaveBeenCalledWith(
      "shell-1",
      "submodel-1",
      "Attachments",
      [{ Attachment: { contentType: "application/octet-stream", value: null } }],
    );
    expect(wrapper.text()).toContain("No file selected");
  });
});
