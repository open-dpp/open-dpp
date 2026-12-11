import type { LanguageType } from "@open-dpp/dto";
import { LanguageEnum, LanguageTextJsonSchema } from "@open-dpp/dto";
import { z } from "zod";

export const LanguageTextFormSchema = z.object({
  language: LanguageEnum,
  text: z.string().min(1),
});

const IdShortSchema = z.string().min(1, "IdShort is required");

export const SubmodelBaseFormSchema = z.object({
  idShort: IdShortSchema,
  displayName: LanguageTextFormSchema.array(),
  // Optional multi-language description, mirroring displayName. Defaults to an empty
  // array (see submodelBaseFormDefaultValues) — the user opts in by adding rows.
  description: LanguageTextFormSchema.array(),
});

/**
 * For an edit form restricted to data. Name and description cannot be changed and are not
 * saved, so what is stored must not block saving the value. Their keys stay in the schema: a
 * form drops initial values its schema does not know.
 */
export const DataOnlySubmodelBaseFormSchema = z.object({
  idShort: IdShortSchema,
  displayName: LanguageTextJsonSchema.array(),
  description: LanguageTextJsonSchema.array(),
});

export function submodelBaseEditSchema(isEditingRestrictedToData: boolean) {
  return isEditingRestrictedToData ? DataOnlySubmodelBaseFormSchema : SubmodelBaseFormSchema;
}

export function displayNameFormDefaultValues(language: LanguageType) {
  return {
    displayName: [{ language, text: "" }],
  };
}

export function submodelBaseFormDefaultValues(language: LanguageType) {
  return {
    idShort: "",
    ...displayNameFormDefaultValues(language),
    // Description is optional: start empty so a blank, unfilled row can never block
    // submit (LanguageTextFormSchema requires text.min(1)).
    description: [],
  };
}
