import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type INestApplication, Logger, StandardSchemaValidationPipe } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { PolicyKeyList } from "@open-dpp/dto";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { EnvModule, EnvService } from "@open-dpp/env";
import {
  ForbiddenExceptionFilter,
  NotFoundExceptionFilter,
  NotFoundInDatabaseExceptionFilter,
  ValueErrorFilter,
} from "@open-dpp/exception";
import type { Auth } from "better-auth";
import request from "supertest";
import { BetterAuthHelper } from "../../../test/better-auth-helper";
import { registerEmptyUsageSources } from "../../../test/usage.for.test";
import { schemaValidationError } from "../../../test/utils.for.test";
import { TransactionService } from "../../database/transaction.service";
import { generateMongoConfig } from "../../database/config";
import { EmailService } from "../../email/email.service";
import { AuthModule } from "../../identity/auth/auth.module";
import { AUTH } from "../../identity/auth/auth.provider";
import { AuthGuard } from "../../identity/auth/infrastructure/guards/auth.guard";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { OrganizationsModule } from "../../identity/organizations/organizations.module";
import { UsersService } from "../../identity/users/application/services/users.service";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { UsersModule } from "../../identity/users/users.module";
import { LimitRepository } from "../infrastructure/limit.repository";
import { PolicyService } from "../infrastructure/policy.service";
import { UsageSourceRegistry } from "../infrastructure/usage-source.registry";
import { QuotaRepository } from "../infrastructure/quota.repository";
import { PolicyManagementService } from "../application/services/policy-management.service";
import { PolicyModule } from "../policy.module";

