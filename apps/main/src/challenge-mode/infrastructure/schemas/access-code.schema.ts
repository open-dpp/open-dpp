import process from "node:process";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

const ACCESS_CODE_COLLECTION = "challenge_access_codes";

export const AccessCodeSchemaVersion = {
  v1_0_0: "1.0.0",
} as const;
export type AccessCodeSchemaVersionType =
  (typeof AccessCodeSchemaVersion)[keyof typeof AccessCodeSchemaVersion];

export type AccessCodeDocument = HydratedDocument<AccessCodeDoc>;

/** A one-time code for one Challenge Session. The Challenge Mode module owns this collection. */
@Schema({
  collection: ACCESS_CODE_COLLECTION,
  autoCreate: process.env.NODE_ENV === "test",
  // No __v: the domain parses every document strictly
  versionKey: false,
})
export class AccessCodeDoc {
  @Prop({ required: true })
  _id: string;

  @Prop({ required: true })
  challengeId: string;

  // A start finds its code by this hash, and two codes never share one
  @Prop({ required: true, unique: true })
  codeHash: string;

  @Prop({ required: true })
  hint: string;

  @Prop({ required: true })
  issuedByUserId: string;

  @Prop({ required: true })
  issuedAt: Date;

  @Prop({ required: true })
  expiresAt: Date;

  @Prop({
    required: true,
    default: AccessCodeSchemaVersion.v1_0_0,
    enum: Object.values(AccessCodeSchemaVersion),
    type: String,
  })
  _schemaVersion: AccessCodeSchemaVersionType;
}

export const AccessCodeSchema = SchemaFactory.createForClass(AccessCodeDoc);
