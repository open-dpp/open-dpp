import type { PassportEditingModeType } from "../../digital-product-document/domain/editing-mode";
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
import { PassportEditingMode } from "../../digital-product-document/domain/editing-mode";

export const PassportDocVersion = {
  v1_0_0: "1.0.0",
  v1_1_0: "1.1.0",
  v1_2_0: "1.2.0",
  v1_3_0: "1.3.0",
} as const;
type PassportDocVersionType = (typeof PassportDocVersion)[keyof typeof PassportDocVersion];

export const PASSPORT_COLLECTION = "passports";

@Schema({ collection: PASSPORT_COLLECTION })
export class PassportDoc extends Document<string> {
  @Prop({
    default: PassportDocVersion.v1_0_0,
    enum: Object.values(PassportDocVersion),
    type: String,
  })
  _schemaVersion: PassportDocVersionType;

  @Prop({ type: String, required: true })
  declare _id: string;

  @Prop({ type: String, required: false })
  templateId: string | null;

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

  @Prop({
    type: String,
    enum: Object.values(PassportEditingMode),
    default: PassportEditingMode.Full,
  })
  editingMode: PassportEditingModeType;

  @Prop({ type: EuSemanticDbSchema, required: false })
  euSemantic?: EuSemanticDoc;
}

export const PassportSchema = SchemaFactory.createForClass(PassportDoc);
PassportSchema.index({ organizationId: 1, createdAt: 1 });
