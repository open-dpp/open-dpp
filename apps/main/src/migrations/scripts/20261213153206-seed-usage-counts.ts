import type { AnyBulkWriteOperation, Document, ObjectId } from "mongodb";
import type { Collection, Connection } from "mongoose";
import { Injectable, Logger } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { type PolicyKey, PolicyKeyList } from "@open-dpp/dto";
import _ from "lodash";
import { MEMBER_COLLECTION } from "../../identity/organizations/infrastructure/schemas/member.schema";
import { MEDIA_COLLECTION } from "../../media/infrastructure/media.schema";
import { PASSPORT_COLLECTION } from "../../passports/infrastructure/passport.schema";
import { LIMITS_COLLECTION } from "../../policy/infrastructure/limit.schema";
import { POLICY_INDEX, PolicyDocSchemaVersion } from "../../policy/infrastructure/policy.schema";
import { QUOTAS_COLLECTION } from "../../policy/infrastructure/quota.schema";
import { Migration } from "../domain/migration";

const BULK_WRITE_SIZE = 1000;

interface PolicyDocument {
  _id: ObjectId;
  organizationId: string;
  key: string;
}

interface LimitDocument extends PolicyDocument {
  /** Missing on a limit of the previous release. */
  count?: number | null;
}

/** Counts the Usage of every Organization in one pass over a collection. */
interface UsageSourceQuery {
  collection: string;
  pipeline: Document[];
}

/**
 * How the Usage of each limit is counted from the source data, grouped by organization id. Each
 * counts what the usage source of its module counts for one Organization: passports, bytes of
 * media, and Members whose organization is stored as an ObjectId, as better-auth stores it.
 */
const USAGE_SOURCE_QUERIES: Partial<Record<PolicyKey, UsageSourceQuery>> = {
  [PolicyKeyList.PASSPORT_CREATE_LIMIT]: {
    collection: PASSPORT_COLLECTION,
    pipeline: [{ $group: { _id: "$organizationId", usage: { $sum: 1 } } }],
  },
  [PolicyKeyList.MEDIA_STORAGE_LIMIT]: {
    collection: MEDIA_COLLECTION,
    pipeline: [{ $group: { _id: "$ownedByOrganizationId", usage: { $sum: "$size" } } }],
  },
  [PolicyKeyList.ORGANIZATION_MEMBER_LIMIT]: {
    collection: MEMBER_COLLECTION,
    pipeline: [
      { $match: { organizationId: { $type: "objectId" } } },
      { $group: { _id: { $toString: "$organizationId" }, usage: { $sum: 1 } } },
    ],
  },
};

/**
 * #856: the Usage of a limit (passports, bytes of media, Members) is stored on its policy
 * document as `count`, instead of being counted on every request. This migration stores it for
 * the limits that exist, in three steps:
 *
 * 1. An Organization has one policy document per key. Two requests that created it at the same
 *    time could leave several before. Of those, the oldest stays, in `limits` and in `quotas`.
 * 2. It builds the unique index on `(organizationId, key)` that keeps it that way. Mongoose
 *    builds the schema's indexes on its own at startup, but only once: the build fails while the
 *    collection still holds several documents of a key, and it is never tried again. Whichever
 *    of the two runs first, the index ends up in place. Both use the same index options.
 * 3. It sets `count` on every limit from the source data and `_schemaVersion` to `1.1.0`. A limit
 *    whose `count` changes while the migration counts is left as it is. A bulk import that was
 *    interrupted resumes at startup, next to the migration, and the Usage it stores with a new
 *    passport is newer than what the migration counted.
 *
 * Writes to the raw collections. The previous release ignores `count`, so it can still read the
 * limits; a quota keeps its fields. A limit that the previous release creates after a rollback has
 * no `count` and is recounted when it is read. The counts of the other limits then miss every
 * write the previous release made, until `POST /policies/organizations/:id/recount` is called.
 */
@Injectable()
export class SeedUsageCountsMigration implements Migration {
  readonly id = "20261213153206-seed-usage-counts";
  private readonly logger = new Logger(SeedUsageCountsMigration.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async up(): Promise<void> {
    for (const name of [LIMITS_COLLECTION, QUOTAS_COLLECTION]) {
      const policies = this.connection.collection<PolicyDocument>(name);
      const removedCount = await this.removeFurtherPoliciesOfKeys(policies);
      this.logger.log(`Removed ${removedCount} further documents of a key from ${name}`);
      await policies.createIndex(POLICY_INDEX.fields, POLICY_INDEX.options);
    }
    const { seededCount, skippedCount } = await this.seedUsageOfLimits();
    this.logger.log(
      `Stored the usage of ${seededCount} limits; left ${skippedCount} whose usage changed in the meantime`,
    );
  }

  /**
   * Keeps the oldest document of each organization and key, which is the one with the lowest id.
   * Returns how many were removed.
   */
  private async removeFurtherPoliciesOfKeys(policies: Collection<PolicyDocument>): Promise<number> {
    const groups = await policies
      .aggregate<{ further: ObjectId[] }>([
        {
          $group: {
            _id: { organizationId: "$organizationId", key: "$key" },
            kept: { $min: "$_id" },
            ids: { $push: "$_id" },
          },
        },
        {
          $project: {
            further: { $filter: { input: "$ids", cond: { $ne: ["$$this", "$kept"] } } },
          },
        },
        { $match: { "further.0": { $exists: true } } },
      ])
      .toArray();
    const furtherIds = groups.flatMap((group) => group.further);
    if (furtherIds.length === 0) {
      return 0;
    }
    const { deletedCount } = await policies.deleteMany({ _id: { $in: furtherIds } });
    return deletedCount;
  }

  /**
   * Returns how many limits got their Usage, and how many were skipped because their Usage was
   * no longer the one read here before the source data was counted.
   */
  private async seedUsageOfLimits(): Promise<{ seededCount: number; skippedCount: number }> {
    const limits = this.connection.collection<LimitDocument>(LIMITS_COLLECTION);
    // Read before the source data is counted: a `count` that is still the same at the write
    // below was not changed by a write that the counting may have missed.
    const stored = await limits
      .find({}, { projection: { organizationId: 1, key: 1, count: 1 } })
      .toArray();
    const usageOfKey = new Map<string, ReadonlyMap<string, number>>();
    for (const [key, query] of Object.entries(USAGE_SOURCE_QUERIES)) {
      usageOfKey.set(key, await this.countUsagePerOrganization(query));
    }

    const updates: AnyBulkWriteOperation<LimitDocument>[] = stored
      // a key that is no limit of this release has no Usage to store
      .filter((limit) => usageOfKey.has(limit.key))
      .map((limit) => ({
        updateOne: {
          // `null` also matches a document without the field
          filter: { _id: limit._id, count: limit.count ?? null },
          update: {
            $set: {
              count: usageOfKey.get(limit.key)?.get(limit.organizationId) ?? 0,
              _schemaVersion: PolicyDocSchemaVersion.v1_1_0,
            },
          },
        },
      }));
    let seededCount = 0;
    for (const batch of _.chunk(updates, BULK_WRITE_SIZE)) {
      seededCount += (await limits.bulkWrite(batch, { ordered: false })).matchedCount;
    }
    return { seededCount, skippedCount: updates.length - seededCount };
  }

  private async countUsagePerOrganization(
    query: UsageSourceQuery,
  ): Promise<ReadonlyMap<string, number>> {
    const usages = await this.connection
      .collection(query.collection)
      .aggregate<{ _id: string; usage: number }>(query.pipeline)
      .toArray();
    return new Map(usages.map(({ _id, usage }) => [_id, usage]));
  }
}
