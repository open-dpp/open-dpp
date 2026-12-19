import { ValueError } from "@open-dpp/exception";
import {
  EuSemanticVersionDtoEnum,
  ProductGroupDto,
  ProductGroupDtoEnum,
  ProductGroupDtoType,
  ProductSubGroupDto,
  ProductSubGroupDtoEnum,
  ProductSubGroupDtoType,
} from "@open-dpp/dto";
import { z } from "zod";

const CoreSchema = z.strictObject({
  version: EuSemanticVersionDtoEnum,
});
type Core = z.infer<typeof CoreSchema>;

const ProductGroupSchema = z.strictObject({
  code: ProductGroupDtoEnum,
  version: EuSemanticVersionDtoEnum,
});
type ProductGroup = z.infer<typeof ProductGroupSchema>;

const ProductSubGroupSchema = z.strictObject({
  code: ProductSubGroupDtoEnum,
  version: EuSemanticVersionDtoEnum,
});
type ProductSubGroup = z.infer<typeof ProductSubGroupSchema>;

export const EuSemanticSchema = z.strictObject({
  core: CoreSchema,
  productGroup: ProductGroupSchema,
  productSubGroup: ProductSubGroupSchema.optional(),
});
export type EuSemanticPlain = z.infer<typeof EuSemanticSchema>;

const subGroupsOfProductGroup: Record<ProductGroupDtoType, readonly ProductSubGroupDtoType[]> = {
  [ProductGroupDto.Battery]: [
    ProductSubGroupDto.ElectricVehicle,
    ProductSubGroupDto.LightMeansOfTransport,
    ProductSubGroupDto.Industrial,
  ],
  [ProductGroupDto.Textile]: [],
  [ProductGroupDto.IronSteel]: [],
};

/**
 * Self-declared record of the EU semantic model a template or passport originated from.
 * It states origin only and is therefore never changed after creation.
 */
export class EuSemantic {
  private constructor(
    public readonly core: Readonly<Core>,
    public readonly productGroup: Readonly<ProductGroup>,
    public readonly productSubGroup: Readonly<ProductSubGroup> | null,
  ) {}

  static create(data: EuSemanticPlain): EuSemantic {
    const { core, productGroup, productSubGroup } = data;
    if (productSubGroup) {
      assertSubGroupBelongsTo(productSubGroup.code, productGroup.code);
    }
    return new EuSemantic(
      { ...core },
      { ...productGroup },
      productSubGroup ? { ...productSubGroup } : null,
    );
  }

  /** For documents and files, where the marking is optional. */
  static createIfPresent(data: EuSemanticPlain | undefined): EuSemantic | null {
    return data ? EuSemantic.create(data) : null;
  }

  static fromPlain(data: unknown): EuSemantic {
    return EuSemantic.create(EuSemanticSchema.parse(data));
  }

  toPlain(): EuSemanticPlain {
    return {
      core: { ...this.core },
      productGroup: { ...this.productGroup },
      ...(this.productSubGroup && { productSubGroup: { ...this.productSubGroup } }),
    };
  }
}

function assertSubGroupBelongsTo(
  subGroup: ProductSubGroupDtoType,
  group: ProductGroupDtoType,
): void {
  if (!subGroupsOfProductGroup[group].includes(subGroup)) {
    throw new ValueError(
      `Product sub-group "${subGroup}" does not belong to product group "${group}"`,
    );
  }
}
