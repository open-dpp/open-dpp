import process from "node:process";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, InferSchemaType } from "mongoose";

export type SessionDocument = HydratedDocument<Session>;

// Collection is created and named by better-auth; keep in sync with its modelName config.
export const SESSION_COLLECTION = "session";

@Schema({ collection: SESSION_COLLECTION, autoCreate: process.env.NODE_ENV === "test" })
export class Session {
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ required: true })
  userId: string;

  @Prop({ required: true, unique: true })
  token: string;

  @Prop({ required: true })
  expiresAt: Date;

  @Prop({ type: String })
  ipAddress?: string | null;

  @Prop({ type: String })
  userAgent?: string | null;

  @Prop({ required: true })
  createdAt: Date;

  @Prop({ required: true })
  updatedAt: Date;

  @Prop({ type: String })
  activeOrganizationId: string | null;

  @Prop({ type: String })
  activeTeamId: string | null;
}

export const SessionSchema = SchemaFactory.createForClass(Session);
export type SessionSchemaType = InferSchemaType<typeof SessionSchema>;

// Indexes
// The app does not register this schema with Mongoose, so these declarations build nothing at
// runtime: the migration 20261130093941-create-session-indexes creates them. Keep both in sync.
// Token index is already defined via @Prop({ unique: true })
SessionSchema.index({ userId: 1 });
// TTL: MongoDB deletes a session once its expiresAt has passed.
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