describe("PolicyController", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let policyManagementService: PolicyManagementService;
  let limitRepository: LimitRepository;
  let quotaRepository: QuotaRepository;
  const betterAuthHelper = new BetterAuthHelper();

  const policiesPath = (organizationId: string) => `/policies/organizations/${organizationId}`;
  const limitsPath = (organizationId: string) => `${policiesPath(organizationId)}/limits`;
  const recountPath = (organizationId: string) => `${policiesPath(organizationId)}/recount`;

  // Stands in for the passports of the passport module, which is not part of this test.
  const passportsOf = new Map<string, number>();

  /** An instance admin, and the Organization of their own that the GET endpoint needs a header of. */
  async function signedInAdmin() {
    const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
    const ownOrganization = await betterAuthHelper.createOrganization(admin.id);
    return {
      cookie: await betterAuthHelper.signAsUser(admin.id),
      ownOrganizationId: ownOrganization.id,
    };
  }

  const nextNewYear = new Date(new Date().getFullYear() + 1, 0, 1).toISOString();
  const nextNewYearDate = `${new Date().getFullYear() + 1}-01-01`;

  async function seedOrganization(): Promise<string> {
    const organizationId = randomUUID();
    await policyManagementService.ensureDefaultPolicies(organizationId);
    return organizationId;
  }

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({
            ...generateMongoConfig(configService),
          }),
          inject: [EnvService],
        }),
        AuthModule,
        UsersModule,
        OrganizationsModule,
        PolicyModule,
      ],
      providers: [
        {
          provide: APP_GUARD,
          useClass: AuthGuard,
        },
      ],
    })
      .overrideProvider(EmailService)
      .useValue({ send: () => undefined })
      .compile();

    moduleRef.get(UsageSourceRegistry).register({
      key: PolicyKeyList.PASSPORT_CREATE_LIMIT,
      count: async (organizationId) => passportsOf.get(organizationId) ?? 0,
    });
    registerEmptyUsageSources(moduleRef, [PolicyKeyList.MEDIA_STORAGE_LIMIT]);

    betterAuthHelper.init(moduleRef.get<UsersService>(UsersService), moduleRef.get<Auth>(AUTH));
    policyManagementService = moduleRef.get<PolicyManagementService>(PolicyManagementService);
    limitRepository = moduleRef.get<LimitRepository>(LimitRepository);
    quotaRepository = moduleRef.get<QuotaRepository>(QuotaRepository);

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(
      new NotFoundInDatabaseExceptionFilter(),
      new NotFoundExceptionFilter(),
      new ValueErrorFilter(),
      new ForbiddenExceptionFilter(),
    );
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe("POST /policies/organizations/:organizationId/recount", () => {
    const adminCookie = async () => (await signedInAdmin()).cookie;

    /** An Organization whose stored passport Usage is 2, while it has 5 passports. */
    async function organizationWithDriftedUsage(): Promise<string> {
      const organizationId = randomUUID();
      passportsOf.set(organizationId, 2);
      await policyManagementService.ensureDefaultPolicies(organizationId);
      passportsOf.set(organizationId, 5);
      return organizationId;
    }

    it("rejects an anonymous caller", async () => {
      const organizationId = await organizationWithDriftedUsage();

      await request(app.getHttpServer()).post(recountPath(organizationId)).expect(403);
    });

    it("returns 403 when the caller is not an instance admin and corrects nothing", async () => {
      const organizationId = await organizationWithDriftedUsage();
      const { user } = await betterAuthHelper.createUser();
      const cookie = await betterAuthHelper.signAsUser(user.id);

      await request(app.getHttpServer())
        .post(recountPath(organizationId))
        .set("Cookie", cookie)
        .expect(403);

      const stored = await quotaRepository.findOneByOrganizationIdAndKeyOrFail(
        organizationId,
        PolicyKeyList.PASSPORT_CREATE_LIMIT,
      );
      expect(stored.getCount()).toBe(2);
    });

    it("corrects the usage for an instance admin and answers like the GET endpoint", async () => {
      const organizationId = await organizationWithDriftedUsage();
      const { cookie, ownOrganizationId } = await signedInAdmin();
      vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

      const response = await request(app.getHttpServer())
        .post(recountPath(organizationId))
        .set("Cookie", cookie)
        .expect(200);

      expect(response.body[PolicyKeyList.PASSPORT_CREATE_LIMIT]).toEqual({
        limit: 0,
        used: 5,
        reset: nextNewYear,
        resetDate: nextNewYearDate,
      });
      const read = await request(app.getHttpServer())
        .get(policiesPath(organizationId))
        .set("Cookie", cookie)
        .set(ORGANIZATION_ID_HEADER, ownOrganizationId)
        .expect(200);
      expect(response.body).toEqual(read.body);
    });

    it("logs a warning for the usage it corrected", async () => {
      const organizationId = await organizationWithDriftedUsage();
      const cookie = await adminCookie();
      const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

      await request(app.getHttpServer())
        .post(recountPath(organizationId))
        .set("Cookie", cookie)
        .expect(200);

      expect(warn).toHaveBeenCalledWith(
        `Recount corrected the usage of ${PolicyKeyList.PASSPORT_CREATE_LIMIT} for organization ${organizationId} from 2 to 5`,
      );
    });
  });

  describe("a limit that is reached by a write that already passed the guard", () => {
    it("is answered with 429 and the body of the guard", async () => {
      const organizationId = randomUUID();
      passportsOf.set(organizationId, 3);
      await policyManagementService.ensureDefaultPolicies(organizationId);
      await policyManagementService.setLimits(organizationId, {
        [PolicyKeyList.PASSPORT_CREATE_LIMIT]: 3,
      });
      const policyService = moduleRef.get(PolicyService);
      const transactions = moduleRef.get(TransactionService, { strict: false });
      // Any endpoint whose write is refused inside its transaction answers this way.
      vi.spyOn(policyManagementService, "getPolicyUtilization").mockImplementationOnce(() =>
        transactions.withTransaction(async (options) => {
          await policyService.raiseUsage(
            organizationId,
            PolicyKeyList.PASSPORT_CREATE_LIMIT,
            1,
            options,
            new Date(),
          );
          throw new Error("the raise must have been refused");
        }),
      );
      const { cookie, ownOrganizationId } = await signedInAdmin();

      const response = await request(app.getHttpServer())
        .get(policiesPath(organizationId))
        .set("Cookie", cookie)
        .set(ORGANIZATION_ID_HEADER, ownOrganizationId);

      expect(response.status).toBe(429);
      expect(response.body).toEqual({
        error: "limit_exceeded",
        message: "Limit exceeded",
        key: PolicyKeyList.PASSPORT_CREATE_LIMIT,
        limit: 3,
        used: 3,
        reset: nextNewYear,
        resetDate: nextNewYearDate,
      });
    });
  });

  describe("PATCH /policies/organizations/:organizationId/limits", () => {
    it("rejects an anonymous caller", async () => {
      const organizationId = await seedOrganization();

      await request(app.getHttpServer())
        .patch(limitsPath(organizationId))
        .send({ [PolicyKeyList.MEDIA_STORAGE_LIMIT]: 500 })
        .expect(403);
    });

    it("returns 403 when the caller is not an instance admin", async () => {
      const organizationId = await seedOrganization();
      const { user } = await betterAuthHelper.createUser();
      const cookie = await betterAuthHelper.signAsUser(user.id);

      await request(app.getHttpServer())
        .patch(limitsPath(organizationId))
        .set("Cookie", cookie)
        .send({ [PolicyKeyList.MEDIA_STORAGE_LIMIT]: 500 })
        .expect(403);

      const unchanged = await limitRepository.findOneByOrganizationIdAndKeyOrFail(
        organizationId,
        PolicyKeyList.MEDIA_STORAGE_LIMIT,
      );
      expect(unchanged.getLimit()).not.toBe(500);
    });

    it("lets an instance admin set limits for an organization they are not a member of", async () => {
      const organizationId = await seedOrganization();
      const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
      const cookie = await betterAuthHelper.signAsUser(admin.id);

      const response = await request(app.getHttpServer())
        .patch(limitsPath(organizationId))
        .set("Cookie", cookie)
        .send({
          [PolicyKeyList.MEDIA_STORAGE_LIMIT]: 500,
          [PolicyKeyList.AI_TOKEN_QUOTA]: 2000,
        })
        .expect(200);

      expect(response.body[PolicyKeyList.MEDIA_STORAGE_LIMIT].limit).toBe(500);
      expect(response.body[PolicyKeyList.AI_TOKEN_QUOTA].limit).toBe(2000);

      const storedLimit = await limitRepository.findOneByOrganizationIdAndKeyOrFail(
        organizationId,
        PolicyKeyList.MEDIA_STORAGE_LIMIT,
      );
      const storedQuota = await quotaRepository.findOneByOrganizationIdAndKeyOrFail(
        organizationId,
        PolicyKeyList.AI_TOKEN_QUOTA,
      );
      expect(storedLimit.getLimit()).toBe(500);
      expect(storedQuota.getLimit()).toBe(2000);
    });

    it("leaves policy keys that were not sent untouched", async () => {
      const organizationId = await seedOrganization();
      const before = await quotaRepository.findOneByOrganizationIdAndKeyOrFail(
        organizationId,
        PolicyKeyList.PASSPORT_CREATE_LIMIT,
      );
      const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
      const cookie = await betterAuthHelper.signAsUser(admin.id);

      await request(app.getHttpServer())
        .patch(limitsPath(organizationId))
        .set("Cookie", cookie)
        .send({ [PolicyKeyList.MEDIA_STORAGE_LIMIT]: 500 })
        .expect(200);

      const after = await quotaRepository.findOneByOrganizationIdAndKeyOrFail(
        organizationId,
        PolicyKeyList.PASSPORT_CREATE_LIMIT,
      );
      expect(after.getLimit()).toBe(before.getLimit());
    });

    it("rejects an empty body", async () => {
      const organizationId = await seedOrganization();
      const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
      const cookie = await betterAuthHelper.signAsUser(admin.id);

      const response = await request(app.getHttpServer())
        .patch(limitsPath(organizationId))
        .set("Cookie", cookie)
        .send({})
        .expect(400);

      expect(response.body).toEqual(
        schemaValidationError(["At least one policy key must be provided"]),
      );
    });

    it("rejects an unknown policy key", async () => {
      const organizationId = await seedOrganization();
      const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
      const cookie = await betterAuthHelper.signAsUser(admin.id);

      await request(app.getHttpServer())
        .patch(limitsPath(organizationId))
        .set("Cookie", cookie)
        .send({ NOT_A_POLICY: 10 })
        .expect(400);
    });

    it("rejects a negative limit", async () => {
      const organizationId = await seedOrganization();
      const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
      const cookie = await betterAuthHelper.signAsUser(admin.id);

      await request(app.getHttpServer())
        .patch(limitsPath(organizationId))
        .set("Cookie", cookie)
        .send({ [PolicyKeyList.MEDIA_STORAGE_LIMIT]: -1 })
        .expect(400);
    });

    it("returns 404 when the organization has no policies stored", async () => {
      const { user: admin } = await betterAuthHelper.createUser({ role: UserRole.ADMIN });
      const cookie = await betterAuthHelper.signAsUser(admin.id);

      await request(app.getHttpServer())
        .patch(limitsPath(randomUUID()))
        .set("Cookie", cookie)
        .send({ [PolicyKeyList.MEDIA_STORAGE_LIMIT]: 500 })
        .expect(404);
    });
  });
});
