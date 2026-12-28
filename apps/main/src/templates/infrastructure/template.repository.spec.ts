import type { TestingModule } from "@nestjs/testing";
import { Test } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";

import { EnvModule, EnvService } from "@open-dpp/env";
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
import { EditingMode } from "../../digital-product-document/domain/editing-mode";
import { FindOptions } from "../../lib/repositories";
import { encodeCursor, Pagination } from "../../pagination/pagination";
import { PagingResult } from "../../pagination/paging-result";
import { Period } from "../../time/period";
import { Template } from "../domain/template";
import { TemplateRepository } from "./template.repository";
import { TemplateDoc, TemplateDocVersion, TemplateSchema } from "./template.schema";
import { ActivityHistoryModule } from "../../activity-history/activity-history.module";
import { EmailService } from "../../email/email.service";

describe("templateRepository", () => {
  let templateRepository: TemplateRepository;
  let TemplateDocument: MongooseModel<TemplateDoc>;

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
            name: TemplateDoc.name,
            schema: TemplateSchema,
          },
        ]),
        AasModule,
        ActivityHistoryModule,
      ],
      providers: [TemplateRepository],
    })
      .overrideProvider(EmailService)
      .useValue({
        send: vi.fn(),
      })
      .compile();
    await module.init();

    templateRepository = module.get<TemplateRepository>(TemplateRepository);
    TemplateDocument = module.get<Model<TemplateDoc>>(getModelToken(TemplateDoc.name));
  });

  it("should save a template", async () => {
    const template = Template.create({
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
    await templateRepository.save(template);
    const foundTemplate = await templateRepository.findOneOrFail(template.id);
    expect(foundTemplate).toEqual(template);
  });

  it(`should load and migrate passport from version 1.0.0 to 1.1.0`, async () => {
    const id = randomUUID();
    const now = new Date();
    const legacyDoc = new TemplateDocument({
      _id: id,
      _schemaVersion: TemplateDocVersion.v1_0_0,
      organizationId: randomUUID(),
      environment: {
        submodels: [randomUUID()],
        assetAdministrationShells: [randomUUID()],
        conceptDescriptions: [],
      },
      createdAt: now,
      updatedAt: now,
    });
    await legacyDoc.save({ validateBeforeSave: false });
    const foundTemplate = await templateRepository.findOneOrFail(id);
    expect(foundTemplate).toEqual(
      Template.fromPlain({
        id,
        environment: Environment.fromPlain(legacyDoc.environment),
        organizationId: legacyDoc.organizationId,
        createdAt: legacyDoc.createdAt,
        updatedAt: legacyDoc.updatedAt,
        lastStatusChange: DigitalProductDocumentStatusChange.create({}),
      }),
    );
  });

  it(`should load and migrate template from version 1.1.0 to the latest version`, async () => {
    const id = randomUUID();
    const now = new Date();
    const legacyDoc = new TemplateDocument({
      _id: id,
      _schemaVersion: TemplateDocVersion.v1_1_0,
      organizationId: randomUUID(),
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
    const foundTemplate = await templateRepository.findOneOrFail(id);
    expect(foundTemplate).toEqual(
      Template.fromPlain({
        id,
        environment: Environment.fromPlain(legacyDoc.environment),
        organizationId: legacyDoc.organizationId,
        createdAt: legacyDoc.createdAt,
        updatedAt: legacyDoc.updatedAt,
        lastStatusChange: DigitalProductDocumentStatusChange.create({
          currentStatus: DigitalProductDocumentStatus.Draft,
        }),
      }),
    );
  });

  it("should ignore the legacy passportEditingMode of a stored template", async () => {
    const id = randomUUID();
    const now = new Date();
    await TemplateDocument.collection.insertOne({
      _id: id as any,
      _schemaVersion: TemplateDocVersion.v1_2_0,
      organizationId: randomUUID(),
      environment: { submodels: [], assetAdministrationShells: [], conceptDescriptions: [] },
      createdAt: now,
      updatedAt: now,
      lastStatusChange: { currentStatus: DigitalProductDocumentStatus.Published },
      passportEditingMode: "DataOnly",
    });

    const found = await templateRepository.findOneOrFail(id);

    expect(found.isPublished()).toBeTruthy();
    expect(found.toPlain()).not.toHaveProperty("passportEditingMode");
    expect(found.getEditingMode()).toEqual(EditingMode.ReadOnly);
  });

  it("should drop the legacy passportEditingMode when migrating from 1.2.0 to 1.3.0", () => {
    const migrated = templateRepository.migrate1_2_0To1_3_0({
      id: randomUUID(),
      _schemaVersion: TemplateDocVersion.v1_2_0,
      passportEditingMode: "DataOnly",
    });

    expect(migrated).not.toHaveProperty("passportEditingMode");
    expect(migrated._schemaVersion).toEqual(TemplateDocVersion.v1_3_0);
  });

  it("should save templates with the latest schema version and without a passportEditingMode", async () => {
    const template = Template.create({ organizationId: randomUUID() });
    await templateRepository.save(template);

    const raw = await TemplateDocument.collection.findOne({ _id: template.id as any });

    expect(raw?._schemaVersion).toEqual(TemplateDocVersion.v1_4_0);
    expect(raw).not.toHaveProperty("passportEditingMode");
  });

  it("should delete a template", async () => {
    const template = Template.create({
      id: randomUUID(),
      organizationId: randomUUID(),
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [randomUUID()],
        conceptDescriptions: [randomUUID()],
      }),
    });
    await templateRepository.save(template);
    await templateRepository.deleteById(template.id);
    const foundTemplate = await templateRepository.findOne(template.id);
    expect(foundTemplate).toBeUndefined();
  });

  it("should filter templates of version 1.0.0 as draft", async () => {
    const date1 = new Date("2022-01-01T00:00:00.000Z");
    const date2 = new Date("2022-02-01T00:00:00.000Z");
    const organizationId = randomUUID();
    const createLegacyDoc = async (date: Date) => {
      const legacyDoc = new TemplateDocument({
        _id: randomUUID(),
        _schemaVersion: TemplateDocVersion.v1_0_0,
        organizationId,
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
    let foundTemplates = await templateRepository.findAllByOrganizationId(organizationId, {
      filter: {
        status: [DigitalProductDocumentStatus.Draft],
      },
    });
    expect(foundTemplates.items.map((p) => p.id)).toEqual([legacyDoc2.id, legacyDoc1.id]);
    foundTemplates = await templateRepository.findAllByOrganizationId(organizationId, {
      filter: {
        status: [DigitalProductDocumentStatus.Published],
      },
    });
    expect(foundTemplates.items.map((p) => p.id)).toEqual([]);
  });

  it("should find all templates of organization", async () => {
    const organizationId = randomUUID();
    const otherOrganizationId = randomUUID();

    const date1 = new Date("2022-01-01T00:00:00.000Z");
    const date2 = new Date("2022-02-01T00:00:00.000Z");
    const date3 = new Date("2022-03-01T00:00:00.000Z");
    const date4 = new Date("2022-03-02T00:00:00.000Z");
    const date5 = new Date("2022-03-03T00:00:00.000Z");

    const t1 = Template.create({
      id: randomUUID(),
      organizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [randomUUID()],
        conceptDescriptions: [randomUUID()],
      }),
      createdAt: date1,
    });
    const t2OtherOrganization = Template.create({
      id: randomUUID(),
      organizationId: otherOrganizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
        submodels: [randomUUID()],
      }),
      createdAt: date2,
    });
    const t3 = Template.create({
      id: randomUUID(),
      organizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
      }),
      createdAt: date3,
    });
    const t4 = Template.create({
      id: randomUUID(),
      organizationId,
      environment: Environment.create({
        assetAdministrationShells: [randomUUID()],
      }),
      createdAt: date4,
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Published,
      }),
    });
    const t5 = Template.create({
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

    await templateRepository.save(t1);
    await templateRepository.save(t2OtherOrganization);
    await templateRepository.save(t3);
    await templateRepository.save(t4);
    await templateRepository.save(t5);

    let foundTemplates = await templateRepository.findAllByOrganizationId(organizationId);

    expect(foundTemplates).toEqual(
      PagingResult.create({
        pagination: Pagination.create({ limit: 100 }),
        items: [t5, t4, t3, t1],
        totalCount: 4,
      }),
    );

    foundTemplates = await templateRepository.findAllByOrganizationId(organizationId, {
      filter: {
        status: [DigitalProductDocumentStatus.Archived],
      },
    });

    expect(foundTemplates).toEqual(
      PagingResult.create({
        pagination: Pagination.create({ limit: 100 }),
        items: [t5],
        totalCount: 1,
      }),
    );

    foundTemplates = await templateRepository.findAllByOrganizationId(organizationId, {
      filter: {
        status: [DigitalProductDocumentStatus.Archived, DigitalProductDocumentStatus.Published],
      },
    });

    expect(foundTemplates).toEqual(
      PagingResult.create({
        pagination: Pagination.create({ limit: 100 }),
        items: [t5, t4],
        totalCount: 2,
      }),
    );

    let pagination = Pagination.create({
      cursor: encodeCursor(t4.createdAt.toISOString(), t4.id),
    });
    foundTemplates = await templateRepository.findAllByOrganizationId(organizationId, {
      pagination,
    });
    expect(foundTemplates).toEqual(
      PagingResult.create({
        pagination: Pagination.create({}),
        items: [t3, t1],
        totalCount: 4,
      }),
    );
    pagination = Pagination.create({
      cursor: encodeCursor(t4.createdAt.toISOString(), t4.id),
      limit: 1,
    });
    foundTemplates = await templateRepository.findAllByOrganizationId(organizationId, {
      pagination,
    });
    expect(foundTemplates).toEqual(
      PagingResult.create({
        pagination: Pagination.create({
          cursor: encodeCursor(t3.createdAt.toISOString(), t3.id),
          limit: 1,
        }),
        items: [t3],
        totalCount: 4,
      }),
    );
  });

  it("filters templates by period on createdAt and combines it with status", async () => {
    const organizationId = randomUUID();
    const create = (createdAt: string) =>
      Template.create({
        id: randomUUID(),
        organizationId,
        environment: Environment.create({ assetAdministrationShells: [randomUUID()] }),
        createdAt: new Date(createdAt),
      });
    const t1 = create("2022-01-01T00:00:00.000Z");
    const t2 = create("2022-02-01T00:00:00.000Z");
    const t3 = create("2022-03-01T00:00:00.000Z");
    for (const template of [t1, t2, t3]) {
      await templateRepository.save(template);
    }

    const findIds = async (filter: FindOptions["filter"]) =>
      (await templateRepository.findAllByOrganizationId(organizationId, { filter })).items.map(
        (t) => t.id,
      );

    expect(
      await findIds({ period: Period.fromIso({ start: "2022-02-01T00:00:00.000Z" }) }),
    ).toEqual([t3.id, t2.id]);
    expect(await findIds({ period: Period.fromIso({ end: "2022-02-01T00:00:00.000Z" }) })).toEqual([
      t2.id,
      t1.id,
    ]);
    expect(
      await findIds({
        period: Period.fromIso({ start: "2022-02-01T00:00:00.000Z" }),
        status: [DigitalProductDocumentStatus.Published],
      }),
    ).toEqual([]);
  });

  describeEuSemanticPersistence({
    create: (euSemantic) =>
      Template.create({
        organizationId: randomUUID(),
        environment: Environment.create({}),
        euSemantic,
      }),
    repository: () => templateRepository,
    model: () => TemplateDocument,
    versionBeforeMarking: TemplateDocVersion.v1_3_0,
    latestVersion: TemplateDocVersion.v1_4_0,
  });

  describe("EU semantic marking filter", () => {
    const organizationId = randomUUID();
    let evb: Template;
    let lmtFeb27: Template;
    let textile: Template;
    let unmarked: Template;

    const create = (createdAt: string, marking?: unknown, owner = organizationId) =>
      Template.create({
        organizationId: owner,
        environment: Environment.create({}),
        createdAt: new Date(createdAt),
        euSemantic: marking ? EuSemantic.fromPlain(marking) : undefined,
      });
    const battery = (subGroup: string, groupVersion: string) => ({
      core: { version: "1.0.0" },
      productGroup: { code: "battery", version: groupVersion },
      productSubGroup: { code: subGroup, version: "1.0.0" },
    });

    beforeAll(async () => {
      evb = create("2022-01-01T00:00:00.000Z", battery("evb", "1.0.0"));
      lmtFeb27 = create("2022-02-01T00:00:00.000Z", battery("lmt", "1.0.0-feb-27"));
      textile = create("2022-03-01T00:00:00.000Z", {
        core: { version: "0.1.0" },
        productGroup: { code: "textile", version: "1.0.0" },
      });
      unmarked = create("2022-04-01T00:00:00.000Z");
      const foreign = create("2022-05-01T00:00:00.000Z", battery("evb", "1.0.0"), randomUUID());
      for (const template of [evb, lmtFeb27, textile, unmarked, foreign]) {
        await templateRepository.save(template);
      }
    });

    const findIds = async (filter: FindOptions["filter"]) =>
      (await templateRepository.findAllByOrganizationId(organizationId, { filter })).items.map(
        (t) => t.id,
      );

    it.each([
      [{ coreVersion: ["0.1.0"] }, () => [textile]],
      [{ productGroup: ["battery"] }, () => [lmtFeb27, evb]],
      [{ productGroupVersion: ["1.0.0-feb-27"] }, () => [lmtFeb27]],
      [{ productSubGroup: ["evb"] }, () => [evb]],
      [{ productSubGroupVersion: ["1.0.0"] }, () => [lmtFeb27, evb]],
    ] as const)("filters by %o", async (euSemantic, expected) => {
      expect(await findIds({ euSemantic } as any)).toEqual(expected().map((t) => t.id));
    });

    it("matches any of several values of one field", async () => {
      expect(await findIds({ euSemantic: { productGroup: ["battery", "textile"] } })).toEqual([
        textile.id,
        lmtFeb27.id,
        evb.id,
      ]);
    });

    it("requires all given fields to match", async () => {
      expect(
        await findIds({
          euSemantic: { productGroup: ["battery"], productGroupVersion: ["1.0.0"] },
        }),
      ).toEqual([evb.id]);
      expect(
        await findIds({
          euSemantic: { productGroup: ["textile"], productSubGroup: ["evb"] },
        }),
      ).toEqual([]);
    });

    it("combines with the status filter and keeps unmarked templates without a filter", async () => {
      expect(
        await findIds({
          euSemantic: { productGroup: ["battery"] },
          status: [DigitalProductDocumentStatus.Published],
        }),
      ).toEqual([]);
      expect(await findIds({ euSemantic: {} })).toEqual([
        unmarked.id,
        textile.id,
        lmtFeb27.id,
        evb.id,
      ]);
    });

    it("keeps the filter across pages", async () => {
      const filter: FindOptions["filter"] = { euSemantic: { productGroup: ["battery"] } };
      const first = await templateRepository.findAllByOrganizationId(organizationId, {
        filter,
        pagination: Pagination.create({ limit: 1 }),
      });
      const second = await templateRepository.findAllByOrganizationId(organizationId, {
        filter,
        pagination: Pagination.create({
          limit: 1,
          cursor: first.toPlain().paging_metadata.cursor!,
        }),
      });

      expect([...first.items, ...second.items].map((t) => t.id)).toEqual([lmtFeb27.id, evb.id]);
    });
  });

  afterAll(async () => {
    await module.close();
  });
});
