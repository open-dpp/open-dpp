import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";
import {
  EnvironmentDoc,
  EnvironmentSchema,
} from "../../aas/infrastructure/schemas/environment.schema";
import {
  DigitalProductDocumentStatusChangeDbSchema,
  DigitalProductDocumentStatusChangeDoc,
} from "../../digital-product-document/infrastructure/digital-product-document-status-change-db.schema";
import {
  EuSemanticDbSchema,
  EuSemanticDoc,
} from "../../digital-product-document/infrastructure/eu-semantic-db.schema";

export const TemplateDocVersion = {
  v1_0_0: "1.0.0",
  v1_1_0: "1.1.0",
  v1_2_0: "1.2.0",
  v1_3_0: "1.3.0",
  v1_4_0: "1.4.0",
} as const;
type TemplateDocVersionType = (typeof TemplateDocVersion)[keyof typeof TemplateDocVersion];

@Schema({ collection: "templates" })
export class TemplateDoc extends Document<string> {
  @Prop({
    default: TemplateDocVersion.v1_0_0,
    enum: Object.values(TemplateDocVersion),
    type: String,
  })
  _schemaVersion: TemplateDocVersionType;

  @Prop({ type: String, required: true })
  declare _id: string;

  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: EnvironmentSchema, required: true })
  environment: EnvironmentDoc;

  @Prop({ required: true, immutable: true })
  createdAt: Date;

  @Prop({ required: true })
  updatedAt: Date;

  @Prop({ type: DigitalProductDocumentStatusChangeDbSchema, required: true })
  lastStatusChange: DigitalProductDocumentStatusChangeDoc;

  @Prop({ type: EuSemanticDbSchema, required: false })
  euSemantic?: EuSemanticDoc;
}

export const TemplateSchema = SchemaFactory.createForClass(TemplateDoc);
TemplateSchema.index({ organizationId: 1, createdAt: -1, _id: -1 });
