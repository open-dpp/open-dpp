import { AasSubmodelElements, Language } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import { makeTableRow } from "./table-row";

describe("tableRow", () => {
  const texts = [
    { language: Language.en, text: "Fragile" },
    { language: Language.de, text: "Zerbrechlich" },
  ];
  const row = makeTableRow(
    { idShort: "row1", Name: "Box", Manual: null, Parts: "2", Handling: texts, Note: null },
    {
      idShort: "row1",
      Name: { modelType: AasSubmodelElements.Property },
      Manual: { modelType: AasSubmodelElements.File, contentType: "application/octet-stream" },
      Parts: { modelType: AasSubmodelElements.SubmodelElementList },
      Handling: { modelType: AasSubmodelElements.MultiLanguageProperty },
      Note: { modelType: AasSubmodelElements.MultiLanguageProperty },
    },
  );

  it.each([
    { field: "Name", expected: "Box" },
    { field: "Manual", expected: null },
    { field: "Parts", expected: "2" },
    { field: "Handling", expected: null },
  ])("resolves the string value of $field", ({ field, expected }) => {
    expect(row.resolveFieldValue(field)).toBe(expected);
  });

  it.each([
    { field: "Handling", expected: texts },
    { field: "Note", expected: [] },
    { field: "Name", expected: [] },
  ])("resolves the texts of $field", ({ field, expected }) => {
    expect(row.resolveFieldTexts(field)).toEqual(expected);
  });

  it.each([
    { field: "Name", newValue: "Box", equal: true },
    { field: "Name", newValue: "Crate", equal: false },
    { field: "Manual", newValue: null, equal: true },
    { field: "Handling", newValue: [texts[1]!, texts[0]!], equal: true },
    { field: "Handling", newValue: [texts[0]!], equal: false },
    { field: "Note", newValue: [], equal: true },
    { field: "Note", newValue: null, equal: true },
  ])("compares $newValue with the value of $field: $equal", ({ field, newValue, equal }) => {
    expect(row.isEqualFieldValue(field, newValue)).toBe(equal);
  });
});
