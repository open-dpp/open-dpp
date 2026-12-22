import type { TestingModule } from "@nestjs/testing";
import type { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { type PolicyKey, PolicyKeyList } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import { generateMongoConfig } from "../../database/config";
import { TransactionService } from "../../database/transaction.service";
import { PolicyManagementService } from "../application/services/policy-management.service";
import { LimitExceededError } from "../domain/limit-exceeded.error";
import { PolicyModule } from "../policy.module";
import { LimitDoc } from "./limit.schema";
import { PolicyService } from "./policy.service";
import { QuotaDoc } from "./quota.schema";
import { UsageSourceRegistry } from "./usage-source.registry";

const MEGABYTE = 1024 * 1024;
const { PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT, ORGANIZATION_MEMBER_LIMIT, AI_TOKEN_QUOTA } =
  PolicyKeyList;

describe("PolicyService", () => {
  let module: TestingModule;
  let service: PolicyService;
  let management: PolicyManagementService;
  let transactions: TransactionService;
  let limitModel: Model<LimitDoc>;
  let quotaModel: Model<QuotaDoc>;

  // Stands in for the passports, media and Members of the other modules.
  const sourceData = new Map<string, number>();
  const countInSource = vi.fn(async (organizationId: string, key: PolicyKey) => {
    return sourceData.get(`${organizationId}/${key}`) ?? 0;
  });
  const setSourceData = (organizationId: string, key: PolicyKey, count: number) =>
    sourceData.set(`${organizationId}/${key}`, count);

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (envService: EnvService) => ({ ...generateMongoConfig(envService) }),
          inject: [EnvService],
        }),
        PolicyModule,
      ],
    }).compile();

    service = module.get(PolicyService);
    management = module.get(PolicyManagementService);
    transactions = module.get(TransactionService);
    limitModel = module.get(getModelToken(LimitDoc.name));
    quotaModel = module.get(getModelToken(QuotaDoc.name));
    // The unique indexes are built asynchronously; the races below need them in place.
    await limitModel.syncIndexes();
    await quotaModel.syncIndexes();

    const registry = module.get(UsageSourceRegistry);
    for (const key of [PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT, ORGANIZATION_MEMBER_LIMIT]) {
      registry.register({
        key,
        count: (organizationId) => countInSource(organizationId, key),
      });
    }
  });

  afterEach(() => {
    countInSource.mockClear();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await module.close();
  });

  /** An Organization with a cap on `key` and a stored Usage that equals the source data. */
  async function organizationWith(key: PolicyKey, cap: number, count: number): Promise<string> {
    const organizationId = randomUUID();
    setSourceData(organizationId, key, count);
    await management.ensureDefaultPolicies(organizationId);
    await management.setLimits(organizationId, { [key]: cap });
    countInSource.mockClear();
    return organizationId;
  }

  const usedOf = async (organizationId: string, key: PolicyKey) =>
    (await management.getPolicyUtilization(organizationId))[key].used;

  const raise = (organizationId: string, key: PolicyKey, amount = 1) =>
    transactions.withTransaction((options) =>
      service.raiseUsage(organizationId, key, amount, options),
    );

  const lower = (organizationId: string, key: PolicyKey, amount = 1) =>
    transactions.withTransaction((options) =>
      service.lowerUsage(organizationId, key, amount, options),
    );

  describe("raising the usage", () => {
    it("stores the raised usage", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 2);

      await raise(organizationId, PASSPORT_CREATE_LIMIT);

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(3);
    });

    it("refuses once the limit is reached and keeps the usage", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 5);

      await expect(raise(organizationId, PASSPORT_CREATE_LIMIT)).rejects.toThrow(
        LimitExceededError,
      );

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(5);
    });

    it("refuses nothing while the limit is 0", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 0, 50);

      await raise(organizationId, PASSPORT_CREATE_LIMIT);

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(51);
    });

    it("leaves the usage as it was when the transaction of the caller fails", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 2);

      await expect(
        transactions.withTransaction(async (options) => {
          await service.raiseUsage(organizationId, PASSPORT_CREATE_LIMIT, 1, options);
          throw new Error("the record could not be written");
        }),
      ).rejects.toThrow("the record could not be written");

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(2);
    });

    it("lets exactly one of several parallel changes take the last free place", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 4);

      const outcomes = await Promise.allSettled(
        Array.from({ length: 5 }, () => raise(organizationId, PASSPORT_CREATE_LIMIT)),
      );

      const refused = outcomes.filter((outcome) => outcome.status === "rejected");
      expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
      expect(refused).toHaveLength(4);
      for (const refusal of refused) {
        expect(refusal.reason).toBeInstanceOf(LimitExceededError);
      }
      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(5);
    });

    it("counts every one of several parallel changes", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 0, 0);

      await Promise.all(
        Array.from({ length: 8 }, () => raise(organizationId, PASSPORT_CREATE_LIMIT)),
      );

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(8);
    });
  });

  describe("lowering the usage", () => {
    it("stores the lowered usage", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 5);

      await lower(organizationId, PASSPORT_CREATE_LIMIT, 2);

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(3);
    });

    it("stops at 0 and warns, because the usage has drifted", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 1);
      const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

      await lower(organizationId, PASSPORT_CREATE_LIMIT, 3);

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(0);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(organizationId));
    });
  });

  describe("media storage", () => {
    it("counts bytes and reports them in MB", async () => {
      const organizationId = await organizationWith(MEDIA_STORAGE_LIMIT, 10, 0);

      await raise(organizationId, MEDIA_STORAGE_LIMIT, 1.5 * MEGABYTE);

      expect(await usedOf(organizationId, MEDIA_STORAGE_LIMIT)).toBe(1.5);
    });

    it("accepts the file that fills the storage and refuses the next one", async () => {
      const organizationId = await organizationWith(MEDIA_STORAGE_LIMIT, 1, 0);

      await raise(organizationId, MEDIA_STORAGE_LIMIT, 3 * MEGABYTE);
      await expect(raise(organizationId, MEDIA_STORAGE_LIMIT, 1)).rejects.toThrow(
        LimitExceededError,
      );

      expect(await usedOf(organizationId, MEDIA_STORAGE_LIMIT)).toBe(3);
    });
  });

  describe("a policy document that is missing", () => {
    it("is created from a recount before the change applies", async () => {
      const organizationId = randomUUID();
      setSourceData(organizationId, PASSPORT_CREATE_LIMIT, 3);

      await raise(organizationId, PASSPORT_CREATE_LIMIT);

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(4);
    });

    it("is created once when several changes need it at the same time", async () => {
      const organizationId = randomUUID();

      await Promise.all(
        Array.from({ length: 5 }, () => raise(organizationId, PASSPORT_CREATE_LIMIT)),
      );

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(5);
      expect(await limitModel.countDocuments({ organizationId, key: PASSPORT_CREATE_LIMIT })).toBe(
        1,
      );
    });

    it("is created from a recount when it is read", async () => {
      const organizationId = randomUUID();
      setSourceData(organizationId, ORGANIZATION_MEMBER_LIMIT, 7);

      const utilization = await service.isLimitReached(organizationId, ORGANIZATION_MEMBER_LIMIT);

      expect(utilization).toEqual({ limit: 0, used: 7 });
    });

    it("is created once when several requests read it at the same time", async () => {
      const organizationId = randomUUID();
      setSourceData(organizationId, ORGANIZATION_MEMBER_LIMIT, 7);

      const utilizations = await Promise.all(
        Array.from({ length: 5 }, () =>
          service.isLimitReached(organizationId, ORGANIZATION_MEMBER_LIMIT),
        ),
      );

      expect(utilizations).toEqual(Array.from({ length: 5 }, () => ({ limit: 0, used: 7 })));
      expect(
        await limitModel.countDocuments({ organizationId, key: ORGANIZATION_MEMBER_LIMIT }),
      ).toBe(1);
    });
  });

  describe("a policy document without a usage", () => {
    /** As an older release stores it. */
    async function organizationWithUncountedLimit(key: PolicyKey, cap: number, inSource: number) {
      const organizationId = randomUUID();
      setSourceData(organizationId, key, inSource);
      await limitModel.collection.insertOne({
        _schemaVersion: "1.0.0",
        organizationId,
        key,
        limit: cap,
      });
      return organizationId;
    }

    it("is recounted and stored when it is read", async () => {
      const organizationId = await organizationWithUncountedLimit(PASSPORT_CREATE_LIMIT, 5, 4);

      const utilization = await service.isLimitReached(organizationId, PASSPORT_CREATE_LIMIT);

      expect(utilization).toEqual({ limit: 5, used: 4 });
      const stored = await limitModel.findOne({ organizationId }).lean();
      expect(stored?.count).toBe(4);
    });

    it("is recounted before a change applies", async () => {
      const organizationId = await organizationWithUncountedLimit(PASSPORT_CREATE_LIMIT, 5, 4);

      await raise(organizationId, PASSPORT_CREATE_LIMIT);

      expect(await usedOf(organizationId, PASSPORT_CREATE_LIMIT)).toBe(5);
    });

    it("keeps its limit", async () => {
      const organizationId = await organizationWithUncountedLimit(PASSPORT_CREATE_LIMIT, 5, 5);

      await expect(raise(organizationId, PASSPORT_CREATE_LIMIT)).rejects.toThrow(
        LimitExceededError,
      );
    });
  });

  describe("enforce", () => {
    it("counts nothing in the source data while a usage is stored", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 2);

      await service.enforce(organizationId, [
        PASSPORT_CREATE_LIMIT,
        MEDIA_STORAGE_LIMIT,
        ORGANIZATION_MEMBER_LIMIT,
      ]);

      expect(countInSource).not.toHaveBeenCalled();
    });

    it("lets a request through below the limit", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 4);

      expect(await service.enforce(organizationId, [PASSPORT_CREATE_LIMIT])).toBeNull();
    });

    it("names the limit that is reached", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 5, 5);

      expect(await service.enforce(organizationId, [PASSPORT_CREATE_LIMIT])).toEqual({
        key: PASSPORT_CREATE_LIMIT,
        limit: 5,
        used: 5,
      });
    });

    it("lets every request through while the limit is 0", async () => {
      const organizationId = await organizationWith(PASSPORT_CREATE_LIMIT, 0, 500);

      expect(await service.enforce(organizationId, [PASSPORT_CREATE_LIMIT])).toBeNull();
    });
  });

  describe("recount", () => {
    it("stores what the source data holds", async () => {
      const organizationId = await organizationWith(ORGANIZATION_MEMBER_LIMIT, 10, 2);
      setSourceData(organizationId, ORGANIZATION_MEMBER_LIMIT, 3);

      await service.recount(organizationId, ORGANIZATION_MEMBER_LIMIT);

      expect(await usedOf(organizationId, ORGANIZATION_MEMBER_LIMIT)).toBe(3);
    });

    it("joins the transaction of the caller", async () => {
      const organizationId = await organizationWith(ORGANIZATION_MEMBER_LIMIT, 10, 2);
      setSourceData(organizationId, ORGANIZATION_MEMBER_LIMIT, 3);

      await expect(
        transactions.withTransaction(async (options) => {
          await service.recount(organizationId, ORGANIZATION_MEMBER_LIMIT, options);
          throw new Error("the member could not be removed");
        }),
      ).rejects.toThrow("the member could not be removed");

      expect(await usedOf(organizationId, ORGANIZATION_MEMBER_LIMIT)).toBe(2);
    });

    it("keeps the limit of the organization", async () => {
      const organizationId = await organizationWith(ORGANIZATION_MEMBER_LIMIT, 10, 2);

      await service.recount(organizationId, ORGANIZATION_MEMBER_LIMIT);

      expect(await service.isLimitReached(organizationId, ORGANIZATION_MEMBER_LIMIT)).toEqual({
        limit: 10,
        used: 2,
      });
    });

    it("counts again when another recount found the stored usage right in the meantime", async () => {
      // Two Members are stored. A third one joins, and the first recount counts three of them.
      const organizationId = await organizationWith(ORGANIZATION_MEMBER_LIMIT, 10, 2);
      setSourceData(organizationId, ORGANIZATION_MEMBER_LIMIT, 3);
      const counted = Promise.withResolvers<void>();
      const mayStore = Promise.withResolvers<void>();
      countInSource.mockImplementationOnce(async () => {
        counted.resolve();
        await mayStore.promise;
        return 3;
      });
      const firstRecount = service.recount(organizationId, ORGANIZATION_MEMBER_LIMIT);
      await counted.promise;

      // Before it stores them, a Member leaves. The recount of that change finds two, which is
      // what is stored, so it has no new usage to write.
      setSourceData(organizationId, ORGANIZATION_MEMBER_LIMIT, 2);
      await service.recount(organizationId, ORGANIZATION_MEMBER_LIMIT);
      mayStore.resolve();
      await firstRecount;

      expect(await usedOf(organizationId, ORGANIZATION_MEMBER_LIMIT)).toBe(2);
    });
  });

  describe("ai token quota", () => {
    const storedQuota = (organizationId: string) =>
      quotaModel.findOne({ organizationId, key: AI_TOKEN_QUOTA }).lean();

    it("creates the quota from the default when none is stored", async () => {
      const organizationId = randomUUID();

      const quota = await service.incrementQuota(organizationId, AI_TOKEN_QUOTA, 2);

      expect(quota.getCount()).toBe(2);
      expect(quota.getPeriod()).toBe("month");
    });

    it("loses none of several increments that run at the same time", async () => {
      const organizationId = randomUUID();
      await management.ensureDefaultPolicies(organizationId);

      await Promise.all(
        Array.from({ length: 8 }, () => service.incrementQuota(organizationId, AI_TOKEN_QUOTA, 5)),
      );

      expect((await storedQuota(organizationId))?.count).toBe(40);
    });

    it("records tokens beyond the limit, because they are already spent", async () => {
      const organizationId = randomUUID();
      await management.ensureDefaultPolicies(organizationId);
      await management.setLimits(organizationId, { [AI_TOKEN_QUOTA]: 10 });

      await service.incrementQuota(organizationId, AI_TOKEN_QUOTA, 25);

      expect(await service.enforce(organizationId, [AI_TOKEN_QUOTA])).toMatchObject({
        key: AI_TOKEN_QUOTA,
        limit: 10,
        used: 25,
      });
    });

    it("starts over when the period has elapsed", async () => {
      const organizationId = randomUUID();
      await management.ensureDefaultPolicies(organizationId);
      await service.incrementQuota(organizationId, AI_TOKEN_QUOTA, 55);
      await quotaModel.updateOne(
        { organizationId, key: AI_TOKEN_QUOTA },
        { lastSetBack: new Date("2020-01-01T00:00:00.000Z") },
      );

      const quota = await service.getQuota(organizationId, AI_TOKEN_QUOTA);

      expect(quota?.getCount()).toBe(0);
      expect((await storedQuota(organizationId))?.count).toBe(0);
    });

    it("counts tokens that are spent after the period has elapsed for the new period", async () => {
      const organizationId = randomUUID();
      await management.ensureDefaultPolicies(organizationId);
      await service.incrementQuota(organizationId, AI_TOKEN_QUOTA, 55);
      await quotaModel.updateOne(
        { organizationId, key: AI_TOKEN_QUOTA },
        { lastSetBack: new Date("2020-01-01T00:00:00.000Z") },
      );

      await service.incrementQuota(organizationId, AI_TOKEN_QUOTA, 4);

      expect((await storedQuota(organizationId))?.count).toBe(4);
    });

    it("returns undefined when no quota is stored", async () => {
      await expect(service.getQuota(randomUUID(), AI_TOKEN_QUOTA)).resolves.toBeUndefined();
    });

    it("refuses a limit key", async () => {
      await expect(service.isQuotaExceeded(randomUUID(), PASSPORT_CREATE_LIMIT)).rejects.toThrow(
        "Policy PASSPORT_CREATE_LIMIT is not a quota rule",
      );
    });

    it("has no usage to raise, lower or recount like that of a limit", async () => {
      const organizationId = randomUUID();
      const notALimit = "Policy AI_TOKEN_QUOTA is not a limit rule";

      await expect(raise(organizationId, AI_TOKEN_QUOTA)).rejects.toThrow(notALimit);
      await expect(lower(organizationId, AI_TOKEN_QUOTA)).rejects.toThrow(notALimit);
      await expect(service.recount(organizationId, AI_TOKEN_QUOTA)).rejects.toThrow(notALimit);
      await expect(service.isLimitReached(organizationId, AI_TOKEN_QUOTA)).rejects.toThrow(
        notALimit,
      );
    });

    it("creates one quota when several requests need it at the same time", async () => {
      const organizationId = randomUUID();

      await Promise.all(
        Array.from({ length: 5 }, () => service.isQuotaExceeded(organizationId, AI_TOKEN_QUOTA)),
      );

      expect(await quotaModel.countDocuments({ organizationId, key: AI_TOKEN_QUOTA })).toBe(1);
    });
  });
});
