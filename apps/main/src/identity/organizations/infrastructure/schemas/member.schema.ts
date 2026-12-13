import type { MemberRoleType } from "../../domain/member-role.enum";
import process from "node:process";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Schema as MongooseSchema, SchemaTypes, Types } from "mongoose";
import { MemberRole } from "../../domain/member-role.enum";

export type MemberDocument = HydratedDocument<Member>;

/** better-auth creates and names this collection. */
export const MEMBER_COLLECTION = "member";

@Schema({ collection: MEMBER_COLLECTION, autoCreate: process.env.NODE_ENV === "test" })
export class Member {
  @Prop({ type: SchemaTypes.ObjectId, required: true })
  _id: Types.ObjectId;

  // Better Auth stores userId as ObjectId
  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  userId: Types.ObjectId | string;

  // Better Auth stores organizationId as ObjectId
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId: Types.ObjectId;

  @Prop({ required: true, enum: Object.values(MemberRole), type: String })
  role: MemberRoleType;

  @Prop({ required: true })
  createdAt: Date;
}

export const MemberSchema = SchemaFactory.createForClass(Member);
MemberSchema.index({ organizationId: 1 });
