import { KeyTypes, SubmodelElementSchema, type SubmodelElementResponseDto } from "@open-dpp/dto";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import SubmodelElementValue from "./SubmodelElementValue.vue";

const localeRef = ref("en");

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ locale: localeRef, t: (key: string) => key }),
}));
// Kept out of this spec's module graph: they reach api-client.ts's module-level config fetch.
vi.mock("./PresentationComponentRenderer.vue", () => ({
  default: { name: "PresentationComponentRenderer", template: "<div><slot /></div>" },
}));
vi.mock("./Table.vue", () => ({ default: { name: "List", render: () => null } }));
vi.mock("./SubmodelElementCollection.vue", () => ({
  default: { name: "SubmodelElementCollection", render: () => null },
}));
vi.mock("../media/MediaFieldView.vue", () => ({
  default: { name: "MediaFieldView", render: () => null },
}));

function render(value: { language: string; text: string }[], locale: string) {
  localeRef.value = locale;
  const element = {
    ...SubmodelElementSchema.parse({
      modelType: KeyTypes.MultiLanguageProperty,
      idShort: "handling",
      value,
    }),
  } as unknown as SubmodelElementResponseDto;
  return mount(SubmodelElementValue, { props: { element } });
}

describe("SubmodelElementValue — multi-language property", () => {
  const texts = [
    { language: "en", text: "Fragile" },
    { language: "de", text: "Zerbrechlich\nNicht stapeln" },
  ];

  it.each([
    { locale: "de-DE", expected: "Zerbrechlich\nNicht stapeln" },
    { locale: "fr", expected: "Fragile" },
  ])("shows the text for the viewer language $locale", ({ locale, expected }) => {
    expect(render(texts, locale).get("dd span").element.textContent).toBe(expected);
  });

  it("shows the missing value note without any text", () => {
    expect(render([], "en").text()).toBe("presentation.missingValue");
  });
});
