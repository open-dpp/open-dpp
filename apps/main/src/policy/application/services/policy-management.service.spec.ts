import type { TestingModule } from "@nestjs/testing";
import type { Model } from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { type PolicyKey, PolicyKeyList } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import { NotFoundError, ValueError } from "@open-dpp/exception";
import { generateMongoConfig } from "../../../database/config";
import { TransactionService } from "../../../database/transaction.service";
import { LimitDoc } from "../../infrastructure/limit.schema";
import { PolicyService } from "../../infrastructure/policy.service";
import { QuotaDoc } from "../../infrastructure/quota.schema";
import { UsageSourceRegistry } from "../../infrastructure/usage-source.registry";
import { PolicyModule } from "../../policy.module";
import { PolicyManagementService } from "./policy-management.service";

const MEGABYTE = 1024 * 1024;
const { PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT, ORGANIZATION_MEMBER_LIMIT, AI_TOKEN_QUOTA } =
  PolicyKeyList;

describe("PolicyManagementService", () => {
  let module: TestingModule;
  let service: PolicyManagementService;
  let policyService: PolicyService;
  let transactions: TransactionService;
  let limitModel: Model<LimitDoc>;
  let quotaModel: Model<QuotaDoc>;
  let envService: EnvService;
  const nextNewYear = new Date(new Date().getFullYear() + 1, 0, 1);
  const nextNewYearDate = `${new Date().getFullYear() + 1}-01-01`;

  // Stands in for the passports, media and Members of the other modules.
  const sourceData = new Map<string, number>();
  const setSourceData = (organizationId: string, key: PolicyKey, count: number) =>
    sourceData.set(`${organizationId}/${key}`, count);

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({ ...generateMongoConfig(configService) }),
          inject: [EnvService],
        }),
        PolicyModule,
      ],
    }).compile();

    service = module.get(PolicyManagementService);
    policyService = module.get(PolicyService);
    transactions = module.get(TransactionService);
    envService = module.get(EnvService);
    limitModel = module.get(getModelToken(LimitDoc.name));
    quotaModel = module.get(getModelToken(QuotaDoc.name));
    await limitModel.syncIndexes();
    await quotaModel.syncIndexes();

    const registry = module.get(UsageSourceRegistry);
    for (const key of [PASSPORT_CREATE_LIMIT, MEDIA_STORAGE_LIMIT, ORGANIZATION_MEMBER_LIMIT]) {
      registry.register({
        key,
        count: async (organizationId) => sourceData.get(`${organizationId}/${key}`) ?? 0,
      });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await module.close();
  });

  describe("ensureDefaultPolicies", () => {
    it("stores a document for every policy with the configured default", async () => {
      const organizationId = randomUUID();
      vi.spyOn(envService, "get").mockReturnValue(7);

      await service.ensureDefaultPolicies(organizationId);

      const limits = await limitModel.find({ organizationId }).lean();
      const quotas = await quotaModel.find({ organizationId }).lean();
      expect(limits.map((limit) => limit.key).sort()).toEqual([
        MEDIA_STORAGE_LIMIT,
        ORGANIZATION_MEMBER_LIMIT,
      ]);
      expect(quotas.map((quota) => [quota.key, quota.period, quota.count]).sort()).toEqual([
        [AI_TOKEN_QUOTA, "month", 0],
        [PASSPORT_CREATE_LIMIT, "year", 0],
      ]);
      for (const policy of [...limits, ...quotas]) {
        expect(policy.limit).toBe(7);
      }
    });

    it("stores a new limit with the usage the source data holds", async () => {
      const organizationId = randomUUID();
      setSourceData(organizationId, ORGANIZATION_MEMBER_LIMIT, 1);

      await service.ensureDefaultPolicies(organizationId);

      const utilization = await service.getPolicyUtilization(organizationId);
      expect(utilization[ORGANIZATION_MEMBER_LIMIT].used).toBe(1);
      expect(utilization[PASSPORT_CREATE_LIMIT].used).toBe(0);
    });

    it("leaves the policies an organization already has as they are", async () => {
      const organizationId = randomUUID();
      await service.ensureDefaultPolicies(organizationId);
      await service.setLimits(organizationId, { [PASSPORT_CREATE_LIMIT]: 20, [AI_TOKEN_QUOTA]: 9 });

      await service.ensureDefaultPolicies(organizationId);

      const utilization = await service.getPolicyUtilization(organizationId);
      expect(utilization[PASSPORT_CREATE_LIMIT].limit).toBe(20);
      expect(utilization[AI_TOKEN_QUOTA].limit).toBe(9);
      expect(await limitModel.countDocuments({ organizationId })).toBe(2);
      expect(await quotaModel.countDocuments({ organizationId })).toBe(2);
    });

    it("stores one document per policy when it runs twice at the same time", async () => {
      const organizationId = randomUUID();

      await Promise.all([
        service.ensureDefaultPolicies(organizationId),
        service.ensureDefaultPolicies(organizationId),
      ]);

      expect(await limitModel.countDocuments({ organizationId })).toBe(2);
      expect(await quotaModel.countDocuments({ organizationId })).toBe(2);
    });
  });

  describe("setLimits", () => {
    async function organization(): Promise<string> {
      const organizationId = randomUUID();
      setSourceData(organizationId, MEDIA_STORAGE_LIMIT, 5 * MEGABYTE);
      await service.ensureDefaultPolicies(organizationId);
      await service.setLimits(organizationId, {
        [MEDIA_STORAGE_LIMIT]: 100,
        [PASSPORT_CREATE_LIMIT]: 20,
        [AI_TOKEN_QUOTA]: 1000,
      });
      await policyService.incrementQuota(organizationId, AI_TOKEN_QUOTA, 42);
      return organizationId;
    }

    it("sets the limit of a plain limit key", async () => {
      const organizationId = await organization();

      const utilization = await service.setLimits(organizationId, { [MEDIA_STORAGE_LIMIT]: 500 });

      expect(utilization[MEDIA_STORAGE_LIMIT].limit).toBe(500);
    });

    it("sets the limit of a quota key without disturbing its counter or period", async () => {
      const organizationId = await organization();

      await service.setLimits(organizationId, { [AI_TOKEN_QUOTA]: 2000 });

      const quota = await quotaModel.findOne({ organizationId, key: AI_TOKEN_QUOTA }).lean();
      expect(quota?.limit).toBe(2000);
      expect(quota?.count).toBe(42);
      expect(quota?.period).toBe("month");
    });

    it("sets several keys in one call", async () => {
      const organizationId = await organization();

      const utilization = await service.setLimits(organizationId, {
        [AI_TOKEN_QUOTA]: 2000,
        [MEDIA_STORAGE_LIMIT]: 500,
        [PASSPORT_CREATE_LIMIT]: 60,
      });

      expect(utilization[AI_TOKEN_QUOTA].limit).toBe(2000);
      expect(utilization[MEDIA_STORAGE_LIMIT].limit).toBe(500);
      expect(utilization[PASSPORT_CREATE_LIMIT].limit).toBe(60);
    });

    it("leaves keys that were not given untouched", async () => {
      const organizationId = await organization();

      const utilization = await service.setLimits(organizationId, { [MEDIA_STORAGE_LIMIT]: 500 });

      expect(utilization[PASSPORT_CREATE_LIMIT].limit).toBe(20);
      expect(utilization[AI_TOKEN_QUOTA].limit).toBe(1000);
    });

    it("returns the utilization of every policy after the change", async () => {
      const organizationId = await organization();

      const utilization = await service.setLimits(organizationId, { [MEDIA_STORAGE_LIMIT]: 500 });

      expect(Object.keys(utilization).sort()).toEqual(Object.values(PolicyKeyList).sort());
      expect(utilization[MEDIA_STORAGE_LIMIT]).toEqual({ limit: 500, used: 5 });
      expect(utilization[AI_TOKEN_QUOTA]).toEqual(
        expect.objectContaining({ limit: 1000, used: 42 }),
      );
    });

    it("keeps the usage and the year of the passport quota whose cap changes", async () => {
      const organizationId = await organization();
      await transactions.withTransaction((options) =>
        policyService.raiseUsage(organizationId, PASSPORT_CREATE_LIMIT, 3, options, new Date()),
      );

      const utilization = await service.setLimits(organizationId, { [PASSPORT_CREATE_LIMIT]: 60 });

      expect(utilization[PASSPORT_CREATE_LIMIT]).toEqual({
        limit: 60,
        used: 3,
        reset: nextNewYear,
        resetDate: nextNewYearDate,
      });
    });

    it("accepts 0, which means unlimited", async () => {
      const organizationId = await organization();

      const utilization = await service.setLimits(organizationId, { [MEDIA_STORAGE_LIMIT]: 0 });

      expect(utilization[MEDIA_STORAGE_LIMIT].limit).toBe(0);
    });

    it("rejects a negative limit", async () => {
      const organizationId = await organization();

      await expect(
        service.setLimits(organizationId, { [MEDIA_STORAGE_LIMIT]: -1 }),
      ).rejects.toThrow(ValueError);

      const utilization = await service.getPolicyUtilization(organizationId);
      expect(utilization[MEDIA_STORAGE_LIMIT].limit).toBe(100);
    });

    it("fails when the organization has no policy stored for the key", async () => {
      await expect(service.setLimits(randomUUID(), { [MEDIA_STORAGE_LIMIT]: 500 })).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe("recount", () => {
    /** An Organization whose stored Usage equals the source data. */
    async function organization(counts: Partial<Record<PolicyKey, number>>): Promise<string> {
      const organizationId = randomUUID();
      for (const [key, count] of Object.entries(counts) as [PolicyKey, number][]) {
        setSourceData(organizationId, key, count);
      }
      await service.ensureDefaultPolicies(organizationId);
      return organizationId;
    }

    it("corrects every usage that has drifted from the source data", async () => {
      const organizationId = await organization({
        [PASSPORT_CREATE_LIMIT]: 4,
        [MEDIA_STORAGE_LIMIT]: 2 * MEGABYTE,
        [ORGANIZATION_MEMBER_LIMIT]: 3,
      });
      setSourceData(organizationId, PASSPORT_CREATE_LIMIT, 6);
      setSourceData(organizationId, MEDIA_STORAGE_LIMIT, 3 * MEGABYTE);
      vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

      const utilization = await service.recount(organizationId);

      expect(utilization[PASSPORT_CREATE_LIMIT].used).toBe(6);
      expect(utilization[MEDIA_STORAGE_LIMIT].used).toBe(3);
      expect(utilization[ORGANIZATION_MEMBER_LIMIT].used).toBe(3);
      expect((await service.getPolicyUtilization(organizationId))[PASSPORT_CREATE_LIMIT].used).toBe(
        6,
      );
    });

    it("logs a warning for each usage it corrects", async () => {
      const organizationId = await organization({
        [PASSPORT_CREATE_LIMIT]: 4,
        [ORGANIZATION_MEMBER_LIMIT]: 3,
      });
      setSourceData(organizationId, PASSPORT_CREATE_LIMIT, 6);
      const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

      await service.recount(organizationId);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        `Recount corrected the usage of ${PASSPORT_CREATE_LIMIT} for organization ${organizationId} from 4 to 6`,
      );
    });

    it("logs no warning when every usage is right", async () => {
      const organizationId = await organization({ [PASSPORT_CREATE_LIMIT]: 4 });
      const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

      await service.recount(organizationId);

      expect(warn).not.toHaveBeenCalled();
    });

    it("keeps the caps and leaves the AI tokens alone", async () => {
      const organizationId = await organization({ [PASSPORT_CREATE_LIMIT]: 4 });
      await service.setLimits(organizationId, { [PASSPORT_CREATE_LIMIT]: 20 });
      await policyService.incrementQuota(organizationId, AI_TOKEN_QUOTA, 42);

      const utilization = await service.recount(organizationId);

      expect(utilization[PASSPORT_CREATE_LIMIT]).toEqual({
        limit: 20,
        used: 4,
        reset: nextNewYear,
        resetDate: nextNewYearDate,
      });
      expect(utilization[AI_TOKEN_QUOTA].used).toBe(42);
    });
  });
});
