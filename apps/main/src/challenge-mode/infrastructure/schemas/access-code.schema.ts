import process from "node:process";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

const ACCESS_CODE_COLLECTION = "challenge_access_codes";

export const AccessCodeSchemaVersion = {
  v1_0_0: "1.0.0",
} as const;
export type AccessCodeSchemaVersionType =
  (typeof AccessCodeSchemaVersion)[keyof typeof AccessCodeSchemaVersion];

@Schema({ _id: false })
class AccessCodeUseDoc {
  @Prop({ required: true })
  at: Date;

  @Prop({ required: true })
  challengeSessionId: string;
}
const AccessCodeUseDocSchema = SchemaFactory.createForClass(AccessCodeUseDoc);

export type AccessCodeDocument = HydratedDocument<AccessCodeDoc>;

/** A one-time code for one Challenge Session. The Challenge Mode module owns this collection. */
@Schema({
  collection: ACCESS_CODE_COLLECTION,
  autoCreate: process.env.NODE_ENV === "test",
  // No __v: the domain parses every document strictly; the revision below does its job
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

  @Prop({ type: AccessCodeUseDocSchema })
  use?: AccessCodeUseDoc;

  // Counts the saves: 0 on insert, plus one with every later save. A save or delete only succeeds
  // while the stored revision is the one the code was read with, so using it never races a delete.
  @Prop({ type: Number, required: true, default: 0 })
  revision: number;

  @Prop({
    required: true,
    default: AccessCodeSchemaVersion.v1_0_0,
    enum: Object.values(AccessCodeSchemaVersion),
    type: String,
  })
  _schemaVersion: AccessCodeSchemaVersionType;
}

export const AccessCodeSchema = SchemaFactory.createForClass(AccessCodeDoc);
