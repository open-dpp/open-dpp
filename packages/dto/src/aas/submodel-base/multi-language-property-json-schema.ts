import { z } from "zod";
import { LanguageTextJsonSchema } from "../common/language-text-json-schema";
import { ReferenceJsonSchema } from "../common/reference-json-schema";
import { ExtensionJsonSchema } from "../extension-json-schema";
import {
  SubmodelBaseJsonSchema,
  SubmodelBaseModificationSchema,
} from "./submodel-base-json-schema";

export const MultiLanguagePropertyJsonSchema = z.object({
  ...SubmodelBaseJsonSchema.shape,
  extensions: ExtensionJsonSchema.array().default([]),
  value: LanguageTextJsonSchema.array().default([]),
  valueId: z.nullish(ReferenceJsonSchema),
});

export type MultiLanguagePropertyRequestDto = z.input<typeof MultiLanguagePropertyJsonSchema>;
export type MultiLanguagePropertyResponseDto = z.infer<typeof MultiLanguagePropertyJsonSchema>;

export const MultiLanguagePropertyModificationSchema = z.object({
  ...SubmodelBaseModificationSchema.shape,
  value: LanguageTextJsonSchema.array().optional(),
});

export type MultiLanguagePropertyModificationDto = z.input<
  typeof MultiLanguagePropertyModificationSchema
>;
