import type { TestingModule } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { MongooseModule } from "@nestjs/mongoose";
import { Test } from "@nestjs/testing";
import { PolicyKeyList } from "@open-dpp/dto";
import { EnvModule, EnvService } from "@open-dpp/env";
import { NotFoundInDatabaseException } from "@open-dpp/exception";
import { expectUsageToEqualRecount } from "../../../../test/usage.for.test";
import { SubjectAttributes } from "../../../aas/domain/security/subject-attributes";
import { EnvironmentService } from "../../../aas/presentation/environment.service";
import { generateMongoConfig } from "../../../database/config";
import { TransactionService } from "../../../database/transaction.service";
import { EmailService } from "../../../email/email.service";
import { MemberRole } from "../../../identity/organizations/domain/member-role.enum";
import { UserRole } from "../../../identity/users/domain/user-role.enum";
import { DateTime } from "../../../lib/date-time";
import { PolicyManagementService } from "../../../policy/application/services/policy-management.service";
import { LimitExceededError } from "../../../policy/domain/limit-exceeded.error";
import { Template } from "../../../templates/domain/template";
import { TemplateRepository } from "../../../templates/infrastructure/template.repository";
import { Passport } from "../../domain/passport";
import { PassportRepository } from "../../infrastructure/passport.repository";
import { PassportsModule } from "../../passports.module";
import { PassportService } from "./passport.service";

const { PASSPORT_CREATE_LIMIT } = PolicyKeyList;

