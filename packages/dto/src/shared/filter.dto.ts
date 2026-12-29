import { z } from "zod";
import { PeriodDtoSchema } from "./time.dto";
import { DigitalProductDocumentStatusDtoEnum } from "../digital-product-document/digital-product-document.schemas";
import {
  EuSemanticVersionDtoEnum,
  ProductGroupDtoEnum,
  ProductSubGroupDtoEnum,
} from "../digital-product-document/eu-semantic.dto";

export const FilterParamsDtoSchema = z
  .object({
    status: DigitalProductDocumentStatusDtoEnum.array().optional(),
  })
  .extend(PeriodDtoSchema.shape);

export type FilterParamsDto = z.infer<typeof FilterParamsDtoSchema>;

// Flat, although the marking itself is nested: these are the query parameters of the list endpoints.
export const EuSemanticFilterParamsDtoSchema = z.object({
  coreVersion: EuSemanticVersionDtoEnum.array().optional(),
  productGroup: ProductGroupDtoEnum.array().optional(),
  productGroupVersion: EuSemanticVersionDtoEnum.array().optional(),
  productSubGroup: ProductSubGroupDtoEnum.array().optional(),
  productSubGroupVersion: EuSemanticVersionDtoEnum.array().optional(),
});

export type EuSemanticFilterParamsDto = z.infer<typeof EuSemanticFilterParamsDtoSchema>;

// Passport-only filters: templates have no template ids of their own.
export const PassportFilterParamsDtoSchema = FilterParamsDtoSchema.extend({
  templateIds: z.string().min(1).array().optional(),
});

export type PassportFilterParamsDto = z.infer<typeof PassportFilterParamsDtoSchema>;

// Body of the EU registry export: the passport filters without status (only Published are exported).
export const PassportRegistryExportRequestDtoSchema = PassportFilterParamsDtoSchema.omit({
  status: true,
});

export type PassportRegistryExportRequestDto = z.infer<
  typeof PassportRegistryExportRequestDtoSchema
>;
