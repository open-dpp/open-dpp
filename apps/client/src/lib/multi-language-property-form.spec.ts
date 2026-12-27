import { Language } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import {
  MultiLanguagePropertyFormSchema,
  multiLanguagePropertyFormDefaultValues,
} from "./multi-language-property-form.ts";

describe("multi language property create form", () => {
  it("starts with a name row and no default text rows", () => {
    expect(multiLanguagePropertyFormDefaultValues(Language.de)).toEqual({
      idShort: "",
      displayName: [{ language: "de", text: "" }],
      description: [],
      value: [],
    });
  });

  const filled = { idShort: "handling", displayName: [], description: [] };

  it.each([
    { value: [], valid: true },
    { value: [{ language: "en", text: "Fragile\nKeep dry" }], valid: true },
    { value: [{ language: "en", text: "" }], valid: false },
  ])("accepts the default texts $value: $valid", ({ value, valid }) => {
    expect(MultiLanguagePropertyFormSchema.safeParse({ ...filled, value }).success).toBe(valid);
  });
});
