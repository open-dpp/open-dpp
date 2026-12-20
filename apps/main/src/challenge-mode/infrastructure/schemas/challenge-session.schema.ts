import process from "node:process";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { DisplayLanguageEnum, type DisplayLanguageType } from "@open-dpp/dto";
import { HydratedDocument, Schema as MongooseSchema } from "mongoose";
import type { ChallengeSessionEntry } from "../../domain/challenge-session-entry";
import {
  type ChallengeSessionEndReason,
  ChallengeSessionEndReasonEnum,
  type ReplayDeleter,
  ReplayDeleterEnum,
} from "../../domain/challenge-session";

const CHALLENGE_SESSION_COLLECTION = "challenge_sessions";

export const ChallengeSessionSchemaVersion = {
  v1_0_0: "1.0.0",
  /** The name became optional and `replayDeletion` was added: withdrawal deletes the name. */
  v1_1_0: "1.1.0",
} as const;
export type ChallengeSessionSchemaVersionType =
  (typeof ChallengeSessionSchemaVersion)[keyof typeof ChallengeSessionSchemaVersion];

@Schema({ _id: false })
class ConsentDoc {
  @Prop({ required: true })
  text: string;

  @Prop({ required: true })
  givenAt: Date;
}
const ConsentDocSchema = SchemaFactory.createForClass(ConsentDoc);

@Schema({ _id: false })
class ChallengeSessionEndDoc {
  @Prop({ required: true })
  at: Date;

  @Prop({ required: true, enum: ChallengeSessionEndReasonEnum.options, type: String })
  reason: ChallengeSessionEndReason;
}
const ChallengeSessionEndDocSchema = SchemaFactory.createForClass(ChallengeSessionEndDoc);

@Schema({ _id: false })
class ReplayCutOffDoc {
  @Prop({ required: true })
  at: Date;

  @Prop({ required: true })
  tabId: string;

  @Prop({ required: true })
  segmentId: string;
}
const ReplayCutOffDocSchema = SchemaFactory.createForClass(ReplayCutOffDoc);

@Schema({ _id: false })
class ReplaySummaryDoc {
  @Prop({ required: true })
  bytes: number;

  @Prop({ required: true })
  batchCount: number;

  @Prop({ required: true })
  firstEventAt: Date;

  @Prop({ required: true })
  lastEventAt: Date;

  @Prop({ type: ReplayCutOffDocSchema })
  cutOff?: ReplayCutOffDoc;
}
const ReplaySummaryDocSchema = SchemaFactory.createForClass(ReplaySummaryDoc);

@Schema({ _id: false })
class ReplayDeletionDoc {
  @Prop({ required: true })
  at: Date;

  @Prop({ required: true, enum: ReplayDeleterEnum.options, type: String })
  by: ReplayDeleter;
}
const ReplayDeletionDocSchema = SchemaFactory.createForClass(ReplayDeletionDoc);

export type ChallengeSessionDocument = HydratedDocument<ChallengeSessionDoc>;

/** One Participant's run through one Challenge. The Challenge Mode module owns this collection. */
@Schema({
  collection: CHALLENGE_SESSION_COLLECTION,
  autoCreate: process.env.NODE_ENV === "test",
  // The revision below does the job of Mongoose's version key
  versionKey: false,
})
export class ChallengeSessionDoc {
  @Prop({ required: true })
  _id: string;

  @Prop({ required: true })
  challengeId: string;

  // Deleted with the Replay
  @Prop({ type: String })
  participantName?: string;

  @Prop({ required: true, enum: DisplayLanguageEnum.options, type: String })
  language: DisplayLanguageType;

  @Prop({ required: true, type: ConsentDocSchema })
  consent: ConsentDoc;

  @Prop({ required: true })
  startedAt: Date;

  @Prop({ required: true })
  deletionDate: Date;

  // A request finds its Challenge Session by the hash of its Challenge cookie's token
  @Prop({ required: true, unique: true })
  cookieTokenHash: string;

  @Prop({ type: Date })
  preparedAt?: Date;

  // An Organization's owner finds the Challenge Session that binds the Organization
  @Prop({ type: String, index: true })
  userId?: string;

  @Prop({ type: String })
  organizationId?: string;

  @Prop({ type: ChallengeSessionEndDocSchema })
  end?: ChallengeSessionEndDoc;

  // One shape per entry kind; the domain checks every entry with its Zod schema on read and write
  @Prop({ type: [MongooseSchema.Types.Mixed], required: true, default: [] })
  entries: ChallengeSessionEntry[];

  // Absent until the first batch of the Replay is stored; the batches live in their own collection
  @Prop({ type: ReplaySummaryDocSchema })
  replay?: ReplaySummaryDoc;

  // Set once the Participant withdrew or an instance admin deleted the Replay
  @Prop({ type: ReplayDeletionDocSchema })
  replayDeletion?: ReplayDeletionDoc;

  // Counts the saves: 0 on insert, plus one with every later save. A save only succeeds while the
  // stored revision is the one the Challenge Session was read with.
  @Prop({ type: Number, required: true, default: 0 })
  revision: number;

  @Prop({
    required: true,
    default: ChallengeSessionSchemaVersion.v1_1_0,
    enum: Object.values(ChallengeSessionSchemaVersion),
    type: String,
  })
  _schemaVersion: ChallengeSessionSchemaVersionType;
}

export const ChallengeSessionSchema = SchemaFactory.createForClass(ChallengeSessionDoc);
