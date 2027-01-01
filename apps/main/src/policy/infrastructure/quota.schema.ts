import type { QuotaPeriod } from "../domain/quota-period";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { POLICY_INDEX, PolicyDoc } from "./policy.schema";

export const QUOTAS_COLLECTION = "quotas";

@Schema({ collection: QUOTAS_COLLECTION, timestamps: true })
export class QuotaDoc extends PolicyDoc {
  @Prop({ required: true })
  count: number;

  @Prop({ required: true, type: String })
  period: QuotaPeriod;

  @Prop({ required: true })
  lastSetBack: Date;
}

export const QuotaSchema = SchemaFactory.createForClass(QuotaDoc);

QuotaSchema.index(POLICY_INDEX.fields, POLICY_INDEX.options);
