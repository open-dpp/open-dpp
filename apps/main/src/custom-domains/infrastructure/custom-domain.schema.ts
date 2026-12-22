import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export const CUSTOM_DOMAIN_COLLECTION = "custom_domains";

export const CustomDomainDocVersion = {
  v1_0_0: "1.0.0",
} as const;

type CustomDomainDocVersionType =
  (typeof CustomDomainDocVersion)[keyof typeof CustomDomainDocVersion];

@Schema({ collection: CUSTOM_DOMAIN_COLLECTION })
export class CustomDomainDoc extends Document<string> {
  @Prop({
    default: CustomDomainDocVersion.v1_0_0,
    enum: Object.values(CustomDomainDocVersion),
    type: String,
  })
  _schemaVersion: CustomDomainDocVersionType;

  @Prop({ type: String, required: true })
  declare _id: string;

  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  hostname: string;

  @Prop({ type: Date, default: null })
  dnsVerifiedAt: Date | null;

  @Prop({ type: Date, default: null })
  activatedAt: Date | null;

  @Prop({ type: Date, default: null })
  releasedAt: Date | null;

  @Prop({ type: Date, required: true, immutable: true })
  createdAt: Date;

  @Prop({ type: Date, required: true })
  updatedAt: Date;
}

export const CustomDomainSchema = SchemaFactory.createForClass(CustomDomainDoc);

// One document per hostname, a released one included: the first organization to enter it has it.
CustomDomainSchema.index({ hostname: 1 }, { unique: true });
// One domain per organization. Released ones do not count, so their number is not limited.
CustomDomainSchema.index(
  { organizationId: 1 },
  { unique: true, partialFilterExpression: { releasedAt: { $type: "null" } } },
);
