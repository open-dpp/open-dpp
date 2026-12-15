import { applyDecorators, Get, Query } from "@nestjs/common";
import { ZodValidationPipe } from "@open-dpp/exception";
import {
  ActivityDtoTypesEnum,
  DigitalProductDocumentStatusDtoEnum,
  EuSemanticVersionDtoEnum,
  PopulateSchema,
  ProductGroupDtoEnum,
  ProductSubGroupDtoEnum,
} from "@open-dpp/dto";
import { z } from "zod/v4";

export const ApiGetActivitiesPath = "/:id/activities";
export function ApiGetActivities() {
  return applyDecorators(Get(ApiGetActivitiesPath));
}

export const ApiDownloadActivitiesPath = "/:id/activities/download";
export function ApiDownloadActivities() {
  return applyDecorators(Get(ApiDownloadActivitiesPath));
}

export const PopulateQueryParamSchema = PopulateSchema.meta({
  description: "Populates specified environment property",
  example: "environment.assetAdministrationShells",
  param: { in: "query", name: "populate" },
});
export const PopulateQueryParam = () =>
  Query("populate", new ZodValidationPipe(PopulateQueryParamSchema));

export const StatusQueryParamSchema = z
  .union([DigitalProductDocumentStatusDtoEnum, DigitalProductDocumentStatusDtoEnum.array()])
  .transform((val) => (Array.isArray(val) ? val : [val]))
  .optional()
  .meta({
    description: "Filters by the specified status entries",
    example: "[Draft, Published]",
    param: { in: "query", name: "status" },
  });

export const StatusQueryParam = () =>
  Query("status", new ZodValidationPipe(StatusQueryParamSchema));

export const TemplateIdQueryParamSchema = z
  .union([z.string().min(1), z.string().min(1).array()])
  .transform((val) => (Array.isArray(val) ? val : [val]))
  .optional()
  .meta({
    description: "Filters by the ids of the templates the passports were created from",
    example: "[templateId1, templateId2]",
    param: { in: "query", name: "templateId" },
  });

export const TemplateIdQueryParam = () =>
  Query("templateId", new ZodValidationPipe(TemplateIdQueryParamSchema));

function euSemanticQueryParam<T extends z.ZodType>(
  name: string,
  value: T,
  description: string,
  example: string,
) {
  return z
    .union([value, value.array()])
    .transform((val) => (Array.isArray(val) ? val : [val]))
    .optional()
    .meta({ description, example, param: { in: "query", name } });
}

export const CoreVersionQueryParamSchema = euSemanticQueryParam(
  "coreVersion",
  EuSemanticVersionDtoEnum,
  "Filters by the core version of the EU semantic marking",
  "1.0.0",
);
export const ProductGroupQueryParamSchema = euSemanticQueryParam(
  "productGroup",
  ProductGroupDtoEnum,
  "Filters by the product group of the EU semantic marking",
  "battery",
);
export const ProductGroupVersionQueryParamSchema = euSemanticQueryParam(
  "productGroupVersion",
  EuSemanticVersionDtoEnum,
  "Filters by the product group version of the EU semantic marking",
  "1.0.0",
);
export const ProductSubGroupQueryParamSchema = euSemanticQueryParam(
  "productSubGroup",
  ProductSubGroupDtoEnum,
  "Filters by the product sub-group of the EU semantic marking",
  "evb",
);
export const ProductSubGroupVersionQueryParamSchema = euSemanticQueryParam(
  "productSubGroupVersion",
  EuSemanticVersionDtoEnum,
  "Filters by the product sub-group version of the EU semantic marking",
  "1.0.0",
);

const EuSemanticQuerySchema = z.object({
  coreVersion: CoreVersionQueryParamSchema,
  productGroup: ProductGroupQueryParamSchema,
  productGroupVersion: ProductGroupVersionQueryParamSchema,
  productSubGroup: ProductSubGroupQueryParamSchema,
  productSubGroupVersion: ProductSubGroupVersionQueryParamSchema,
});

/** All marking filters at once; other query parameters are ignored by this one. */
export const EuSemanticQueryParams = () => Query(new ZodValidationPipe(EuSemanticQuerySchema));

export const LimitQueryParamSchema = z.coerce
  .number()
  .optional()
  .meta({
    description: "The maximum number of elements in the response array",
    example: 10,
    param: { in: "query", name: "limit" },
  });
export const LimitQueryParam = () => Query("limit", new ZodValidationPipe(LimitQueryParamSchema));

export const StartDateQueryParamSchema = z.iso
  .datetime()
  .optional()
  .meta({
    description: "Start datetime as iso string.",
    example: "2011-10-05T14:48:00.000Z",
    param: { in: "query", name: "startDate" },
  });

export const EndDateQueryParamSchema = z.iso
  .datetime()
  .optional()
  .meta({
    description: "End datetime as iso string.",
    example: "2011-11-05T14:48:00.000Z",
    param: { in: "query", name: "endDate" },
  });
export const StartDateQueryParam = () =>
  Query("startDate", new ZodValidationPipe(StartDateQueryParamSchema));
export const EndDateQueryParam = () =>
  Query("endDate", new ZodValidationPipe(EndDateQueryParamSchema));

export const ActivityTypeQueryParamSchema = z
  .union([ActivityDtoTypesEnum, ActivityDtoTypesEnum.array()])
  .transform((val) => (Array.isArray(val) ? val : [val]))
  .optional()
  .meta({
    description: "Filter activities by type.",
    param: { in: "query", name: "type" },
  });

export const ActivityTypeQueryParam = () =>
  Query("type", new ZodValidationPipe(ActivityTypeQueryParamSchema));

export const ActivityPathQueryParamSchema = z
  .string()
  .optional()
  .meta({
    description: "Filter the changes of the activities by the given idShort path.",
    param: { in: "query", name: "path" },
  });
export const ActivityPathQueryParam = () =>
  Query("path", new ZodValidationPipe(ActivityPathQueryParamSchema));
