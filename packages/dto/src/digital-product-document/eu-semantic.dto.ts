import { z } from "zod";

export const ProductGroupDto = {
  Battery: "battery",
  Textile: "textile",
  IronSteel: "iron-steel",
} as const;

export const ProductGroupDtoEnum = z.enum(ProductGroupDto);
export type ProductGroupDtoType = z.infer<typeof ProductGroupDtoEnum>;

/** Which sub-group belongs to which product group is a domain rule, not part of this list. */
export const ProductSubGroupDto = {
  ElectricVehicle: "evb",
  LightMeansOfTransport: "lmt",
  Industrial: "ind",
} as const;

export const ProductSubGroupDtoEnum = z.enum(ProductSubGroupDto);
export type ProductSubGroupDtoType = z.infer<typeof ProductSubGroupDtoEnum>;

/** Shared by the core, product group and product sub-group versions. */
export const EuSemanticVersionDto = {
  v0_1_0: "0.1.0",
  v1_0_0: "1.0.0",
  v0_1_0_Feb27: "0.1.0-feb-27",
  v1_0_0_Feb27: "1.0.0-feb-27",
} as const;

export const EuSemanticVersionDtoEnum = z.enum(EuSemanticVersionDto);
export type EuSemanticVersionDtoType = z.infer<typeof EuSemanticVersionDtoEnum>;

export const EuSemanticCoreDtoSchema = z.strictObject({
  version: EuSemanticVersionDtoEnum,
});
export type EuSemanticCoreDto = z.infer<typeof EuSemanticCoreDtoSchema>;

export const EuSemanticProductGroupDtoSchema = z.strictObject({
  code: ProductGroupDtoEnum,
  version: EuSemanticVersionDtoEnum,
});
export type EuSemanticProductGroupDto = z.infer<typeof EuSemanticProductGroupDtoSchema>;

export const EuSemanticProductSubGroupDtoSchema = z.strictObject({
  code: ProductSubGroupDtoEnum,
  version: EuSemanticVersionDtoEnum,
});
export type EuSemanticProductSubGroupDto = z.infer<typeof EuSemanticProductSubGroupDtoSchema>;

/** Strict at every level, so that a misspelled key is reported instead of silently dropped. */
export const EuSemanticDtoSchema = z.strictObject({
  core: EuSemanticCoreDtoSchema,
  productGroup: EuSemanticProductGroupDtoSchema,
  productSubGroup: EuSemanticProductSubGroupDtoSchema.optional(),
});
export type EuSemanticDto = z.infer<typeof EuSemanticDtoSchema>;
