import {
  AasSubmodelElements,
  KeyTypesEnum,
  LanguageTextJsonSchema,
  type LanguageTextDto,
  type BcpLanguageTagType,
  type SubmodelElementResponseDto,
} from "@open-dpp/dto";
import { resolveLanguageTexts } from "../composables/language.ts";

export const CONTAINER_MODEL_TYPES: string[] = [
  KeyTypesEnum.enum.SubmodelElementCollection,
  KeyTypesEnum.enum.SubmodelElementList,
];

export const SCALAR_LEAF_MODEL_TYPES: string[] = [
  AasSubmodelElements.Property,
  AasSubmodelElements.MultiLanguageProperty,
  AasSubmodelElements.ReferenceElement,
  AasSubmodelElements.File,
];

/**
 * Content type of a File element that holds no file. AAS requires a content type even
 * without a value, so an empty file field carries this generic one until a file is picked.
 */
export const EMPTY_FILE_CONTENT_TYPE = "application/octet-stream";

/** The texts of a multi-language property, at most one per language. */
export function makeLanguageText(texts: LanguageTextDto[] | null | undefined) {
  const entries = texts ?? [];
  return {
    /** The value-only shape of a multi-language property: `[{ en: "…" }, { de: "…" }]`. */
    toValueOnlyRepresentation: () => entries.map(({ language, text }) => ({ [language]: text })),
    /** The text in `language`, else in another one. Empty without any text. */
    toDisplayText: (language: BcpLanguageTagType) => resolveLanguageTexts(entries, language, ""),
    additionalLanguageCount: () => Math.max(entries.length - 1, 0),
    /** Whether `other` holds the same texts, in any order. */
    isEqual: (other: LanguageTextDto[] | null | undefined) =>
      entries.length === (other ?? []).length &&
      entries.every((entry) =>
        other?.some(({ language, text }) => language === entry.language && text === entry.text),
      ),
  };
}

export function makeSubmodelElement(value: SubmodelElementResponseDto) {
  const isMultiLanguageProperty = value.modelType === AasSubmodelElements.MultiLanguageProperty;
  /** The texts of a multi-language property. Empty for every other element. */
  const languageTexts = (): LanguageTextDto[] =>
    isMultiLanguageProperty ? LanguageTextJsonSchema.array().parse(value.value ?? []) : [];

  return {
    languageTexts,
    /** A multi-language property without any text holds no value. */
    hasValue: () => (isMultiLanguageProperty ? languageTexts().length > 0 : value.value != null),
    isContainer: () => CONTAINER_MODEL_TYPES.includes(value.modelType),
    isLeaf: () => SCALAR_LEAF_MODEL_TYPES.includes(value.modelType),
  };
}
