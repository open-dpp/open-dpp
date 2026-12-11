import type { SubmodelElementCollectionResponseDto } from "@open-dpp/dto";
import { mount } from "@vue/test-utils";
import Column from "primevue/column";
import ColumnGroup from "primevue/columngroup";
import PrimeVue from "primevue/config";
import DataTable from "primevue/datatable";
import Row from "primevue/row";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import Table from "./Table.vue";

// Undefined stands for a viewer without a language provider.
const presentation = vi.hoisted(() => ({ language: undefined as { value: string } | undefined }));

vi.mock("../../composables/presentation-language.ts", () => ({
  usePresentationLanguage: () => presentation.language,
}));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ locale: ref("en"), t: (key: string) => key }) }));
vi.mock("vue-router", () => ({ useRoute: () => ({ query: {}, hash: "" }) }));
// Kept out of this spec's module graph: they reach api-client.ts's module-level config fetch.
vi.mock("./SubmodelElementValue.vue", () => ({ default: { render: () => null } }));
vi.mock("./NestedTableCell.vue", () => ({ default: { render: () => null } }));
vi.mock("./TableColumnHeader.vue", () => ({
  default: { props: ["header"], template: "<span class='header'>{{ header }}</span>" },
}));

const displayName = (en: string, fr: string) => [
  { language: "en", text: en },
  { language: "fr", text: fr },
];
const content = [
  {
    idShort: "row1",
    value: [
      {
        idShort: "Handling",
        modelType: "MultiLanguageProperty",
        displayName: displayName("Handling", "Manipulation"),
        description: [],
        value: [],
      },
    ],
  },
] as unknown as SubmodelElementCollectionResponseDto[];

function headers() {
  const wrapper = mount(Table, {
    props: { content },
    global: {
      plugins: [PrimeVue],
      components: { DataTable, Column, ColumnGroup, Row },
    },
  });
  return wrapper.findAll("thead .header").map((header) => header.text());
}

describe("presentation Table headers", () => {
  it.each([
    { selected: "fr", expected: "Manipulation" },
    { selected: undefined, expected: "Handling" },
  ])("are in the selected language: $selected", ({ selected, expected }) => {
    presentation.language = selected ? { value: selected } : undefined;
    expect(headers()).toEqual([expected]);
  });
});
