import type { LanguageType } from "@open-dpp/dto";
import { z } from "zod";
import {
  LanguageTextFormSchema,
  submodelBaseFormDefaultValues,
  SubmodelBaseFormSchema,
} from "./submodel-base-form.ts";

export const MultiLanguagePropertyFormSchema = z.object({
  ...SubmodelBaseFormSchema.shape,
  value: LanguageTextFormSchema.array(),
});

export type MultiLanguagePropertyFormValues = z.infer<typeof MultiLanguagePropertyFormSchema>;

export function multiLanguagePropertyFormDefaultValues(language: LanguageType) {
  return {
    ...submodelBaseFormDefaultValues(language),
    // Default texts are optional: a blank row would block submit, so start without any.
    value: [],
  };
}
