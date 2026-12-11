import {
  AasSubmodelElements,
  KeyTypesEnum,
  type LanguageTextDto,
  type SubmodelElementResponseDto,
} from "@open-dpp/dto";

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

export function makeLanguageText(texts: LanguageTextDto[] | null | undefined) {
  return {
    /** The value-only shape of a multi-language property: `[{ en: "…" }, { de: "…" }]`. */
    toValueOnlyRepresentation: () =>
      (texts ?? []).map(({ language, text }) => ({ [language]: text })),
  };
}

export function makeSubmodelElement(value: SubmodelElementResponseDto) {
  return {
    isContainer: () => CONTAINER_MODEL_TYPES.includes(value.modelType),
    isLeaf: () => SCALAR_LEAF_MODEL_TYPES.includes(value.modelType),
  };
}
