import type { TestingModule } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";

import { Test } from "@nestjs/testing";

import { EnvModule, EnvService } from "@open-dpp/env";
import { passportsPlainFactory } from "@open-dpp/testing";
import { Model, Model as MongooseModel } from "mongoose";

import { AasModule } from "../../aas/aas.module";
import { Environment } from "../../aas/domain/environment";

import { generateMongoConfig } from "../../database/config";
import { describeEuSemanticPersistence } from "../../digital-product-document/infrastructure/eu-semantic-persistence.test-helpers";
import { EuSemantic } from "../../digital-product-document/domain/eu-semantic";
import {
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
} from "../../digital-product-document/domain/digital-product-document-status";
import { PassportEditingMode } from "../../digital-product-document/domain/editing-mode";
import { encodeCursor, Pagination } from "../../pagination/pagination";
import { PagingResult } from "../../pagination/paging-result";
import { Period } from "../../time/period";
import { Passport } from "../domain/passport";
import { PassportFindOptions, PassportRepository } from "./passport.repository";
import { PassportDoc, PassportDocVersion, PassportSchema } from "./passport.schema";
import { EmailService } from "../../email/email.service";

describe("passportRepository", () => {
  let passportRepository: PassportRepository;
  let PassportDocument: MongooseModel<PassportDoc>;
  let module: TestingModule;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        EnvModule.forRoot(),
        // AasModule reaches the organizations through the media module; they publish events
        EventEmitterModule.forRoot(),
        MongooseModule.forRootAsync({
          imports: [EnvModule],
          useFactory: (configService: EnvService) => ({
            ...generateMongoConfig(configService),
          }),
          inject: [EnvService],
        }),
        MongooseModule.forFeature([
          {
            name: PassportDoc.name,
            schema: PassportSchema,
          },
        ]),
        AasModule,
      ],
      providers: [PassportRepository],
    })
      .overrideProvider(EmailService)
      .useValue({
        send: vi.fn(),
      })
      .compile();

    passportRepository = module.get<PassportRepository>(PassportRepository);
    PassportDocument = module.get<Model<PassportDoc>>(getModelToken(PassportDoc.name));
  });

  it("should save a passport", async () => {
    const passport = Passport.create({
      id: randomUUID(),
      organizationId: randomUUID(),
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [randomUUID()],
        conceptDescriptions: [randomUUID()],
      }),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Published,
      }),
    });
    await passportRepository.save(passport);
    const foundAas = await passportRepository.findOneOrFail(passport.id);
    expect(foundAas).toEqual(passport);
  });

  it(`should load and migrate passport from version 1.0.0 to 1.1.0`, async () => {
    const id = randomUUID();
    const now = new Date();
    const legacyDoc = new PassportDocument({
      _id: id,
      _schemaVersion: PassportDocVersion.v1_0_0,
      organizationId: randomUUID(),
      templateId: randomUUID(),
      environment: {
        submodels: [randomUUID()],
        assetAdministrationShells: [randomUUID()],
        conceptDescriptions: [],
      },
      createdAt: now,
      updatedAt: now,
    });
    await legacyDoc.save({ validateBeforeSave: false });
    const foundPassport = await passportRepository.findOneOrFail(id);
    expect(foundPassport).toEqual(
      Passport.fromPlain({
        id,
        environment: Environment.fromPlain(legacyDoc.environment),
        templateId: legacyDoc.templateId,
        organizationId: legacyDoc.organizationId,
        createdAt: legacyDoc.createdAt,
        updatedAt: legacyDoc.updatedAt,
        lastStatusChange: DigitalProductDocumentStatusChange.create({}),
      }),
    );
  });

  it(`should load and migrate passport from version 1.1.0 to 1.2.0`, async () => {
    const id = randomUUID();
    const now = new Date();
    const legacyDoc = new PassportDocument({
      _id: id,
      _schemaVersion: PassportDocVersion.v1_1_0,
      organizationId: randomUUID(),
      templateId: randomUUID(),
      environment: {
        submodels: [randomUUID()],
        assetAdministrationShells: [randomUUID()],
        conceptDescriptions: [],
      },
      createdAt: now,
      updatedAt: now,
      lastStatusChange: {
        currentStatus: DigitalProductDocumentStatus.Draft,
      },
    });
    await legacyDoc.save({ validateBeforeSave: false });
    const foundPassport = await passportRepository.findOneOrFail(id);
    expect(foundPassport.getEditingMode()).toEqual(PassportEditingMode.Full);
    expect(foundPassport).toEqual(
      Passport.fromPlain({
        id,
        environment: Environment.fromPlain(legacyDoc.environment),
        templateId: legacyDoc.templateId,
        organizationId: legacyDoc.organizationId,
        createdAt: legacyDoc.createdAt,
        updatedAt: legacyDoc.updatedAt,
        lastStatusChange: DigitalProductDocumentStatusChange.create({
          currentStatus: DigitalProductDocumentStatus.Draft,
        }),
        editingMode: PassportEditingMode.Full,
      }),
    );
  });

  it("should delete a passport", async () => {
    const passport = Passport.create({
      id: randomUUID(),
      organizationId: randomUUID(),
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [randomUUID()],
        conceptDescriptions: [randomUUID()],
      }),
    });
    await passportRepository.save(passport);
    await passportRepository.deleteById(passport.id);
    const foundAas = await passportRepository.findOne(passport.id);
    expect(foundAas).toBeUndefined();
  });

  it("should filter passports of version 1.0.0 as draft", async () => {
    const date1 = new Date("2022-01-01T00:00:00.000Z");
    const date2 = new Date("2022-02-01T00:00:00.000Z");
    const organizationId = randomUUID();
    const createLegacyDoc = async (date: Date) => {
      const legacyDoc = new PassportDocument({
        _id: randomUUID(),
        _schemaVersion: PassportDocVersion.v1_0_0,
        organizationId,
        templateId: randomUUID(),
        environment: {
          submodels: [],
          assetAdministrationShells: [],
          conceptDescriptions: [],
        },
        createdAt: date,
        updatedAt: date,
      });
      return await legacyDoc.save({ validateBeforeSave: false });
    };

    const legacyDoc1 = await createLegacyDoc(date1);
    const legacyDoc2 = await createLegacyDoc(date2);
    let foundPassports = await passportRepository.findAllByOrganizationId(organizationId, {
      filter: {
        status: [DigitalProductDocumentStatus.Draft],
      },
    });
    expect(foundPassports.items.map((p) => p.id)).toEqual([legacyDoc2.id, legacyDoc1.id]);
    foundPassports = await passportRepository.findAllByOrganizationId(organizationId, {
      filter: {
        status: [DigitalProductDocumentStatus.Published],
      },
    });
    expect(foundPassports.items.map((p) => p.id)).toEqual([]);
  });

  it("should find all passports of organization", async () => {
    const organizationId = randomUUID();
    const otherOrganizationId = randomUUID();

    const date1 = new Date("2022-01-01T00:00:00.000Z");
    const date2 = new Date("2022-02-01T00:00:00.000Z");
    const date3 = new Date("2022-03-01T00:00:00.000Z");
    const date4 = new Date("2022-03-02T00:00:00.000Z");
    const date5 = new Date("2022-03-03T00:00:00.000Z");

    const p1 = Passport.create({
      id: randomUUID(),
      organizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [randomUUID()],
        conceptDescriptions: [randomUUID()],
      }),
      createdAt: date1,
    });
    const p2OtherOrganization = Passport.create({
      id: randomUUID(),
      organizationId: otherOrganizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [randomUUID()],
      }),
      createdAt: date2,
    });
    const p3 = Passport.create({
      id: randomUUID(),
      organizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
      }),
      createdAt: date3,
    });
    const p4 = Passport.create({
      id: randomUUID(),
      organizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
      }),
      createdAt: date4,
    });

    const p5 = Passport.create({
      id: randomUUID(),
      organizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
      }),
      createdAt: date5,
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Archived,
      }),
    });

    await passportRepository.save(p1);
    await passportRepository.save(p2OtherOrganization);
    await passportRepository.save(p3);
    await passportRepository.save(p4);
    await passportRepository.save(p5);

    let foundPassports = await passportRepository.findAllByOrganizationId(organizationId);

    expect(foundPassports).toEqual(
      PagingResult.create({
        pagination: Pagination.create({ limit: 100 }),
        items: [p5, p4, p3, p1],
        totalCount: 4,
      }),
    );

    foundPassports = await passportRepository.findAllByOrganizationId(organizationId, {
      filter: {
        status: [DigitalProductDocumentStatus.Archived],
      },
    });

    expect(foundPassports).toEqual(
      PagingResult.create({
        pagination: Pagination.create({ limit: 100 }),
        items: [p5],
        totalCount: 1,
      }),
    );

    let pagination = Pagination.create({
      cursor: encodeCursor(p4.createdAt.toISOString(), p4.id),
    });
    foundPassports = await passportRepository.findAllByOrganizationId(organizationId, {
      pagination,
    });
    expect(foundPassports).toEqual(
      PagingResult.create({
        pagination: Pagination.create({}),
        items: [p3, p1],
        totalCount: 4,
      }),
    );
    pagination = Pagination.create({
      cursor: encodeCursor(p4.createdAt.toISOString(), p4.id),
      limit: 1,
    });
    foundPassports = await passportRepository.findAllByOrganizationId(organizationId, {
      pagination,
    });
    expect(foundPassports).toEqual(
      PagingResult.create({
        pagination: Pagination.create({
          cursor: encodeCursor(p3.createdAt.toISOString(), p3.id),
          limit: 1,
        }),
        items: [p3],
        totalCount: 4,
      }),
    );
  });

  it("handles identical createdAt timestamps via _id tiebreaker (no overlap, no loss)", async () => {
    const organizationId = randomUUID();
    const sharedDate = new Date("2024-01-15T12:00:00.000Z");
    const makePassport = (createdAt: Date) =>
      Passport.create({
        id: randomUUID(),
        organizationId,
        environment: Environment.create({
          assetAdministrationShells: [randomUUID()],
        }),
        createdAt,
      });

    const pFirst = makePassport(sharedDate);
    const pSecond = makePassport(sharedDate);
    const pThird = makePassport(new Date("2024-01-14T12:00:00.000Z"));
    await passportRepository.save(pFirst);
    await passportRepository.save(pSecond);
    await passportRepository.save(pThird);

    const page1 = await passportRepository.findAllByOrganizationId(organizationId, {
      pagination: Pagination.create({ limit: 1 }),
    });
    expect(page1.items).toHaveLength(1);
    expect(page1.pagination.cursor).not.toBeNull();

    const page2 = await passportRepository.findAllByOrganizationId(organizationId, {
      pagination: Pagination.create({ limit: 1, cursor: page1.pagination.cursor! }),
    });
    expect(page2.items).toHaveLength(1);
    expect(page2.pagination.cursor).not.toBeNull();

    const page3 = await passportRepository.findAllByOrganizationId(organizationId, {
      pagination: Pagination.create({ limit: 1, cursor: page2.pagination.cursor! }),
    });
    expect(page3.items).toHaveLength(1);

    const allIds = [page1.items[0].id, page2.items[0].id, page3.items[0].id].sort();
    expect(allIds).toEqual([pFirst.id, pSecond.id, pThird.id].sort());
  });

  it("findByIds — returns a Map keyed by passport id for all matching ids", async () => {
    const orgId = randomUUID();
    const p1 = Passport.create({
      id: randomUUID(),
      organizationId: orgId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [randomUUID()],
        conceptDescriptions: [],
      }),
    });
    const p2 = Passport.create({
      id: randomUUID(),
      organizationId: orgId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [],
        conceptDescriptions: [],
      }),
    });
    await passportRepository.save(p1);
    await passportRepository.save(p2);

    const result = await passportRepository.findByIds([p1.id, p2.id]);

    expect(result.size).toBe(2);
    expect(result.get(p1.id)).toEqual(p1);
    expect(result.get(p2.id)).toEqual(p2);
  });

  it("findByIds — returns empty map when ids list is empty", async () => {
    const result = await passportRepository.findByIds([]);
    expect(result.size).toBe(0);
  });

  it("findByIds — ignores ids that do not exist in the DB", async () => {
    const missingId = randomUUID();
    const result = await passportRepository.findByIds([missingId]);
    expect(result.size).toBe(0);
  });

  it("keeps the status filter when paginating with a cursor", async () => {
    const organizationId = randomUUID();
    const archived = (createdAt: Date) =>
      Passport.create({
        id: randomUUID(),
        organizationId,
        environment: Environment.create({ assetAdministrationShells: [randomUUID()] }),
        createdAt,
        lastStatusChange: DigitalProductDocumentStatusChange.create({
          previousStatus: DigitalProductDocumentStatus.Draft,
          currentStatus: DigitalProductDocumentStatus.Archived,
        }),
      });
    const published = (createdAt: Date) =>
      Passport.create({
        id: randomUUID(),
        organizationId,
        environment: Environment.create({ assetAdministrationShells: [randomUUID()] }),
        createdAt,
        lastStatusChange: DigitalProductDocumentStatusChange.create({
          previousStatus: DigitalProductDocumentStatus.Draft,
          currentStatus: DigitalProductDocumentStatus.Published,
        }),
      });

    const a1 = archived(new Date("2022-01-01T00:00:00.000Z"));
    const p1 = published(new Date("2022-01-02T00:00:00.000Z"));
    const a2 = archived(new Date("2022-01-03T00:00:00.000Z"));
    const p2 = published(new Date("2022-01-04T00:00:00.000Z"));
    for (const passport of [a1, p1, a2, p2]) {
      await passportRepository.save(passport);
    }

    // First page: newest archived passport only, total counts every archived doc (not the page).
    const firstPage = await passportRepository.findAllByOrganizationId(organizationId, {
      pagination: Pagination.create({ limit: 1 }),
      filter: { status: [DigitalProductDocumentStatus.Archived] },
    });
    expect(firstPage.items.map((p) => p.id)).toEqual([a2.id]);
    expect(firstPage.totalCount).toBe(2);

    // Second page must stay within the Archived filter — before the fix the cursor $or
    // overwrote the status $or and this returned the published p1.
    const secondPage = await passportRepository.findAllByOrganizationId(organizationId, {
      pagination: Pagination.create({ cursor: firstPage.pagination.cursor ?? undefined, limit: 1 }),
      filter: { status: [DigitalProductDocumentStatus.Archived] },
    });
    expect(secondPage.items.map((p) => p.id)).toEqual([a1.id]);
    expect(secondPage.totalCount).toBe(2);
  });

  describe("template and period filters", () => {
    const organizationId = randomUUID();
    const templateA = randomUUID();
    const templateB = randomUUID();
    const createPassport = (createdAt: string, templateId?: string) =>
      Passport.create({
        id: randomUUID(),
        organizationId,
        templateId,
        environment: Environment.create({ assetAdministrationShells: [randomUUID()] }),
        createdAt: new Date(createdAt),
      });
    const a1 = createPassport("2022-01-01T00:00:00.000Z", templateA);
    const b1 = createPassport("2022-02-01T00:00:00.000Z", templateB);
    const a2 = createPassport("2022-03-01T00:00:00.000Z", templateA);
    const noTemplate = createPassport("2022-04-01T00:00:00.000Z");

    beforeAll(async () => {
      for (const passport of [a1, b1, a2, noTemplate]) {
        await passportRepository.save(passport);
      }
    });

    const findIds = async (filter: PassportFindOptions["filter"]) =>
      (await passportRepository.findAllByOrganizationId(organizationId, { filter })).items.map(
        (p) => p.id,
      );

    it("filters by several template ids", async () => {
      expect(await findIds({ templateIds: [templateA, templateB] })).toEqual([a2.id, b1.id, a1.id]);
      expect(await findIds({ templateIds: [templateA] })).toEqual([a2.id, a1.id]);
    });

    it("does not filter by template when templateIds is empty", async () => {
      expect(await findIds({ templateIds: [] })).toEqual([noTemplate.id, a2.id, b1.id, a1.id]);
    });

    it("filters by an open-ended and a closed period on createdAt", async () => {
      expect(
        await findIds({ period: Period.fromIso({ start: "2022-02-01T00:00:00.000Z" }) }),
      ).toEqual([noTemplate.id, a2.id, b1.id]);
      expect(
        await findIds({ period: Period.fromIso({ end: "2022-02-01T00:00:00.000Z" }) }),
      ).toEqual([b1.id, a1.id]);
      expect(
        await findIds({
          period: Period.fromIso({
            start: "2022-01-15T00:00:00.000Z",
            end: "2022-03-15T00:00:00.000Z",
          }),
        }),
      ).toEqual([a2.id, b1.id]);
    });

    it("combines template, period and status filters", async () => {
      expect(
        await findIds({
          templateIds: [templateA],
          period: Period.fromIso({ start: "2022-02-01T00:00:00.000Z" }),
          status: [DigitalProductDocumentStatus.Draft],
        }),
      ).toEqual([a2.id]);
    });
  });

  it("countByOrganizationId — counts only the passports of the given organization", async () => {
    const organizationId = randomUUID();
    const otherOrganizationId = randomUUID();

    const newPassport = (orgId: string) =>
      Passport.fromPlain(
        passportsPlainFactory.build({
          organizationId: orgId,
          environment: {
            assetAdministrationShells: [randomUUID()],
            submodels: [],
            conceptDescriptions: [],
          },
        }),
      );

    await passportRepository.save(newPassport(organizationId));
    await passportRepository.save(newPassport(organizationId));
    await passportRepository.save(newPassport(otherOrganizationId));

    expect(await passportRepository.countByOrganizationId(organizationId)).toBe(2);
    expect(await passportRepository.countByOrganizationId(otherOrganizationId)).toBe(1);
  });

  it("countByOrganizationId — counts only the passports created since the given moment", async () => {
    const organizationId = randomUUID();
    const newYear = new Date(2026, 0, 1);
    for (const createdAt of [new Date(newYear.getTime() - 1), newYear, new Date(2026, 5, 1)]) {
      await passportRepository.save(
        Passport.create({ organizationId, environment: Environment.create({}), createdAt }),
      );
    }

    expect(
      await passportRepository.countByOrganizationId(organizationId, { createdSince: newYear }),
    ).toBe(2);
    expect(await passportRepository.countByOrganizationId(organizationId)).toBe(3);
  });

  it("countByOrganizationId — returns 0 for an organization without passports", async () => {
    expect(await passportRepository.countByOrganizationId(randomUUID())).toBe(0);
  });

  describeEuSemanticPersistence({
    create: (euSemantic) =>
      Passport.create({
        organizationId: randomUUID(),
        environment: Environment.create({}),
        euSemantic,
      }),
    repository: () => passportRepository,
    model: () => PassportDocument,
    versionBeforeMarking: PassportDocVersion.v1_2_0,
    latestVersion: PassportDocVersion.v1_3_0,
    storedFields: { templateId: null },
  });

  it("combines the EU semantic marking filter with the template filter", async () => {
    const organizationId = randomUUID();
    const templateId = randomUUID();
    const create = (ofTemplate: string, code: string) =>
      Passport.create({
        organizationId,
        templateId: ofTemplate,
        environment: Environment.create({}),
        euSemantic: EuSemantic.fromPlain({
          core: { version: "1.0.0" },
          productGroup: { code, version: "1.0.0" },
        }),
      });
    const match = create(templateId, "battery");
    for (const passport of [
      match,
      create(templateId, "textile"),
      create(randomUUID(), "battery"),
    ]) {
      await passportRepository.save(passport);
    }

    const found = await passportRepository.findAllByOrganizationId(organizationId, {
      filter: { templateIds: [templateId], euSemantic: { productGroup: ["battery"] } },
    });

    expect(found.items.map((p) => p.id)).toEqual([match.id]);
  });

  afterAll(async () => {
    await module.close();
  });
});
