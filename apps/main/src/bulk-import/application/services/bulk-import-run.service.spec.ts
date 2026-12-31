import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ForbiddenException } from "@nestjs/common";
import {
  ApiVersionsDto,
  type ApiVersionsDtoType,
  BulkImportRunStatusDto,
  type BulkImportRunStatusDtoType,
  type PolicyKey,
  PolicyKeyList,
  type ValueRequestDto,
} from "@open-dpp/dto";
import { SubjectAttributes } from "../../../aas/domain/security/subject-attributes";
import { UserRole } from "../../../identity/users/domain/user-role.enum";
import { DbSessionOptions } from "../../../database/query-options";
import { Pagination } from "../../../pagination/pagination";
import { PagingResult } from "../../../pagination/paging-result";
import { Passport } from "../../../passports/domain/passport";
import { BulkImportConfig } from "../../domain/bulk-import-config";
import { FieldMapping } from "../../domain/field-mapping";
import { JsonTransformer } from "../../domain/json-transformer";
import { BulkImportProductLink } from "../../domain/bulk-import-product-link";
import { LimitExceededError } from "../../../policy/domain/limit-exceeded.error";
import { BulkImportRun } from "../../domain/bulk-import-run";
import { BulkImportRunItem } from "../../domain/bulk-import-run-item";
import { BulkImportRunService } from "./bulk-import-run.service";
import { NotFoundError } from "@open-dpp/exception";
import { UserContext } from "../../../aas/presentation/environment.service";

