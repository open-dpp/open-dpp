import { KeyTypes, SubmodelElementSchema, type SubmodelElementResponseDto } from "@open-dpp/dto";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import SubmodelElementValue from "./SubmodelElementValue.vue";

const localeRef = ref("en");
// Undefined stands for a viewer without a language provider.
const presentation = vi.hoisted(() => ({ language: undefined as { value: string } | undefined }));

vi.mock("../../composables/presentation-language.ts", () => ({
  usePresentationLanguage: () => presentation.language,
}));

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
// The passport store imports api-client.ts as well. Empty is its value outside the public page.
vi.mock("../../stores/passport", () => ({
  usePassportStore: () => ({ permalinkIdOrSlug: "" }),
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

  it("shows the text in the selected presentation language over the UI language", () => {
    presentation.language = { value: "fr" };
    const wrapper = render([...texts, { language: "fr", text: "Fragile, verre" }], "de-DE");
    presentation.language = undefined;

    expect(wrapper.get("dd span").element.textContent).toBe("Fragile, verre");
  });

  it("shows the missing value note without any text", () => {
    expect(render([], "en").text()).toBe("presentation.missingValue");
  });
});
