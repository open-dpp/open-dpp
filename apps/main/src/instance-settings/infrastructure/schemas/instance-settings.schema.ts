import process from "node:process";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";
import { ChallengeReplayRetentionDaysSetting } from "../../domain/challenge-replay-retention-days-setting";

export type InstanceSettingsDocument = HydratedDocument<InstanceSettingsSchema>;

export const InstanceSettingsDocVersion = {
  v1_0_0: "1.0.0",
  v1_1_0: "1.1.0",
  v1_2_0: "1.2.0",
  v1_3_0: "1.3.0",
  v1_4_0: "1.4.0",
  v1_5_0: "1.5.0",
} as const;
type InstanceSettingsDocVersionType =
  (typeof InstanceSettingsDocVersion)[keyof typeof InstanceSettingsDocVersion];

@Schema({ collection: "instance_settings", autoCreate: process.env.NODE_ENV === "test" })
export class InstanceSettingsSchema {
  @Prop({ required: true })
  _id: string;

  @Prop({ required: true, default: true })
  signupEnabled: boolean;

  @Prop({ required: true, default: true })
  organizationCreationEnabled: boolean;

  @Prop({ required: true, default: false })
  organizationCreationRequiresVerifiedEmail: boolean;

  @Prop({ required: false, default: null, type: String })
  permalinkBaseUrl: string | null;

  @Prop({ required: true, default: false })
  challengeModeEnabled: boolean;

  @Prop({ required: false, default: null, type: String })
  challengeRecordingController: string | null;

  @Prop({ required: false, default: null, type: String })
  challengePrivacyNoticeUrl: string | null;

  @Prop({ required: true, default: ChallengeReplayRetentionDaysSetting.DEFAULT_DAYS })
  challengeReplayRetentionDays: number;

  @Prop({
    required: true,
    default: InstanceSettingsDocVersion.v1_5_0,
    enum: Object.values(InstanceSettingsDocVersion),
    type: String,
  })
  _schemaVersion: InstanceSettingsDocVersionType;
}

export const InstanceSettingsMongooseSchema = SchemaFactory.createForClass(InstanceSettingsSchema);
