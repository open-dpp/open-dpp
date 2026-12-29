import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export const PENDING_IP_CHECK_COLLECTION = "traceability_event_ip_checks";

export const PendingIpCheckSchemaVersion = {
  v1_0_0: "1.0.0",
} as const;

export type PendingIpCheckSchemaVersion_TYPE =
  (typeof PendingIpCheckSchemaVersion)[keyof typeof PendingIpCheckSchemaVersion];

/**
 * The check of an event's ip that is not finished: whether the User of the event still exists
 * has to be looked up, because an event keeps its ip only as long as its User exists. It is
 * stored in one transaction with the event and removed after the lookup, so the lookup is still
 * owed when it fails or the process dies before it.
 */
@Schema({ collection: PENDING_IP_CHECK_COLLECTION })
export class PendingIpCheckDocument extends Document {
  /** The id of the event. */
  @Prop({ required: true })
  // @ts-expect-error uses mongo id
  _id: string;

  @Prop({
    default: PendingIpCheckSchemaVersion.v1_0_0,
    enum: Object.values(PendingIpCheckSchemaVersion),
    type: String,
  })
  _schemaVersion: PendingIpCheckSchemaVersion_TYPE;

  /** The id of the User of the event. */
  @Prop({ required: true })
  userId: string;

  @Prop({ required: true })
  createdAt: Date;
}

export const PendingIpCheckSchema = SchemaFactory.createForClass(PendingIpCheckDocument);
