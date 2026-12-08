import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export const PENDING_IP_ERASURE_COLLECTION = "traceability_event_ip_erasures";

export const PendingIpErasureSchemaVersion = {
  v1_0_0: "1.0.0",
} as const;

export type PendingIpErasureSchemaVersion_TYPE =
  (typeof PendingIpErasureSchemaVersion)[keyof typeof PendingIpErasureSchemaVersion];

/**
 * The ip erasure of a deleted User that is not finished: the ips of their events have to be
 * cleared again after the commit of the deletion. It is stored in the transaction of the
 * deletion and kept for a grace period after it, so a pass is still owed when the process dies,
 * a pass fails, or a request already in flight stores one more event.
 */
@Schema({ collection: PENDING_IP_ERASURE_COLLECTION })
export class PendingIpErasureDocument extends Document {
  /** The id of the deleted User. */
  @Prop({ required: true })
  // @ts-expect-error uses mongo id
  _id: string;

  @Prop({
    default: PendingIpErasureSchemaVersion.v1_0_0,
    enum: Object.values(PendingIpErasureSchemaVersion),
    type: String,
  })
  _schemaVersion: PendingIpErasureSchemaVersion_TYPE;

  @Prop({ required: true })
  createdAt: Date;
}

export const PendingIpErasureSchema = SchemaFactory.createForClass(PendingIpErasureDocument);
