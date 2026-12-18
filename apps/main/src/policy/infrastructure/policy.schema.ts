import type { CreateIndexesOptions } from "mongodb";
import { Prop, Schema } from "@nestjs/mongoose";
import type { PolicyKey } from "@open-dpp/dto";
import { Document } from "mongoose";

export const PolicyDocSchemaVersion = {
  v1_0_0: "1.0.0",
  /** Limits store the Usage as `count`. */
  v1_1_0: "1.1.0",
} as const;
export type PolicyDocSchemaVersionType =
  (typeof PolicyDocSchemaVersion)[keyof typeof PolicyDocSchemaVersion];

/**
 * An Organization has one policy document per key. Without it, two requests that create the
 * document at the same time would leave two, and each would carry its own Usage. Databases that
 * may already hold such documents get the index from migration
 * `20261213153206-seed-usage-counts`, which builds it with these same options.
 */
export const POLICY_INDEX = {
  fields: { organizationId: 1, key: 1 },
  options: { unique: true },
} as const satisfies {
  fields: Record<string, 1>;
  options: CreateIndexesOptions;
};

/**
 * Fields shared by every per-organization policy document. Not backed by a
 * collection of its own — `LimitDoc` and `QuotaDoc` each map to their own.
 */
@Schema()
export class PolicyDoc extends Document {
  @Prop({ required: true, type: String, enum: Object.values(PolicyDocSchemaVersion) })
  _schemaVersion: PolicyDocSchemaVersionType;

  @Prop({ required: true, type: String })
  key: PolicyKey;

  @Prop({ required: true })
  organizationId: string;

  @Prop({ required: true })
  limit: number;
}
