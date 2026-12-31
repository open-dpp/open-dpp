import type { Connection } from "mongoose";
import { Injectable, Logger } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { PolicyKeyList } from "@open-dpp/dto";
import { DateTime } from "../../lib/date-time";
import { PASSPORT_COLLECTION } from "../../passports/infrastructure/passport.schema";
import { startOfPeriod } from "../../policy/domain/quota-period";
import { LIMITS_COLLECTION } from "../../policy/infrastructure/limit.schema";
import { PolicyDocSchemaVersion } from "../../policy/infrastructure/policy.schema";
import { QUOTAS_COLLECTION } from "../../policy/infrastructure/quota.schema";
import { Migration } from "../domain/migration";

const KEY = PolicyKeyList.PASSPORT_CREATE_LIMIT;
const PERIOD = "year";

/**
 * #1327: the cap on passports becomes a yearly Quota. For every Organization with a passport
 * limit, this copies the limit from `limits` to `quotas` and sets the Usage to the number of
 * passports created in the current year.
 *
 * It overwrites the limit and the count of a quota that exists. `PolicyInitializerService` and a
 * resumed bulk import also run at startup and may have stored one before. An Organization without a passport limit gets its
 * quota from the default, as every new Organization does.
 *
 * Each Organization is handled in a transaction of its own. A bulk import that was interrupted
 * resumes at startup, next to the migration: when it changes the Usage in the meantime, MongoDB
 * aborts the transaction, and the passports are counted again.
 *
 * Writes to the raw collections. The documents in `limits` stay as they are, so the previous
 * release finds its passport limits after a rollback. Their Usage then misses what this release
 * wrote, until `POST /policies/organizations/:id/recount` is called.
 */
@Injectable()
export class YearlyPassportQuotaMigration implements Migration {
  readonly id = "20261229090000-yearly-passport-quota";
  private readonly logger = new Logger(YearlyPassportQuotaMigration.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async up(): Promise<void> {
    const limits = await this.connection
      .collection<{ organizationId: string; limit: number }>(LIMITS_COLLECTION)
      .find({ key: KEY }, { projection: { organizationId: 1, limit: 1 } })
      .toArray();

    for (const { organizationId, limit } of limits) {
      await this.storeQuota(organizationId, limit);
    }
    this.logger.log(`Turned ${limits.length} passport limits into yearly quotas`);
  }

  private async storeQuota(organizationId: string, limit: number): Promise<void> {
    const now = DateTime.now();
    const yearStart = startOfPeriod(PERIOD, now);
    const quotas = this.connection.collection<{ lastSetBack: Date }>(QUOTAS_COLLECTION);
    await this.connection.transaction(async (session) => {
      const count = await this.connection
        .collection(PASSPORT_COLLECTION)
        .countDocuments({ organizationId, createdAt: { $gte: yearStart } }, { session });
      const stored = await quotas.findOne({ organizationId, key: KEY }, { session });
      await quotas.updateOne(
        { organizationId, key: KEY },
        {
          $set: {
            _schemaVersion: PolicyDocSchemaVersion.v1_0_0,
            limit,
            count,
            period: PERIOD,
            // Any moment of this year does. Not its first one: with another time zone (`TZ`) that
            // could lie in the year before, and the count would start over.
            lastSetBack: stored && stored.lastSetBack >= yearStart ? stored.lastSetBack : now,
          },
          $setOnInsert: { createdAt: now, updatedAt: now },
        },
        { upsert: true, session },
      );
    });
  }
}
