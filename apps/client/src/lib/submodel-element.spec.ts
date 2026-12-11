import { Language } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import { makeLanguageText } from "./submodel-element.ts";

describe("languageText", () => {
  it("represents texts value-only, keyed by their language", () => {
    const languageText = makeLanguageText([
      { language: Language.en, text: "Fragile" },
      { language: Language.de, text: "Zerbrechlich" },
    ]);

    expect(languageText.toValueOnlyRepresentation()).toEqual([
      { en: "Fragile" },
      { de: "Zerbrechlich" },
    ]);
  });

  it.each([[], null, undefined])("represents %j as no texts", (texts) => {
    expect(makeLanguageText(texts).toValueOnlyRepresentation()).toEqual([]);
  });

  const fragile = { language: Language.en, text: "Fragile" };
  const zerbrechlich = { language: Language.de, text: "Zerbrechlich" };

  it.each([
    { language: Language.de, texts: [fragile, zerbrechlich], expected: "Zerbrechlich" },
    { language: Language.fr, texts: [zerbrechlich, fragile], expected: "Fragile" },
    { language: Language.fr, texts: [zerbrechlich], expected: "Zerbrechlich" },
    { language: Language.en, texts: [], expected: "" },
  ])("displays '$expected' in $language", ({ language, texts, expected }) => {
    expect(makeLanguageText(texts).toDisplayText(language)).toBe(expected);
  });

  it("counts the languages beyond the displayed one", () => {
    expect(makeLanguageText([fragile, zerbrechlich]).additionalLanguageCount()).toBe(1);
    expect(makeLanguageText([]).additionalLanguageCount()).toBe(0);
  });

  it.each([
    { other: [zerbrechlich, fragile], equal: true },
    { other: [fragile], equal: false },
    { other: [fragile, { ...zerbrechlich, text: "Vorsicht" }], equal: false },
  ])("is equal to the same texts in any order: $equal", ({ other, equal }) => {
    expect(makeLanguageText([fragile, zerbrechlich]).isEqual(other)).toBe(equal);
  });
});