describe("BulkImportRunService", () => {
  const submodelIdShort = "Nameplate";

  function buildConfig() {
    return BulkImportConfig.create({
      organizationId: randomUUID(),
      templateId: randomUUID(),
      name: "ERP export",
      idField: "sku",
      submodelMappings: new Map([
        [
          submodelIdShort,
          JsonTransformer.create({
            fieldMappings: [FieldMapping.create({ input: "weightKg", output: "weight" })],
          }),
        ],
      ]),
    });
  }

  function buildFakes() {
    const configRepository = {
      findOneOrFail: vi.fn<(id: string) => Promise<BulkImportConfig>>(),
    };
    const runRepository = {
      save: vi.fn<(run: BulkImportRun) => Promise<BulkImportRun>>(),
      findOneOrFail: vi.fn<(id: string) => Promise<BulkImportRun>>(),
      findAllRunning: vi.fn<() => Promise<BulkImportRun[]>>(),
      findAllByBulkImportConfigId: vi.fn<
        (
          bulkImportConfigId: string,
          options?: {
            pagination?: Pagination;
            filter?: { status?: BulkImportRunStatusDtoType[] };
          },
        ) => Promise<PagingResult<BulkImportRun>>
      >(),
    };
    const runItemRepository = {
      createMany:
        vi.fn<(items: BulkImportRunItem[], options?: DbSessionOptions) => Promise<void>>(),
      findAllByRunId:
        vi.fn<(id: string, pagination?: Pagination) => Promise<PagingResult<BulkImportRunItem>>>(),
      save: vi.fn<(item: BulkImportRunItem, options?: DbSessionOptions) => Promise<void>>(),
    };
    const productLinkRepository = {
      findOne:
        vi.fn<
          (
            organizationId: string,
            templateId: string,
            externalId: string,
          ) => Promise<BulkImportProductLink | undefined>
        >(),
      save: vi.fn<
        (link: BulkImportProductLink, options?: DbSessionOptions) => Promise<BulkImportProductLink>
      >(),
    };
    const passportService = {
      createPassportFromTemplate:
        vi.fn<
          (
            organizationId: string,
            templateId: string,
            subject: SubjectAttributes,
            storeAlongside?: (passport: Passport, options: DbSessionOptions) => Promise<unknown>,
          ) => Promise<Passport>
        >(),
      digitalProductDocumentService: {
        modifyValueOfMultipleSubmodels:
          vi.fn<
            (
              correlationId: string,
              organizationId: string,
              id: string,
              body: Record<string, ValueRequestDto>,
              userContext: UserContext,
              version: ApiVersionsDtoType,
            ) => Promise<void>
          >(),
      },
    };
    // Unlimited by default; tests that care about the cap re-mock enforce().
    const policyService = {
      enforce:
        vi.fn<
          (
            organizationId: string,
            keys: PolicyKey[],
          ) => Promise<{ key: string; used: number; limit: number; reset?: Date } | null>
        >(),
    };
    policyService.enforce.mockResolvedValue(null);

    const service = new BulkImportRunService(
      runRepository as any,
      runItemRepository as any,
      configRepository as any,
      productLinkRepository as any,
      passportService as any,
      policyService as any,
    );

    return {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
      policyService,
    };
  }

  it("createRun persists a pending run and its items, and returns immediately", async () => {
    const { service, runRepository, runItemRepository, configRepository } = buildFakes();
    const config = buildConfig();
    const subject = SubjectAttributes.create({ userRole: UserRole.USER });
    const rows = [
      { sku: "1", weightKg: 1 },
      { sku: "2", weightKg: 2 },
    ];

    // The fire-and-forget processRun() will still run in the background; wire it to resolve quietly
    // instead of hitting unmocked collaborators, since save() happens before processRun() starts.
    const savedRuns = new Map<string, BulkImportRun>();
    runRepository.save.mockImplementation(async (run: BulkImportRun) => {
      savedRuns.set(run.id, run);
      return run;
    });
    runRepository.findOneOrFail.mockImplementation(async (id: string) => savedRuns.get(id)!);
    configRepository.findOneOrFail.mockResolvedValue(config);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [] }),
    );

    const run = await service.createRun(config, rows, subject, randomUUID());

    expect(run.status).toEqual(BulkImportRunStatusDto.Pending);
    expect(run.totalCount).toEqual(2);
    expect(runRepository.save).toHaveBeenCalledWith(run);
    expect(runItemRepository.createMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ rowIndex: 0, inputData: rows[0], externalId: "1" }),
        expect.objectContaining({ rowIndex: 1, inputData: rows[1], externalId: "2" }),
      ]),
    );
  });

  it("createRun stores externalId as null for a row whose id field can't be evaluated", async () => {
    const { service, runRepository, runItemRepository, configRepository } = buildFakes();
    const config = BulkImportConfig.create({
      organizationId: randomUUID(),
      templateId: randomUUID(),
      name: "Broken id field",
      // Backtick-quoting can't rescue an embedded backtick, so this reliably throws on evaluate.
      idField: "a`b",
      submodelMappings: new Map(),
    });
    const subject = SubjectAttributes.create({ userRole: UserRole.USER });
    const rows = [{ sku: "1" }];

    const savedRuns = new Map<string, BulkImportRun>();
    runRepository.save.mockImplementation(async (run: BulkImportRun) => {
      savedRuns.set(run.id, run);
      return run;
    });
    runRepository.findOneOrFail.mockImplementation(async (id: string) => savedRuns.get(id)!);
    configRepository.findOneOrFail.mockResolvedValue(config);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [] }),
    );

    await service.createRun(config, rows, subject, randomUUID());

    expect(runItemRepository.createMany).toHaveBeenCalledWith([
      expect.objectContaining({ rowIndex: 0, externalId: null }),
    ]);
  });

  it("processRun creates a new passport and product link atomically when no link exists yet", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    const item = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "4711", weightKg: 12 },
      externalId: "4711",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [item] }),
    );
    productLinkRepository.findOne.mockResolvedValue(undefined);
    // No real Mongo session in these unit tests. The passport service runs what it is handed in
    // the transaction that stores the passport; its session is `transaction` here.
    const transaction: DbSessionOptions = {};
    passportService.createPassportFromTemplate.mockImplementation(
      async (_organizationId, _templateId, _subject, storeAlongside) => {
        const passport = { id: "passport-1" } as Passport;
        await storeAlongside?.(passport, transaction);
        return passport;
      },
    );
    const extractIdValueSpy = vi.spyOn(config, "extractIdValue");

    await (service as any).processRun(run.id);

    // Processing must reuse the item's already-extracted externalId, not recompute it.
    expect(extractIdValueSpy).not.toHaveBeenCalled();
    expect(passportService.createPassportFromTemplate).toHaveBeenCalledWith(
      run.organizationId,
      config.templateId,
      run.subject,
      expect.any(Function),
    );
    expect(productLinkRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: run.organizationId,
        templateId: config.templateId,
        externalId: "4711",
        passportId: "passport-1",
      }),
      transaction,
    );
    const expectedValueRequest: Record<string, ValueRequestDto> = {
      [submodelIdShort]: { weight: 12 },
    };
    // @ts-ignore
    expect(
      passportService.digitalProductDocumentService.modifyValueOfMultipleSubmodels,
    ).toHaveBeenCalledWith(
      run.id,
      run.organizationId,
      "passport-1",
      expectedValueRequest,
      { subject: run.subject, userId: run.userId },
      ApiVersionsDto.v2,
    );
    expect(item.status).toEqual("created");
    expect(item.passportId).toEqual("passport-1");
    expect(run.status).toEqual(BulkImportRunStatusDto.Completed);
    expect(run.succeededCount).toEqual(1);
  });

  it("processRun updates the existing passport when a link already matches", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    const item = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "4711", weightKg: 12 },
      externalId: "4711",
    });
    const existingLink = BulkImportProductLink.create({
      organizationId: run.organizationId,
      templateId: config.templateId,
      externalId: "4711",
      passportId: "existing-passport",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [item] }),
    );
    productLinkRepository.findOne.mockResolvedValue(existingLink);

    await (service as any).processRun(run.id);

    expect(passportService.createPassportFromTemplate).not.toHaveBeenCalled();
    expect(productLinkRepository.save).not.toHaveBeenCalled();
    expect(item.status).toEqual("updated");
    expect(item.passportId).toEqual("existing-passport");
    expect(run.status).toEqual(BulkImportRunStatusDto.Completed);
  });

  it("marks a row failed instead of creating a passport once the passport limit is reached", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
      policyService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    const item = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "4711", weightKg: 12 },
      externalId: "4711",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [item] }),
    );
    productLinkRepository.findOne.mockResolvedValue(undefined);
    policyService.enforce.mockResolvedValue({
      key: "PASSPORT_CREATE_LIMIT",
      used: 10,
      limit: 10,
      reset: new Date(2027, 0, 1),
    });

    await (service as any).processRun(run.id);

    expect(policyService.enforce).toHaveBeenCalledWith(run.organizationId, [
      PolicyKeyList.PASSPORT_CREATE_LIMIT,
    ]);
    expect(passportService.createPassportFromTemplate).not.toHaveBeenCalled();
    expect(productLinkRepository.save).not.toHaveBeenCalled();
    expect(item.status).toEqual("failed");
    expect(item.error).toEqual(
      "Passport limit exceeded: 10/10 passports used this year. No further passports can be created until January 1, 2027.",
    );
    expect(run.failedCount).toEqual(1);
    expect(run.status).toEqual(BulkImportRunStatusDto.CompletedWithErrors);
  });

  it("gives a row the same error when another request takes the last place while its passport is created", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    const item = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "4711", weightKg: 12 },
      externalId: "4711",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [item] }),
    );
    productLinkRepository.findOne.mockResolvedValue(undefined);
    // The check before the transaction still saw a free place; the transaction did not.
    passportService.createPassportFromTemplate.mockRejectedValue(
      new LimitExceededError({
        key: PolicyKeyList.PASSPORT_CREATE_LIMIT,
        used: 10,
        limit: 10,
        reset: new Date(2027, 0, 1),
      }),
    );

    await (service as any).processRun(run.id);

    expect(productLinkRepository.save).not.toHaveBeenCalled();
    expect(item.status).toEqual("failed");
    expect(item.error).toEqual(
      "Passport limit exceeded: 10/10 passports used this year. No further passports can be created until January 1, 2027.",
    );
    expect(run.status).toEqual(BulkImportRunStatusDto.CompletedWithErrors);
  });

  it("still updates rows linked to an existing passport when the passport limit is reached", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
      policyService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    const item = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "4711", weightKg: 12 },
      externalId: "4711",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [item] }),
    );
    productLinkRepository.findOne.mockResolvedValue(
      BulkImportProductLink.create({
        organizationId: run.organizationId,
        templateId: config.templateId,
        externalId: "4711",
        passportId: "existing-passport",
      }),
    );
    policyService.enforce.mockResolvedValue({
      key: "PASSPORT_CREATE_LIMIT",
      used: 10,
      limit: 10,
      reset: new Date(2027, 0, 1),
    });

    await (service as any).processRun(run.id);

    // No new passport is needed, so the cap must not block the update.
    expect(policyService.enforce).not.toHaveBeenCalled();
    expect(passportService.createPassportFromTemplate).not.toHaveBeenCalled();
    expect(item.status).toEqual("updated");
    expect(run.status).toEqual(BulkImportRunStatusDto.Completed);
  });

  it("marks a row failed when the id field is missing, without stopping other rows", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 2,
    });
    const missingIdItem = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { weightKg: 12 },
      externalId: null,
    });
    const okItem = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 1,
      inputData: { sku: "4711", weightKg: 12 },
      externalId: "4711",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [missingIdItem, okItem] }),
    );
    productLinkRepository.findOne.mockResolvedValue(undefined);
    passportService.createPassportFromTemplate.mockResolvedValue({ id: "passport-1" } as Passport);

    await (service as any).processRun(run.id);

    expect(missingIdItem.status).toEqual("failed");
    expect(missingIdItem.error).toContain("sku");
    expect(okItem.status).toEqual("created");
    expect(run.succeededCount).toEqual(1);
    expect(run.failedCount).toEqual(1);
    expect(run.status).toEqual(BulkImportRunStatusDto.CompletedWithErrors);
  });

  it("marks a row failed when the passport has no submodel matching the mapping's idShort", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    const item = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "4711", weightKg: 12 },
      externalId: "4711",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [item] }),
    );
    productLinkRepository.findOne.mockResolvedValue(undefined);
    passportService.createPassportFromTemplate.mockResolvedValue({ id: "passport-1" } as Passport);
    passportService.digitalProductDocumentService.modifyValueOfMultipleSubmodels.mockRejectedValue(
      new NotFoundError(`Environment has no submodel with identifier "${submodelIdShort}".`),
    );
    await (service as any).processRun(run.id);

    expect(item.status).toEqual("failed");
    expect(item.error).toContain(submodelIdShort);
    expect(run.failedCount).toEqual(1);
  });

  it("isolates a per-row failure from another passport-write error", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 2,
    });
    const failingItem = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "bad", weightKg: 1 },
      externalId: "bad",
    });
    const okItem = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 1,
      inputData: { sku: "good", weightKg: 2 },
      externalId: "good",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [failingItem, okItem] }),
    );
    productLinkRepository.findOne.mockResolvedValue(undefined);
    passportService.createPassportFromTemplate.mockImplementation(async () => {
      throw new Error("boom");
    });

    await (service as any).processRun(run.id);

    expect(failingItem.status).toEqual("failed");
    expect(failingItem.error).toEqual("boom");
    // okItem also hits the same failing stub, proving the loop kept going past the first failure.
    expect(okItem.status).toEqual("failed");
    expect(run.succeededCount).toEqual(0);
    expect(run.failedCount).toEqual(2);
    expect(runItemRepository.save).toHaveBeenCalledTimes(2);
  });

  it("processRun on resume only reprocesses rows still pending, leaving resolved rows untouched", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 2,
    });
    // Simulates state as it stood right before the crash: one row already finished...
    run.recordItemOutcome(true);
    const alreadyCreatedItem = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "done", weightKg: 1 },
      externalId: "done",
    });
    alreadyCreatedItem.assignPassport("passport-already-done");
    alreadyCreatedItem.markCreated();
    // ...and one row that never got started.
    const pendingItem = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 1,
      inputData: { sku: "todo", weightKg: 2 },
      externalId: "todo",
    });

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({
        pagination: Pagination.create({}),
        items: [alreadyCreatedItem, pendingItem],
      }),
    );
    productLinkRepository.findOne.mockResolvedValue(undefined);
    passportService.createPassportFromTemplate.mockResolvedValue({
      id: "passport-new",
    } as Passport);

    await (service as any).processRun(run.id);

    expect(passportService.createPassportFromTemplate).toHaveBeenCalledTimes(1);
    expect(passportService.createPassportFromTemplate).toHaveBeenCalledWith(
      run.organizationId,
      config.templateId,
      run.subject,
      expect.anything(),
    );
    expect(alreadyCreatedItem.passportId).toEqual("passport-already-done");
    expect(pendingItem.status).toEqual("created");
    expect(pendingItem.passportId).toEqual("passport-new");
    // 1 from before the crash + 1 from this resume, not double-counted.
    expect(run.succeededCount).toEqual(2);
    expect(run.status).toEqual(BulkImportRunStatusDto.Completed);
    expect(runItemRepository.save).toHaveBeenCalledTimes(1);
  });

  it("processRun applies batch counts correctly at checkpoints", async () => {
    const {
      service,
      configRepository,
      runRepository,
      runItemRepository,
      productLinkRepository,
      passportService,
    } = buildFakes();
    const config = buildConfig();
    const run = BulkImportRun.create({
      bulkImportConfigId: config.id,
      organizationId: config.organizationId,
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 50,
    });
    const items = Array.from({ length: 50 }, (_, i) =>
      BulkImportRunItem.create({
        runId: run.id,
        rowIndex: i,
        inputData: { sku: String(i), weightKg: i },
        externalId: String(i),
      }),
    );

    configRepository.findOneOrFail.mockResolvedValue(config);
    runRepository.findOneOrFail.mockResolvedValue(run);
    runRepository.save.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items }),
    );
    productLinkRepository.findOne.mockResolvedValue(undefined);
    passportService.createPassportFromTemplate.mockResolvedValue({ id: "passport-1" } as Passport);

    await (service as any).processRun(run.id);

    // All 50 items processed successfully, run should be completed
    expect(run.succeededCount).toEqual(50);
    expect(run.failedCount).toEqual(0);
    expect(run.status).toEqual(BulkImportRunStatusDto.Completed);
  });

  it("onApplicationBootstrap resumes stale runs instead of marking them interrupted", async () => {
    const { service, runRepository } = buildFakes();
    const run = BulkImportRun.create({
      bulkImportConfigId: randomUUID(),
      organizationId: randomUUID(),
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    run.startOrResume([]);
    runRepository.findAllRunning.mockResolvedValue([run]);
    const processRunSpy = vi
      .spyOn(service as any, "processRun")
      .mockResolvedValue(undefined as never);

    await service.onApplicationBootstrap();

    expect(processRunSpy).toHaveBeenCalledWith(run.id);
    expect(run.status).toEqual(BulkImportRunStatusDto.Running);
    expect(runRepository.save).not.toHaveBeenCalled();
  });

  it("findAllByBulkImportConfigId delegates to the repository", async () => {
    const { service, runRepository } = buildFakes();
    const page = PagingResult.create({ pagination: Pagination.create({}), items: [] });
    runRepository.findAllByBulkImportConfigId.mockResolvedValue(page);

    const result = await service.findAllByBulkImportConfigId("config-1");

    expect(result).toBe(page);
    expect(runRepository.findAllByBulkImportConfigId).toHaveBeenCalledWith("config-1", {
      pagination: undefined,
    });
  });

  it("findByIdAndCheckOwnership rejects a run from another organization", async () => {
    const { service, runRepository } = buildFakes();
    const run = BulkImportRun.create({
      bulkImportConfigId: randomUUID(),
      organizationId: "other-org",
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    runRepository.findOneOrFail.mockResolvedValue(run);

    await expect(service.findByIdAndCheckOwnership(run.id, "my-org")).rejects.toThrow(
      ForbiddenException,
    );
  });

  it("findItemsForRun checks ownership before returning the run's items", async () => {
    const { service, runRepository, runItemRepository } = buildFakes();
    const run = BulkImportRun.create({
      bulkImportConfigId: randomUUID(),
      organizationId: "my-org",
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    const item = BulkImportRunItem.create({
      runId: run.id,
      rowIndex: 0,
      inputData: { sku: "1" },
      externalId: "1",
    });
    runRepository.findOneOrFail.mockResolvedValue(run);
    runItemRepository.findAllByRunId.mockResolvedValue(
      PagingResult.create({ pagination: Pagination.create({}), items: [item] }),
    );

    const result = await service.findItemsForRun(run.id, "my-org");

    expect(result.items).toEqual([item]);
    expect(runItemRepository.findAllByRunId).toHaveBeenCalledWith(run.id, undefined);
  });

  it("findItemsForRun rejects a run from another organization", async () => {
    const { service, runRepository, runItemRepository } = buildFakes();
    const run = BulkImportRun.create({
      bulkImportConfigId: randomUUID(),
      organizationId: "other-org",
      subject: SubjectAttributes.create({ userRole: UserRole.USER }),
      userId: randomUUID(),
      totalCount: 1,
    });
    runRepository.findOneOrFail.mockResolvedValue(run);

    await expect(service.findItemsForRun(run.id, "my-org")).rejects.toThrow(ForbiddenException);
    expect(runItemRepository.findAllByRunId).not.toHaveBeenCalled();
  });

  describe("interruptRun", () => {
    it("interrupts a running run and returns it with Interrupted status", async () => {
      const { service, runRepository } = buildFakes();
      const run = BulkImportRun.create({
        bulkImportConfigId: randomUUID(),
        organizationId: "my-org",
        subject: SubjectAttributes.create({ userRole: UserRole.USER }),
        userId: randomUUID(),
        totalCount: 100,
      });
      run.startOrResume([]);
      runRepository.findOneOrFail.mockResolvedValue(run);
      runRepository.save.mockResolvedValue(run);

      const result = await service.interruptRun(run.id, "my-org");

      expect(result.status).toEqual(BulkImportRunStatusDto.Interrupted);
      expect(runRepository.save).toHaveBeenCalledWith(run);
    });

    it("does not change status of an already completed run", async () => {
      const { service, runRepository } = buildFakes();
      const run = BulkImportRun.create({
        bulkImportConfigId: randomUUID(),
        organizationId: "my-org",
        subject: SubjectAttributes.create({ userRole: UserRole.USER }),
        userId: randomUUID(),
        totalCount: 1,
      });
      run.startOrResume([]);
      run.recordItemOutcome(true);
      run.complete();
      runRepository.findOneOrFail.mockResolvedValue(run);

      const result = await service.interruptRun(run.id, "my-org");

      expect(result.status).toEqual(BulkImportRunStatusDto.Completed);
      expect(runRepository.save).not.toHaveBeenCalled();
    });

    it("rejects interruption of a run from another organization", async () => {
      const { service, runRepository } = buildFakes();
      const run = BulkImportRun.create({
        bulkImportConfigId: randomUUID(),
        organizationId: "other-org",
        subject: SubjectAttributes.create({ userRole: UserRole.USER }),
        userId: randomUUID(),
        totalCount: 1,
      });
      run.startOrResume([]);
      runRepository.findOneOrFail.mockResolvedValue(run);

      await expect(service.interruptRun(run.id, "my-org")).rejects.toThrow(ForbiddenException);
    });
  });
});
