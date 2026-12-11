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
});
