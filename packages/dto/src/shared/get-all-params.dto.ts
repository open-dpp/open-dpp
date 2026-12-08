import { PopulateSchema } from "./populate.dto";
import { PagingParamsDtoSchema } from "./pagination.dto";
import { z } from "zod";
import {
  EuSemanticFilterParamsDtoSchema,
  FilterParamsDtoSchema,
  PassportFilterParamsDtoSchema,
} from "./filter.dto";

export const GetAllParamsDtoSchema = z.object({
  pagination: PagingParamsDtoSchema.optional(),
  populate: PopulateSchema.optional(),
  filter: FilterParamsDtoSchema.extend(EuSemanticFilterParamsDtoSchema.shape).optional(),
});

export type GetAllParamsDto = z.infer<typeof GetAllParamsDtoSchema>;

export const GetAllPassportsParamsDtoSchema = GetAllParamsDtoSchema.extend({
  filter: PassportFilterParamsDtoSchema.extend(EuSemanticFilterParamsDtoSchema.shape).optional(),
});

export type GetAllPassportsParamsDto = z.infer<typeof GetAllPassportsParamsDtoSchema>;
