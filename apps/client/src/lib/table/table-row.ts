import { AasSubmodelElements, type LanguageTextDto } from "@open-dpp/dto";
import { makeLanguageText } from "../submodel-element.ts";
import type { Row, RowContext, Value } from "./columns.ts";

/** A table row: its values together with the model type of each cell. */
export function makeTableRow(row: Row, context: RowContext) {
  const isMultiLanguageField = (field: string) =>
    context[field]?.modelType === AasSubmodelElements.MultiLanguageProperty;

  /** The value of a string cell. Multi-language cells have none. */
  const resolveFieldValue = (field: string): string | null => {
    const value = row[field];
    return typeof value === "string" ? value : null;
  };

  /** The texts of a multi-language cell. */
  const resolveFieldTexts = (field: string): LanguageTextDto[] => {
    const value = row[field];
    return Array.isArray(value) ? value : [];
  };

  return {
    resolveFieldValue,
    resolveFieldTexts,
    /** Whether saving `newValue` would leave the cell as it is. */
    isEqualFieldValue: (field: string, newValue: Value): boolean =>
      isMultiLanguageField(field)
        ? makeLanguageText(resolveFieldTexts(field)).isEqual(
            Array.isArray(newValue) ? newValue : null,
          )
        : resolveFieldValue(field) === newValue,
  };
}
