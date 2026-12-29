import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { POLICY_INDEX, PolicyDoc } from "./policy.schema";

export const LIMITS_COLLECTION = "limits";

@Schema({ collection: LIMITS_COLLECTION, timestamps: true })
export class LimitDoc extends PolicyDoc {
  /**
   * The Usage in counted units: passports, Members or bytes of media. Missing on a document that
   * an older release stored; it is then recounted when the document is read.
   */
  @Prop({ required: false, type: Number })
  count?: number;
}

export const LimitSchema = SchemaFactory.createForClass(LimitDoc);

LimitSchema.index(POLICY_INDEX.fields, POLICY_INDEX.options);
