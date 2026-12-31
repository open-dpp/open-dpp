import type { Connection } from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getConnectionToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { PolicyKeyList } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import { expectMigrationToBeIdempotent } from "../../../test/utils.for.test";
import { generateMongoConfig } from "../../database/config";
import { DateTime } from "../../lib/date-time";
import { PASSPORT_COLLECTION } from "../../passports/infrastructure/passport.schema";
import { LIMITS_COLLECTION } from "../../policy/infrastructure/limit.schema";
import { POLICY_INDEX } from "../../policy/infrastructure/policy.schema";
import { QUOTAS_COLLECTION } from "../../policy/infrastructure/quota.schema";
import { YearlyPassportQuotaMigration } from "./20261229090000-yearly-passport-quota";

const { PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT, AI_TOKEN_QUOTA } = PolicyKeyList;

describe("YearlyPassportQuotaMigration", () => {
  let module: TestingModule;
  let migration: YearlyPassportQuotaMigration;
  let connection: Connection;

  const now = new Date(2026, 11, 29, 9);
  const newYear = new Date(2026, 0, 1);
  const lastMomentOf2025 = new Date(newYear.getTime() - 1);

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => generateMongoConfig(configService),
          inject: [EnvService],
        }),
      ],
      providers: [YearlyPassportQuotaMigration],
    }).compile();

    migration = module.get(YearlyPassportQuotaMigration);
    connection = module.get(getConnectionToken());
    // The migration that ran before this one built both indexes.
    for (const name of [LIMITS_COLLECTION, QUOTAS_COLLECTION]) {
      await collection(name).createIndex(POLICY_INDEX.fields, POLICY_INDEX.options);
    }
  });

  const collection = (name: string) => connection.collection(name);

  beforeEach(async () => {
    vi.spyOn(DateTime, "now").mockReturnValue(now);
    for (const name of [LIMITS_COLLECTION, QUOTAS_COLLECTION, PASSPORT_COLLECTION]) {
      await collection(name).deleteMany({});
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await module.close();
  });

  /** A limit as the previous release stores it. */
  const insertLimit = (organizationId: string, limit: number, count: number, key?: string) =>
    collection(LIMITS_COLLECTION).insertOne({
      _schemaVersion: "1.1.0",
      organizationId,
      key: key ?? PASSPORT_CREATE_LIMIT,
      limit,
      count,
    });

  const insertPassports = async (organizationId: string, ...createdAt: Date[]) => {
    for (const date of createdAt) {
      await collection(PASSPORT_COLLECTION).insertOne({
        // @ts-expect-error passport ids are UUID strings, not ObjectIds
        _id: randomUUID(),
        organizationId,
        createdAt: date,
      });
    }
  };

  /** What `PolicyInitializerService` stores when it runs at startup before the migration. */
  const insertDefaultQuota = (organizationId: string, count = 0) =>
    collection(QUOTAS_COLLECTION).insertOne({
      _schemaVersion: "1.0.0",
      organizationId,
      key: PASSPORT_CREATE_LIMIT,
      limit: 0,
      count,
      period: "year",
      lastSetBack: now,
    });

  const quotasOf = (organizationId: string) =>
    collection(QUOTAS_COLLECTION).find({ organizationId }).toArray();

  /** Runs `change` right after the migration has counted the passports of an Organization. */
  const afterPassportsAreCounted = (change: () => Promise<unknown>) => {
    const passports = collection(PASSPORT_COLLECTION);
    const countDocuments = passports.countDocuments.bind(passports);
    vi.spyOn(passports, "countDocuments").mockImplementationOnce(async (...args) => {
      const counted = await countDocuments(...args);
      await change();
      return counted;
    });
  };

  it("takes the limit over and counts the passports created this year", async () => {
    const organizationId = randomUUID();
    await insertLimit(organizationId, 50, 4);
    await insertPassports(organizationId, new Date(2024, 5, 1), lastMomentOf2025, newYear, now);

    await migration.up();

    expect(await quotasOf(organizationId)).toEqual([
      expect.objectContaining({
        _schemaVersion: "1.0.0",
        key: PASSPORT_CREATE_LIMIT,
        limit: 50,
        count: 2,
        period: "year",
        lastSetBack: now,
      }),
    ]);
  });

  it("counts every organization on its own", async () => {
    const organizationId = randomUUID();
    const otherOrganizationId = randomUUID();
    await insertLimit(organizationId, 50, 0);
    await insertLimit(otherOrganizationId, 0, 3);
    await insertPassports(otherOrganizationId, now, now, now);

    await migration.up();

    expect(await quotasOf(organizationId)).toMatchObject([{ limit: 50, count: 0 }]);
    expect(await quotasOf(otherOrganizationId)).toMatchObject([{ limit: 0, count: 3 }]);
  });

  it("overwrites the default quota that was stored at startup before it ran", async () => {
    const organizationId = randomUUID();
    await insertLimit(organizationId, 50, 1);
    await insertPassports(organizationId, now);
    await insertDefaultQuota(organizationId);

    await migration.up();

    expect(await quotasOf(organizationId)).toMatchObject([{ limit: 50, count: 1 }]);
  });

  it.each([
    { name: "stored at startup", hasQuota: true },
    { name: "not stored yet", hasQuota: false },
  ])(
    "counts a passport that a resumed bulk import creates meanwhile, with a quota that is $name",
    async ({ hasQuota }) => {
      const organizationId = randomUUID();
      await insertLimit(organizationId, 50, 1);
      await insertPassports(organizationId, now);
      if (hasQuota) {
        await insertDefaultQuota(organizationId, 1);
      }
      afterPassportsAreCounted(async () => {
        await insertPassports(organizationId, now);
        if (hasQuota) {
          await collection(QUOTAS_COLLECTION).updateOne({ organizationId }, { $inc: { count: 1 } });
        } else {
          await insertDefaultQuota(organizationId, 2);
        }
      });

      await migration.up();

      expect(await quotasOf(organizationId)).toMatchObject([{ limit: 50, count: 2 }]);
    },
  );

  it("stores the same when it runs again later in the year", async () => {
    const organizationId = randomUUID();
    await insertLimit(organizationId, 50, 1);
    await migration.up();
    const before = await quotasOf(organizationId);
    vi.mocked(DateTime.now).mockReturnValue(new Date(now.getTime() + 60_000));

    await migration.up();

    expect(await quotasOf(organizationId)).toEqual(before);
  });

  it("leaves the other limits and the AI token quota as they are", async () => {
    const organizationId = randomUUID();
    await insertLimit(organizationId, 100, 2500, MEDIA_STORAGE_LIMIT);
    const tokens = {
      organizationId,
      key: AI_TOKEN_QUOTA,
      limit: 1000,
      count: 42,
      period: "month",
      lastSetBack: new Date(2026, 11, 1),
    };
    await collection(QUOTAS_COLLECTION).insertOne({ ...tokens });

    await migration.up();

    expect(await quotasOf(organizationId)).toEqual([expect.objectContaining(tokens)]);
  });

  it("leaves the limit in place, so the previous release still works after a rollback", async () => {
    const organizationId = randomUUID();
    await insertLimit(organizationId, 50, 4);
    const before = await collection(LIMITS_COLLECTION).find().toArray();

    await migration.up();

    expect(await collection(LIMITS_COLLECTION).find().toArray()).toEqual(before);
  });

  it("is idempotent", async () => {
    const organizationId = randomUUID();
    await insertLimit(organizationId, 50, 4);
    await insertLimit(randomUUID(), 0, 0);
    await insertPassports(organizationId, lastMomentOf2025, now);

    await expectMigrationToBeIdempotent(migration, async () => ({
      limits: await collection(LIMITS_COLLECTION).find().sort({ _id: 1 }).toArray(),
      quotas: await collection(QUOTAS_COLLECTION).find().sort({ _id: 1 }).toArray(),
    }));
  });
});
