import process from "node:process";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import type { HydratedDocument } from "mongoose";

const REPLAY_BATCH_COLLECTION = "challenge_replay_batches";

export const ReplayBatchSchemaVersion = {
  v1_0_0: "1.0.0",
} as const;
export type ReplayBatchSchemaVersionType =
  (typeof ReplayBatchSchemaVersion)[keyof typeof ReplayBatchSchemaVersion];

export type ReplayBatchDocument = HydratedDocument<ReplayBatchDoc>;

/**
 * One uploaded batch of a Replay. The Challenge Mode module owns this collection. Whatever deletes
 * a Challenge Session's data deletes its batches in the same transaction.
 */
@Schema({
  collection: REPLAY_BATCH_COLLECTION,
  autoCreate: process.env.NODE_ENV === "test",
  versionKey: false,
})
export class ReplayBatchDoc {
  @Prop({ required: true })
  _id: string;

  @Prop({ required: true })
  challengeSessionId: string;

  @Prop({ required: true })
  tabId: string;

  @Prop({ required: true })
  segmentId: string;

  @Prop({ required: true })
  number: number;

  // One JSON text: rrweb's events may hold keys that are no valid MongoDB field names
  @Prop({ required: true })
  eventsJson: string;

  @Prop({ required: true })
  eventCount: number;

  @Prop({ required: true })
  bytes: number;

  @Prop({ required: true })
  firstEventAt: Date;

  @Prop({ required: true })
  lastEventAt: Date;

  @Prop({ required: true })
  sentAt: Date;

  @Prop({ required: true })
  receivedAt: Date;

  @Prop({
    required: true,
    default: ReplayBatchSchemaVersion.v1_0_0,
    enum: Object.values(ReplayBatchSchemaVersion),
    type: String,
  })
  _schemaVersion: ReplayBatchSchemaVersionType;
}

export const ReplayBatchSchema = SchemaFactory.createForClass(ReplayBatchDoc);

// Stores each batch once, and serves a Challenge Session's batches and one segment's in order
ReplayBatchSchema.index({ challengeSessionId: 1, segmentId: 1, number: 1 }, { unique: true });
// Finds the Challenge Session that holds a segment, whichever cookie a batch comes with
ReplayBatchSchema.index({ segmentId: 1 });
