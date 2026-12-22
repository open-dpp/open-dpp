import type { Connection } from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getConnectionToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { PolicyKeyList } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import { ObjectId } from "mongodb";
import { expectMigrationToBeIdempotent } from "../../../test/utils.for.test";
import { generateMongoConfig } from "../../database/config";
import { MEMBER_COLLECTION } from "../../identity/organizations/infrastructure/schemas/member.schema";
import { MEDIA_COLLECTION } from "../../media/infrastructure/media.schema";
import { PASSPORT_COLLECTION } from "../../passports/infrastructure/passport.schema";
import { LIMITS_COLLECTION } from "../../policy/infrastructure/limit.schema";
import { QUOTAS_COLLECTION } from "../../policy/infrastructure/quota.schema";
import { SeedUsageCountsMigration } from "./20261213153206-seed-usage-counts";

const { PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT, ORGANIZATION_MEMBER_LIMIT, AI_TOKEN_QUOTA } =
  PolicyKeyList;
const POLICY_INDEX_KEY = { organizationId: 1, key: 1 };

describe("SeedUsageCountsMigration", () => {
  let module: TestingModule;
  let migration: SeedUsageCountsMigration;
  let connection: Connection;

  beforeAll(async () => {
    // No policy model is registered: its automatic index build would race the duplicates these
    // tests insert.
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => generateMongoConfig(configService),
          inject: [EnvService],
        }),
      ],
      providers: [SeedUsageCountsMigration],
    }).compile();

    migration = module.get(SeedUsageCountsMigration);
    connection = module.get(getConnectionToken());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await module.close();
  });

  const collection = (name: string) => connection.collection(name);

  beforeEach(async () => {
    // Indexes outlive `deleteMany`, so every test starts without the collections.
    for (const name of [
      LIMITS_COLLECTION,
      QUOTAS_COLLECTION,
      PASSPORT_COLLECTION,
      MEDIA_COLLECTION,
      MEMBER_COLLECTION,
    ]) {
      const existing = await connection.db!.listCollections({ name }).toArray();
      if (existing.length > 0) {
        await collection(name).drop();
      }
    }
  });

  /** A limit as the previous release stores it: without a count. */
  const insertLimit = async (organizationId: string, key: string, limit: number) =>
    (
      await collection(LIMITS_COLLECTION).insertOne({
        _schemaVersion: "1.0.0",
        organizationId,
        key,
        limit,
      })
    ).insertedId;

  const insertQuota = async (organizationId: string, count: number) =>
    (
      await collection(QUOTAS_COLLECTION).insertOne({
        _schemaVersion: "1.0.0",
        organizationId,
        key: AI_TOKEN_QUOTA,
        limit: 1000,
        count,
        period: "month",
        lastSetBack: new Date("2026-12-01T00:00:00.000Z"),
      })
    ).insertedId;

  const insertPassports = async (organizationId: string, howMany: number) => {
    for (let inserted = 0; inserted < howMany; inserted++) {
      // @ts-expect-error passport ids are UUID strings, not ObjectIds
      await collection(PASSPORT_COLLECTION).insertOne({ _id: randomUUID(), organizationId });
    }
  };

  const insertMedia = async (ownedByOrganizationId: string, size: number) => {
    await collection(MEDIA_COLLECTION).insertOne({
      // @ts-expect-error media ids are UUID strings, not ObjectIds
      _id: randomUUID(),
      ownedByOrganizationId,
      size,
    });
  };

  /** better-auth stores the organization of a Member as an ObjectId. */
  const insertMembers = async (organizationId: string, howMany: number) => {
    for (let inserted = 0; inserted < howMany; inserted++) {
      await collection(MEMBER_COLLECTION).insertOne({
        organizationId: new ObjectId(organizationId),
        userId: new ObjectId(),
        role: "member",
      });
    }
  };

  const limitsOf = async (organizationId: string) =>
    Object.fromEntries(
      (await collection(LIMITS_COLLECTION).find({ organizationId }).toArray()).map((limit) => [
        limit.key,
        { limit: limit.limit, count: limit.count, version: limit._schemaVersion },
      ]),
    );

  /** Runs `change` right after the migration has counted the passports, before it stores a usage. */
  const afterPassportsAreCounted = (change: () => Promise<void>) => {
    const passports = collection(PASSPORT_COLLECTION);
    const aggregate = passports.aggregate.bind(passports);
    vi.spyOn(passports, "aggregate").mockImplementationOnce((...args) => {
      const cursor = aggregate(...args);
      return {
        toArray: async () => {
          const counted = await cursor.toArray();
          await change();
          return counted;
        },
      } as typeof cursor;
    });
  };

  const policyIndex = async (name: string) =>
    (await collection(name).indexes()).find(
      (index) => JSON.stringify(index.key) === JSON.stringify(POLICY_INDEX_KEY),
    );

  it("sets the usage of every limit from the passports, media and members of its organization", async () => {
    const organizationId = new ObjectId().toHexString();
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 50);
    await insertLimit(organizationId, MEDIA_STORAGE_LIMIT, 100);
    await insertLimit(organizationId, ORGANIZATION_MEMBER_LIMIT, 10);
    await insertPassports(organizationId, 3);
    await insertMedia(organizationId, 1000);
    await insertMedia(organizationId, 2500);
    await insertMembers(organizationId, 2);

    await migration.up();

    expect(await limitsOf(organizationId)).toEqual({
      [PASSPORT_CREATE_LIMIT]: { limit: 50, count: 3, version: "1.1.0" },
      // media storage counts whole bytes
      [MEDIA_STORAGE_LIMIT]: { limit: 100, count: 3500, version: "1.1.0" },
      [ORGANIZATION_MEMBER_LIMIT]: { limit: 10, count: 2, version: "1.1.0" },
    });
  });

  it("counts only what belongs to the organization of the limit", async () => {
    const organizationId = new ObjectId().toHexString();
    const otherOrganizationId = new ObjectId().toHexString();
    for (const id of [organizationId, otherOrganizationId]) {
      await insertLimit(id, PASSPORT_CREATE_LIMIT, 50);
      await insertLimit(id, MEDIA_STORAGE_LIMIT, 100);
      await insertLimit(id, ORGANIZATION_MEMBER_LIMIT, 10);
    }
    await insertPassports(organizationId, 1);
    await insertPassports(otherOrganizationId, 4);
    await insertMedia(otherOrganizationId, 700);
    await insertMembers(organizationId, 1);
    await insertMembers(otherOrganizationId, 3);

    await migration.up();

    expect(await limitsOf(organizationId)).toMatchObject({
      [PASSPORT_CREATE_LIMIT]: { count: 1 },
      [MEDIA_STORAGE_LIMIT]: { count: 0 },
      [ORGANIZATION_MEMBER_LIMIT]: { count: 1 },
    });
    expect(await limitsOf(otherOrganizationId)).toMatchObject({
      [PASSPORT_CREATE_LIMIT]: { count: 4 },
      [MEDIA_STORAGE_LIMIT]: { count: 700 },
      [ORGANIZATION_MEMBER_LIMIT]: { count: 3 },
    });
  });

  it("gives an organization without any data a usage of 0", async () => {
    const organizationId = new ObjectId().toHexString();
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 50);
    await insertLimit(organizationId, MEDIA_STORAGE_LIMIT, 100);
    await insertLimit(organizationId, ORGANIZATION_MEMBER_LIMIT, 10);

    await migration.up();

    expect(await limitsOf(organizationId)).toEqual({
      [PASSPORT_CREATE_LIMIT]: { limit: 50, count: 0, version: "1.1.0" },
      [MEDIA_STORAGE_LIMIT]: { limit: 100, count: 0, version: "1.1.0" },
      [ORGANIZATION_MEMBER_LIMIT]: { limit: 10, count: 0, version: "1.1.0" },
    });
  });

  it("corrects a usage that is already stored but wrong", async () => {
    const organizationId = new ObjectId().toHexString();
    await collection(LIMITS_COLLECTION).insertOne({
      _schemaVersion: "1.1.0",
      organizationId,
      key: PASSPORT_CREATE_LIMIT,
      limit: 50,
      count: 99,
    });
    await insertPassports(organizationId, 2);

    await migration.up();

    expect(await limitsOf(organizationId)).toEqual({
      [PASSPORT_CREATE_LIMIT]: { limit: 50, count: 2, version: "1.1.0" },
    });
  });

  it.each([
    { name: "a limit without a usage", storedBefore: {} },
    { name: "a limit with a usage", storedBefore: { count: 3 } },
  ])(
    "keeps the usage a passport create stores on $name while the migration runs",
    async ({ storedBefore }) => {
      const organizationId = new ObjectId().toHexString();
      const { insertedId: limitId } = await collection(LIMITS_COLLECTION).insertOne({
        _schemaVersion: "1.0.0",
        organizationId,
        key: PASSPORT_CREATE_LIMIT,
        limit: 50,
        ...storedBefore,
      });
      await insertPassports(organizationId, 3);
      // A bulk import that resumes at startup runs next to the migration. It creates a passport
      // right after the migration counted three, and takes a place for it as the app does.
      afterPassportsAreCounted(async () => {
        await insertPassports(organizationId, 1);
        await collection(LIMITS_COLLECTION).updateOne(
          { _id: limitId },
          { $set: { count: 4, _schemaVersion: "1.1.0" } },
        );
      });

      await migration.up();

      expect(await limitsOf(organizationId)).toEqual({
        [PASSPORT_CREATE_LIMIT]: { limit: 50, count: 4, version: "1.1.0" },
      });
    },
  );

  it("keeps the oldest limit of an organization and key and removes the others", async () => {
    const organizationId = new ObjectId().toHexString();
    const oldest = await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 50);
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 5);
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 7);
    const otherKey = await insertLimit(organizationId, MEDIA_STORAGE_LIMIT, 100);

    await migration.up();

    const kept = await collection(LIMITS_COLLECTION).find({ organizationId }).toArray();
    expect(kept.map((limit) => limit._id).sort()).toEqual([oldest, otherKey].sort());
    expect(await limitsOf(organizationId)).toMatchObject({
      [PASSPORT_CREATE_LIMIT]: { limit: 50 },
      [MEDIA_STORAGE_LIMIT]: { limit: 100 },
    });
  });

  it("keeps the oldest quota of an organization and leaves its tokens as they are", async () => {
    const organizationId = new ObjectId().toHexString();
    const oldest = await insertQuota(organizationId, 42);
    await insertQuota(organizationId, 7);

    await migration.up();

    const kept = await collection(QUOTAS_COLLECTION).find({ organizationId }).toArray();
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ _id: oldest, count: 42, limit: 1000, _schemaVersion: "1.0.0" });
  });

  it("builds the unique index on limits and quotas, also where duplicates stood in its way", async () => {
    const organizationId = new ObjectId().toHexString();
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 50);
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 5);
    await insertQuota(organizationId, 42);
    await insertQuota(organizationId, 7);

    await migration.up();

    expect(await policyIndex(LIMITS_COLLECTION)).toMatchObject({ unique: true });
    expect(await policyIndex(QUOTAS_COLLECTION)).toMatchObject({ unique: true });
    await expect(insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 9)).rejects.toThrow(/E11000/);
  });

  it("leaves an index in place that was already built", async () => {
    await collection(LIMITS_COLLECTION).createIndex(POLICY_INDEX_KEY, { unique: true });
    await collection(QUOTAS_COLLECTION).createIndex(POLICY_INDEX_KEY, { unique: true });

    await migration.up();

    expect(await policyIndex(LIMITS_COLLECTION)).toMatchObject({ unique: true });
    expect(await policyIndex(QUOTAS_COLLECTION)).toMatchObject({ unique: true });
  });

  it("runs on a database without any of the collections", async () => {
    await expect(migration.up()).resolves.toBeUndefined();
  });

  it("is idempotent", async () => {
    const organizationId = new ObjectId().toHexString();
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 50);
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 5);
    await insertLimit(organizationId, MEDIA_STORAGE_LIMIT, 100);
    await insertLimit(organizationId, ORGANIZATION_MEMBER_LIMIT, 10);
    await insertQuota(organizationId, 42);
    await insertQuota(organizationId, 7);
    await insertPassports(organizationId, 3);
    await insertMedia(organizationId, 1000);
    await insertMembers(organizationId, 2);

    await expectMigrationToBeIdempotent(migration, async () => ({
      limits: await collection(LIMITS_COLLECTION).find().sort({ _id: 1 }).toArray(),
      quotas: await collection(QUOTAS_COLLECTION).find().sort({ _id: 1 }).toArray(),
      limitIndexes: await collection(LIMITS_COLLECTION).indexes(),
      quotaIndexes: await collection(QUOTAS_COLLECTION).indexes(),
    }));
  });

  it("leaves the limits readable by the previous release, which ignores the usage", async () => {
    const organizationId = new ObjectId().toHexString();
    await insertLimit(organizationId, PASSPORT_CREATE_LIMIT, 50);
    await insertPassports(organizationId, 3);

    await migration.up();

    // The previous release reads these three fields of a limit and nothing else.
    const [limit] = await collection(LIMITS_COLLECTION).find({ organizationId }).toArray();
    expect(limit).toMatchObject({ organizationId, key: PASSPORT_CREATE_LIMIT, limit: 50 });
  });
});
