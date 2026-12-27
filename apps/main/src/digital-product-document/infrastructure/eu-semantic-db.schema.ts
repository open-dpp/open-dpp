import type {
  EuSemanticVersionDtoType,
  ProductGroupDtoType,
  ProductSubGroupDtoType,
} from "@open-dpp/dto";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { EuSemanticVersionDto, ProductGroupDto, ProductSubGroupDto } from "@open-dpp/dto";

// No `_id` on any level and no defaults: what is loaded must be exactly what was stored.
const versionProp = {
  type: String,
  enum: Object.values(EuSemanticVersionDto),
  required: true,
};

@Schema({ _id: false, id: false })
export class EuSemanticCoreDoc {
  @Prop(versionProp)
  version: EuSemanticVersionDtoType;
}
const EuSemanticCoreDbSchema = SchemaFactory.createForClass(EuSemanticCoreDoc);

@Schema({ _id: false, id: false })
export class EuSemanticProductGroupDoc {
  @Prop({ type: String, enum: Object.values(ProductGroupDto), required: true })
  code: ProductGroupDtoType;

  @Prop(versionProp)
  version: EuSemanticVersionDtoType;
}
const EuSemanticProductGroupDbSchema = SchemaFactory.createForClass(EuSemanticProductGroupDoc);

@Schema({ _id: false, id: false })
export class EuSemanticProductSubGroupDoc {
  @Prop({ type: String, enum: Object.values(ProductSubGroupDto), required: true })
  code: ProductSubGroupDtoType;

  @Prop(versionProp)
  version: EuSemanticVersionDtoType;
}
const EuSemanticProductSubGroupDbSchema = SchemaFactory.createForClass(
  EuSemanticProductSubGroupDoc,
);

@Schema({ _id: false, id: false })
export class EuSemanticDoc {
  @Prop({ type: EuSemanticCoreDbSchema, required: true })
  core: EuSemanticCoreDoc;

  @Prop({ type: EuSemanticProductGroupDbSchema, required: true })
  productGroup: EuSemanticProductGroupDoc;

  @Prop({ type: EuSemanticProductSubGroupDbSchema, required: false })
  productSubGroup?: EuSemanticProductSubGroupDoc;
}
export const EuSemanticDbSchema = SchemaFactory.createForClass(EuSemanticDoc);