describe("PassportService and the usage of the yearly passport quota", () => {
  let module: TestingModule;
  let service: PassportService;
  let passportRepository: PassportRepository;
  let templateRepository: TemplateRepository;
  let environmentService: EnvironmentService;
  let policyManagement: PolicyManagementService;
  let transactions: TransactionService;

  const subject = SubjectAttributes.create({
    userRole: UserRole.USER,
    memberRole: MemberRole.MEMBER,
  });

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({ ...generateMongoConfig(configService) }),
          inject: [EnvService],
        }),
        PassportsModule,
      ],
    })
      .overrideProvider(EmailService)
      .useValue({ send: vi.fn() })
      .compile();
    await module.init();

    service = module.get(PassportService);
    passportRepository = module.get(PassportRepository);
    templateRepository = module.get(TemplateRepository);
    environmentService = module.get(EnvironmentService);
    policyManagement = module.get(PolicyManagementService, { strict: false });
    transactions = module.get(TransactionService, { strict: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await module.close();
  });

  const blankEnvironment = () =>
    environmentService.createEnvironment({ assetAdministrationShells: [{}] }, false);

  const createBlankPassport = async (organizationId: string) =>
    service.createAndPersistPassport(organizationId, await blankEnvironment());

  const templateOf = async (organizationId: string) =>
    templateRepository.save(
      Template.create({
        organizationId,
        environment: await environmentService.createEnvironment(
          { assetAdministrationShells: [{}] },
          true,
        ),
      }),
    );

  async function organizationWithLimit(limit: number): Promise<string> {
    const organizationId = randomUUID();
    await policyManagement.ensureDefaultPolicies(organizationId);
    await policyManagement.setLimits(organizationId, { [PASSPORT_CREATE_LIMIT]: limit });
    return organizationId;
  }

  const expectUsage = (organizationId: string, expected: number) =>
    expectUsageToEqualRecount(module, organizationId, PASSPORT_CREATE_LIMIT, expected);

  it("counts a blank passport", async () => {
    const organizationId = await organizationWithLimit(5);

    await createBlankPassport(organizationId);
    await createBlankPassport(organizationId);

    await expectUsage(organizationId, 2);
  });

  it("counts a passport that is created from a template", async () => {
    const organizationId = await organizationWithLimit(5);
    const template = await templateOf(organizationId);

    await service.createPassportFromTemplate(organizationId, template.id, subject);

    await expectUsage(organizationId, 1);
  });

  it("counts a passport that is created in the transaction of the caller", async () => {
    const organizationId = await organizationWithLimit(5);
    const environment = await blankEnvironment();

    await transactions.withTransaction((options) =>
      service.createAndPersistPassport(organizationId, environment, undefined, options),
    );

    await expectUsage(organizationId, 1);
  });

  it("counts an imported passport", async () => {
    const organizationId = await organizationWithLimit(5);
    const passport = Passport.create({ organizationId, environment: await blankEnvironment() });

    await transactions.withTransaction((options) =>
      service.persistImportedPassport(passport, options),
    );

    await expectUsage(organizationId, 1);
    expect(await passportRepository.findOne(passport.id)).toBeDefined();
  });

  it("frees the place of a deleted passport", async () => {
    const organizationId = await organizationWithLimit(5);
    const kept = await createBlankPassport(organizationId);
    const deleted = await createBlankPassport(organizationId);

    await service.deletePassport(deleted.id, organizationId, subject);

    await expectUsage(organizationId, 1);
    expect(await passportRepository.findOne(kept.id)).toBeDefined();
  });

  it("gives the organization its full room again when the year turns and keeps every passport", async () => {
    const organizationId = await organizationWithLimit(2);
    const ofThisYear = [
      await createBlankPassport(organizationId),
      await createBlankPassport(organizationId),
    ];
    await expect(createBlankPassport(organizationId)).rejects.toThrow(LimitExceededError);
    vi.spyOn(DateTime, "now").mockReturnValue(new Date(new Date().getFullYear() + 1, 0, 1));

    await createBlankPassport(organizationId);
    await createBlankPassport(organizationId);

    await expect(createBlankPassport(organizationId)).rejects.toThrow(LimitExceededError);
    await expectUsage(organizationId, 2);
    for (const passport of ofThisYear) {
      expect(await passportRepository.findOne(passport.id)).toBeDefined();
    }
  });

  describe("a passport of an earlier year", () => {
    const lastDayOfLastYear = new Date(new Date().getFullYear() - 1, 11, 31, 23, 59, 59);

    const passportOfLastYear = async (organizationId: string) =>
      passportRepository.save(
        Passport.create({
          organizationId,
          environment: await blankEnvironment(),
          createdAt: lastDayOfLastYear,
        }),
      );

    it("does not count", async () => {
      const organizationId = randomUUID();
      const older = await passportOfLastYear(organizationId);
      await policyManagement.ensureDefaultPolicies(organizationId);
      await policyManagement.setLimits(organizationId, { [PASSPORT_CREATE_LIMIT]: 1 });

      await createBlankPassport(organizationId);

      await expectUsage(organizationId, 1);
      expect(await passportRepository.findOne(older.id)).toBeDefined();
    });

    it("frees no place when it is deleted", async () => {
      const organizationId = await organizationWithLimit(1);
      const older = await passportOfLastYear(organizationId);
      await createBlankPassport(organizationId);

      await service.deletePassport(older.id, organizationId, subject);

      expect(await passportRepository.findOne(older.id)).toBeUndefined();
      await expectUsage(organizationId, 1);
      await expect(createBlankPassport(organizationId)).rejects.toThrow(LimitExceededError);
    });
  });

  it("frees the place once when a passport is deleted twice at the same time", async () => {
    const organizationId = await organizationWithLimit(5);
    await createBlankPassport(organizationId);
    const deleted = await createBlankPassport(organizationId);

    const outcomes = await Promise.allSettled([
      service.deletePassport(deleted.id, organizationId, subject),
      service.deletePassport(deleted.id, organizationId, subject),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const [refusal] = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(refusal.reason).toBeInstanceOf(NotFoundInDatabaseException);
    await expectUsage(organizationId, 1);
  });

  it("counts a passport from a template that bulk import stores together with its product link", async () => {
    const organizationId = await organizationWithLimit(5);
    const template = await templateOf(organizationId);
    const storeLink = vi.fn(async () => undefined);

    const passport = await service.createPassportFromTemplate(
      organizationId,
      template.id,
      subject,
      storeLink,
    );

    expect(storeLink).toHaveBeenCalledWith(
      passport,
      expect.objectContaining({ session: expect.anything() }),
    );
    await expectUsage(organizationId, 1);
  });

  it("counts and stores nothing of a passport from a template when the product link cannot be saved", async () => {
    const organizationId = await organizationWithLimit(5);
    const template = await templateOf(organizationId);

    await expect(
      service.createPassportFromTemplate(organizationId, template.id, subject, async () => {
        throw new Error("the product link could not be saved");
      }),
    ).rejects.toThrow("the product link could not be saved");

    await expectUsage(organizationId, 0);
    expect(await passportRepository.countByOrganizationId(organizationId)).toBe(0);
  });

  it("counts nothing when the transaction of the caller fails after the passport was created", async () => {
    const organizationId = await organizationWithLimit(5);
    const environment = await blankEnvironment();

    await expect(
      transactions.withTransaction(async (options) => {
        await service.createAndPersistPassport(organizationId, environment, undefined, options);
        throw new Error("the caller could not store its own data");
      }),
    ).rejects.toThrow("the caller could not store its own data");

    await expectUsage(organizationId, 0);
  });

  it("refuses a passport once the limit is reached and stores nothing of it", async () => {
    const organizationId = await organizationWithLimit(1);
    await createBlankPassport(organizationId);

    await expect(createBlankPassport(organizationId)).rejects.toThrow(LimitExceededError);

    await expectUsage(organizationId, 1);
  });

  it("refuses an import once the limit is reached", async () => {
    const organizationId = await organizationWithLimit(1);
    await createBlankPassport(organizationId);
    const passport = Passport.create({ organizationId, environment: await blankEnvironment() });

    await expect(
      transactions.withTransaction((options) => service.persistImportedPassport(passport, options)),
    ).rejects.toThrow(LimitExceededError);

    expect(await passportRepository.findOne(passport.id)).toBeUndefined();
    await expectUsage(organizationId, 1);
  });

  it("lets exactly one of several passports that are created at the same time take the last place", async () => {
    const organizationId = await organizationWithLimit(5);
    for (let created = 0; created < 4; created++) {
      await createBlankPassport(organizationId);
    }

    const outcomes = await Promise.allSettled(
      Array.from({ length: 5 }, () => createBlankPassport(organizationId)),
    );

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const refusals = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(refusals).toHaveLength(4);
    for (const refusal of refusals) {
      expect(refusal.reason).toBeInstanceOf(LimitExceededError);
    }
    await expectUsage(organizationId, 5);
  });

  it("refuses nothing while the limit is 0", async () => {
    const organizationId = await organizationWithLimit(0);

    await createBlankPassport(organizationId);
    await createBlankPassport(organizationId);

    await expectUsage(organizationId, 2);
  });
});
