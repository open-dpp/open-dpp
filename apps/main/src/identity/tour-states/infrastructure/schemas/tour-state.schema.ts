import process from "node:process";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { TourDto, type TourDtoType, TourStatusDto, type TourStatusDtoType } from "@open-dpp/dto";
import { Document } from "mongoose";

export const TOUR_STATE_COLLECTION = "tour_state";

export const TourStateSchemaVersion = {
  v1_0_0: "1.0.0",
} as const;
export type TourStateSchemaVersionType =
  (typeof TourStateSchemaVersion)[keyof typeof TourStateSchemaVersion];

@Schema({ collection: TOUR_STATE_COLLECTION, autoCreate: process.env.NODE_ENV === "test" })
export class TourStateDoc extends Document<string> {
  @Prop({ type: String, required: true })
  declare _id: string;

  @Prop({ type: String, required: true })
  userId: string;

  @Prop({ type: String, required: true, enum: Object.values(TourDto) })
  tour: TourDtoType;

  @Prop({ type: String, required: true, enum: Object.values(TourStatusDto) })
  status: TourStatusDtoType;

  @Prop({ type: Number, required: true })
  version: number;

  @Prop({
    type: String,
    required: true,
    default: TourStateSchemaVersion.v1_0_0,
    enum: Object.values(TourStateSchemaVersion),
  })
  _schemaVersion: TourStateSchemaVersionType;
}

export const TourStateSchema = SchemaFactory.createForClass(TourStateDoc);

// One state per user and tour. The leading userId also serves the queries by user alone.
TourStateSchema.index({ userId: 1, tour: 1 }, { unique: true });
