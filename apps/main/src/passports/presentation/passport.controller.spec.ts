import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import {
  buildEmptyExportPayload,
  buildRichExportPayload,
} from "../../../test/export-payload.fixtures";
import { schemaValidationError } from "../../../test/utils.for.test";
import { AasModule } from "../../aas/aas.module";
import { AssetAdministrationShell } from "../../aas/domain/asset-adminstration-shell";
import { Key } from "../../aas/domain/common/key";
import { LanguageText } from "../../aas/domain/common/language-text";
import { Reference } from "../../aas/domain/common/reference";
import { Environment } from "../../aas/domain/environment";
import { describeEuSemanticFilter } from "../../digital-product-document/presentation/eu-semantic-filter.test-helpers";
import { SubjectAttributes } from "../../aas/domain/security/subject-attributes";
import { Property } from "../../aas/domain/submodel-base/property";
import { Submodel } from "../../aas/domain/submodel-base/submodel";
import { AasRepository } from "../../aas/infrastructure/aas.repository";
import {
  ConceptDescriptionDoc,
  ConceptDescriptionSchema,
} from "../../aas/infrastructure/schemas/concept-description.schema";
import { AasSerializationService } from "../../aas/infrastructure/serialization/aas-serialization.service";
import { LatestAasExportVersion } from "../../aas/infrastructure/serialization/export-schemas/aas-export-shared";
import { createAasTestContext } from "../../aas/presentation/aas.test.context";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { MemberRole } from "../../identity/organizations/domain/member-role.enum";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { DateTime } from "../../lib/date-time";
import {
  DataTypeDef,
  KeyTypes,
  LatestApiVersionWithPrefixDto,
  PresentationComponentName,
  DigitalProductDocumentTypes,
  PassportEditingModeDto,
  ReferenceTypes,
} from "@open-dpp/dto";
import { propertyInputPlainFactory } from "@open-dpp/testing";
import { PermalinkApplicationService } from "../../permalink/application/services/permalink.application.service";
import { PermalinkDoc, PermalinkSchema } from "../../permalink/infrastructure/permalink.schema";
import { PermalinkRepository } from "../../permalink/infrastructure/permalink.repository";
import { Permalink } from "../../permalink/domain/permalink";
import { PermalinkModule } from "../../permalink/permalink.module";
import { PresentationConfiguration } from "../../presentation-configurations/domain/presentation-configuration";
import {
  PresentationConfigurationDoc,
  PresentationConfigurationSchema,
} from "../../presentation-configurations/infrastructure/presentation-configuration.schema";
import { PresentationConfigurationRepository } from "../../presentation-configurations/infrastructure/presentation-configuration.repository";
import { PresentationConfigurationsModule } from "../../presentation-configurations/presentation-configurations.module";
import { Template } from "../../templates/domain/template";
import { TemplateRepository } from "../../templates/infrastructure/template.repository";
import { TemplateDoc, TemplateSchema } from "../../templates/infrastructure/template.schema";
import { UniqueProductIdentifierRepository } from "../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import {
  UniqueProductIdentifierDoc,
  UniqueProductIdentifierSchema,
} from "../../unique-product-identifier/infrastructure/unique-product-identifier.schema";
import { Passport } from "../domain/passport";
import { PassportRepository } from "../infrastructure/passport.repository";
import { PassportDoc, PassportSchema } from "../infrastructure/passport.schema";
import { PassportsModule } from "../passports.module";
import { PolicyManagementService } from "../../policy/application/services/policy-management.service";
import { expectUsageToEqualRecount } from "../../../test/usage.for.test";
import { PassportController } from "./passport.controller";
import {
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
} from "../../digital-product-document/domain/digital-product-document-status";
import { DigitalProductDocumentStatusModificationMethodDto, PolicyKeyList } from "@open-dpp/dto";

describe("passportController", () => {
  const basePathV1 = `/v1/passports`;
  const basePathV2 = `/v2/passports`;

  const ctx = createAasTestContext(
    basePathV1,
    basePathV2,
    {
      imports: [PassportsModule, AasModule, PresentationConfigurationsModule, PermalinkModule],
      providers: [
        PassportRepository,
        TemplateRepository,
        UniqueProductIdentifierRepository,
        AasSerializationService,
      ],
      controllers: [PassportController],
    },
    [
      { name: PassportDoc.name, schema: PassportSchema },
      {
        name: TemplateDoc.name,
        schema: TemplateSchema,
      },
      { name: UniqueProductIdentifierDoc.name, schema: UniqueProductIdentifierSchema },
      { name: PermalinkDoc.name, schema: PermalinkSchema },
      { name: PresentationConfigurationDoc.name, schema: PresentationConfigurationSchema },
      { name: ConceptDescriptionDoc.name, schema: ConceptDescriptionSchema },
    ],
    PassportRepository,
    SubjectAttributes.create({ userRole: UserRole.USER, memberRole: MemberRole.OWNER }),
  );

  async function createPassport(orgId?: string): Promise<Passport> {
    const { aas, submodels } = ctx.getAasObjects();
    return ctx.getRepositories().dppIdentifiableRepository.save(
      Passport.create({
        id: randomUUID(),
        organizationId: orgId ?? randomUUID(),
        environment: Environment.create({
          assetAdministrationShells: [aas.id],
          submodels: submodels.map((s) => s.id),
          conceptDescriptions: [],
        }),
      }),
    );
  }

  async function savePassport(passport: Passport): Promise<Passport> {
    return ctx.getRepositories().dppIdentifiableRepository.save(passport);
  }

  async function createDataOnlyPassport(orgId?: string): Promise<Passport> {
    const { aas, submodels } = ctx.getAasObjects();
    return ctx.getRepositories().dppIdentifiableRepository.save(
      Passport.create({
        id: randomUUID(),
        organizationId: orgId ?? randomUUID(),
        environment: Environment.create({
          assetAdministrationShells: [aas.id],
          submodels: submodels.map((s) => s.id),
          conceptDescriptions: [],
        }),
        editingMode: PassportEditingModeDto.DataOnly,
      }),
    );
  }

  it(`/GET List all passports`, async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const { aas, submodels } = ctx.getAasObjects();

    const firstCreate = new Date("2022-01-01T00:00:00.000Z");

    const firstId = randomUUID();

    const secondCreate = new Date("2023-05-01T00:00:00.000Z");

    const secondId = randomUUID();

    const passportRepository = ctx.getModuleRef().get(PassportRepository);

    const firstPassport = Passport.create({
      id: firstId,
      organizationId: org.id,
      environment: Environment.create({
        assetAdministrationShells: [aas.id],
        submodels: submodels.map((s) => s.id),
        conceptDescriptions: [],
      }),
      createdAt: firstCreate,
      updatedAt: firstCreate,
    });

    const secondPassport = Passport.create({
      id: secondId,
      organizationId: org.id,
      environment: Environment.create({
        assetAdministrationShells: [aas.id],
        submodels: submodels.map((s) => s.id),
        conceptDescriptions: [],
      }),
      createdAt: secondCreate,
      updatedAt: secondCreate,
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        currentStatus: DigitalProductDocumentStatus.Archived,
        previousStatus: DigitalProductDocumentStatus.Draft,
      }),
    });

    await passportRepository.save(firstPassport);
    await passportRepository.save(secondPassport);

    let response = await request(app.getHttpServer())
      .get(`${basePathV2}?populate=environment.assetAdministrationShells`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send();

    expect(response.status).toEqual(200);
    expect(response.body).toEqual({
      paging_metadata: {
        cursor: null,
        total_count: 2,
      },
      result: [secondPassport, firstPassport].map((p) => ({
        ...p.toPlain(),
        environment: {
          ...p.environment.toPlain(),
          assetAdministrationShells: [
            {
              id: aas.id,
              displayName: aas.displayName.map((d) => ({ language: d.language, text: d.text })),
            },
          ],
        },
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
    });

    response = await request(app.getHttpServer())
      .get(`${basePathV2}`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send();
    expect(response.status).toEqual(200);
    expect(response.body).toEqual({
      paging_metadata: {
        cursor: null,
        total_count: 2,
      },
      result: [secondPassport, firstPassport].map((p) => ({
        ...p.toPlain(),
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
    });

    response = await request(app.getHttpServer())
      .get(`${basePathV2}?status=Archived`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send();
    expect(response.status).toEqual(200);
    expect(response.body).toEqual({
      paging_metadata: {
        cursor: null,
        total_count: 1,
      },
      result: [secondPassport].map((p) => ({
        ...p.toPlain(),
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
    });
  });

  it(`/GET List passports filtered by template and period`, async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const { aas, submodels } = ctx.getAasObjects();
    const passportRepository = ctx.getModuleRef().get(PassportRepository);
    const templateA = randomUUID();
    const templateB = randomUUID();

    const create = async (createdAt: string, templateId?: string) => {
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: org.id,
        templateId,
        environment: Environment.create({
          assetAdministrationShells: [aas.id],
          submodels: submodels.map((s) => s.id),
          conceptDescriptions: [],
        }),
        createdAt: new Date(createdAt),
        updatedAt: new Date(createdAt),
      });
      await passportRepository.save(passport);
      return passport.id;
    };
    const a1 = await create("2022-01-01T00:00:00.000Z", templateA);
    const b1 = await create("2022-02-01T00:00:00.000Z", templateB);
    const a2 = await create("2022-03-01T00:00:00.000Z", templateA);

    const getIds = async (query: string) => {
      const response = await request(app.getHttpServer())
        .get(`${basePathV2}?${query}`)
        .set("Cookie", userCookie)
        .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
        .send();
      expect(response.status).toEqual(200);
      return response.body.result.map((p: { id: string }) => p.id);
    };

    const bothTemplates = `templateId=${templateA}&templateId=${templateB}`;
    expect(await getIds(`templateId=${templateA}`)).toEqual([a2, a1]);
    expect(await getIds(bothTemplates)).toEqual([a2, b1, a1]);
    expect(await getIds(`${bothTemplates}&startDate=2022-02-01T00:00:00.000Z`)).toEqual([a2, b1]);
    expect(await getIds(`${bothTemplates}&endDate=2022-02-01T00:00:00.000Z`)).toEqual([b1, a1]);
    expect(
      await getIds(
        `templateId=${templateA}&startDate=2022-01-15T00:00:00.000Z&endDate=2022-03-15T00:00:00.000Z`,
      ),
    ).toEqual([a2]);

    const invalid = await request(app.getHttpServer())
      .get(`${basePathV2}?startDate=not-a-date`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send();
    expect(invalid.status).toEqual(400);
    expect(invalid.body).toEqual(schemaValidationError([expect.any(String)]));
  });

  it(`/GET Get passport by id`, async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const { aas, submodels } = ctx.getAasObjects();

    const createDate = new Date("2022-01-01T00:00:00.000Z");

    const id = randomUUID();

    const passportRepository = ctx.getModuleRef().get(PassportRepository);

    const passport = Passport.create({
      id,
      organizationId: org.id,
      environment: Environment.create({
        assetAdministrationShells: [aas.id],
        submodels: submodels.map((s) => s.id),
        conceptDescriptions: [],
      }),
      createdAt: createDate,
      updatedAt: createDate,
    });

    await passportRepository.save(passport);

    const response = await request(app.getHttpServer())
      .get(`${basePathV2}/${passport.id}`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send();

    expect(response.status).toEqual(200);
    expect(response.body).toEqual({
      ...passport.toPlain(),
      createdAt: passport.createdAt.toISOString(),
      updatedAt: passport.updatedAt.toISOString(),
    });
  });

  it(`/POST Create blank passport`, async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const now = new Date("2022-01-01T00:00:00.000Z");
    vi.spyOn(DateTime, "now").mockReturnValue(now);
    const displayName = [{ language: "en", text: "Test passport" }];
    const body = {
      environment: {
        assetAdministrationShells: [{ displayName }],
      },
    };

    const response = await request(app.getHttpServer())
      .post(basePathV2)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send(body);
    expect(response.status).toEqual(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      organizationId: org.id,
      templateId: null,
      environment: {
        assetAdministrationShells: [expect.any(String)],
        submodels: [],
        conceptDescriptions: [],
      },
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      lastStatusChange: {
        currentStatus: DigitalProductDocumentStatus.Draft,
        previousStatus: null,
      },
      editingMode: PassportEditingModeDto.Full,
    });

    const aasRepository = ctx.getModuleRef().get(AasRepository);
    const aas = await aasRepository.findOneOrFail(
      response.body.environment.assetAdministrationShells[0],
    );
    expect(aas.displayName).toEqual(displayName.map(LanguageText.fromPlain));

    const upidService = ctx.getModuleRef().get(UniqueProductIdentifierRepository);

    const upids = await upidService.findAllByReferencedId(response.body.id);
    expect(upids).toHaveLength(0); // passports no longer auto-mint a canonical UPI
  });

  it(`/POST Create passport from template`, async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const now = new Date("2022-01-01T00:00:00.000Z");
    const templateCreation = new Date("2020-01-01T00:00:00.000Z");

    vi.spyOn(DateTime, "now").mockReturnValue(now);

    const templateRepository = ctx.getModuleRef().get(TemplateRepository);
    const templateId = randomUUID().toString();

    const { aas, submodels } = ctx.getAasObjects();
    const template = Template.create({
      id: templateId,
      organizationId: org.id,
      environment: Environment.create({
        assetAdministrationShells: [aas.id],
        submodels: submodels.map((s) => s.id),
        conceptDescriptions: [],
      }),
      createdAt: templateCreation,
      updatedAt: templateCreation,
    });

    await templateRepository.save(template);

    const response = await request(app.getHttpServer())
      .post(basePathV2)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send({
        templateId,
      });

    expect(response.status).toEqual(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      organizationId: org.id,
      templateId,
      environment: {
        assetAdministrationShells: expect.any(Array),
        submodels: expect.any(Array),
        conceptDescriptions: [],
      },
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      lastStatusChange: {
        currentStatus: DigitalProductDocumentStatus.Draft,
        previousStatus: null,
      },
      editingMode: PassportEditingModeDto.Full,
    });

    expect(response.body.environment.assetAdministrationShells).toHaveLength(
      template.environment.assetAdministrationShells.length,
    );
    expect(response.body.environment.submodels).toHaveLength(template.environment.submodels.length);

    const upidService = ctx.getModuleRef().get(UniqueProductIdentifierRepository);

    const upids = await upidService.findAllByReferencedId(response.body.id);
    expect(upids).toHaveLength(0); // passports no longer auto-mint a canonical UPI
  });

  it(`/POST rolls back the whole transaction when permalink creation fails mid-create`, async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();

    const permalinkAppService = ctx.getModuleRef().get(PermalinkApplicationService);
    let capturedPassportId: string | undefined;
    const spy = vi
      .spyOn(permalinkAppService, "createPermalinksForConfigs")
      .mockImplementation(async (configs: PresentationConfiguration[]) => {
        capturedPassportId = configs[0]?.referenceId;
        throw new Error("permalink creation failed");
      });

    const response = await request(app.getHttpServer())
      .post(basePathV2)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send({
        environment: {
          assetAdministrationShells: [{ displayName: [{ language: "en", text: "rollback" }] }],
        },
      });

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(capturedPassportId).toBeDefined();
    const passportId = capturedPassportId as string;

    expect(await ctx.getModuleRef().get(PassportRepository).findOne(passportId)).toBeFalsy();
    expect(
      await ctx
        .getModuleRef()
        .get(UniqueProductIdentifierRepository)
        .findAllByReferencedId(passportId),
    ).toHaveLength(0);
    expect(
      await ctx.getModuleRef().get(PresentationConfigurationRepository).findManyByReference({
        referenceType: DigitalProductDocumentTypes.Passport,
        referenceId: passportId,
      }),
    ).toHaveLength(0);

    spy.mockRestore();
  });

  it(`/GET shells`, async () => {
    await ctx.asserts.getShells(createPassport);
  });

  it(`/GET shells does not write a PresentationConfiguration row for an uncustomized passport`, async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const passport = await createPassport(org.id);
    const presentationConfigurationRepository = ctx
      .getModuleRef()
      .get(PresentationConfigurationRepository);

    await presentationConfigurationRepository.deleteByReference({
      referenceType: DigitalProductDocumentTypes.Passport,
      referenceId: passport.id,
    });

    const firstResponse = await request(app.getHttpServer())
      .get(`${basePathV2}/${passport.id}/shells?limit=1`)
      .set("Cookie", userCookie)
      .set("x-open-dpp-organization-id", org.id)
      .send();
    expect(firstResponse.status).toEqual(200);

    expect(
      await presentationConfigurationRepository.findByReference({
        referenceType: DigitalProductDocumentTypes.Passport,
        referenceId: passport.id,
      }),
    ).toBeUndefined();

    const secondResponse = await request(app.getHttpServer())
      .get(`${basePathV2}/${passport.id}/shells?limit=1`)
      .set("Cookie", userCookie)
      .set("x-open-dpp-organization-id", org.id)
      .send();
    expect(secondResponse.status).toEqual(200);

    expect(
      await presentationConfigurationRepository.findByReference({
        referenceType: DigitalProductDocumentTypes.Passport,
        referenceId: passport.id,
      }),
    ).toBeUndefined();
  });

  it(`/PATCH shell`, async () => {
    await ctx.asserts.modifyShell(createPassport, savePassport);
  });

  it(`/GET submodels`, async () => {
    await ctx.asserts.getSubmodelsV1(createPassport, savePassport);
    await ctx.asserts.getSubmodels(createPassport);
  });

  it(`/POST submodel`, async () => {
    await ctx.asserts.postSubmodelV1(createPassport);
    await ctx.asserts.postSubmodel(createPassport);
  });
  it("/DELETE policy", async () => {
    await ctx.asserts.deletePolicy(createPassport);
  });

  it("/DELETE submodel", async () => {
    await ctx.asserts.deleteSubmodel(createPassport, savePassport);
  });

  it(`/PATCH submodel`, async () => {
    await ctx.asserts.modifySubmodel(createPassport, savePassport);
  });

  it("/POST move submodel", async () => {
    await ctx.asserts.moveSubmodel(createPassport);
  });

  it(`/PATCH submodel value`, async () => {
    await ctx.asserts.modifyValueOfSubmodel(createPassport, savePassport);
  });

  it(`/GET submodel by id`, async () => {
    await ctx.asserts.getSubmodelByIdV1(createPassport, savePassport);
    await ctx.asserts.getSubmodelById(createPassport);
  });

  it("/GET submodel value", async () => {
    await ctx.asserts.getSubmodelValueV1(createPassport, savePassport);
    await ctx.asserts.getSubmodelValue(createPassport);
  });

  it(`/GET submodel elements`, async () => {
    await ctx.asserts.getSubmodelElementsV1(createPassport, savePassport);
    await ctx.asserts.getSubmodelElements(createPassport);
  });

  it(`/POST submodel element`, async () => {
    await ctx.asserts.postSubmodelElementV1(createPassport, savePassport);
    await ctx.asserts.postSubmodelElement(createPassport);
  });

  it(`/DELETE submodel element`, async () => {
    await ctx.asserts.deleteSubmodelElement(createPassport, savePassport);
  });

  it(`/PATCH submodel element`, async () => {
    await ctx.asserts.modifySubmodelElement(createPassport, savePassport);
  });

  it(`/PATCH submodel element value`, async () => {
    await ctx.asserts.modifySubmodelElementValue(createPassport, savePassport);
  });

  it("/POST add column", async () => {
    await ctx.asserts.addColumn(createPassport, savePassport);
  });

  it("/PATCH modify column", async () => {
    await ctx.asserts.modifyColumn(createPassport, savePassport);
  });

  it("/DELETE column", async () => {
    await ctx.asserts.deleteColumn(createPassport, savePassport);
  });

  it("/POST add column to group", async () => {
    await ctx.asserts.addColumnToGroup(createPassport, savePassport);
  });

  it("/PATCH modify column in group", async () => {
    await ctx.asserts.modifyColumnInGroup(createPassport, savePassport);
  });

  it("/DELETE column from group", async () => {
    await ctx.asserts.deleteColumnFromGroup(createPassport, savePassport);
  });

  it("/POST move column to group", async () => {
    await ctx.asserts.moveColumnToGroup(createPassport, savePassport);
  });

  it("/POST reorder column", async () => {
    await ctx.asserts.reorderColumn(createPassport, savePassport);
  });

  it("/POST create group from column", async () => {
    await ctx.asserts.createGroupFromColumn(createPassport, savePassport);
  });

  it("/POST add row", async () => {
    await ctx.asserts.addRow(createPassport, savePassport);
  });

  it("/DELETE row", async () => {
    await ctx.asserts.deleteRow(createPassport, savePassport);
  });

  it(`/POST submodel element at a specified path within submodel elements hierarchy`, async () => {
    await ctx.asserts.postSubmodelElementAtIdShortPathV1(createPassport, savePassport);
    await ctx.asserts.postSubmodelElementAtIdShortPath(createPassport);
  });

  it("/POST move submodel element", async () => {
    await ctx.asserts.moveSubmodelElement(createPassport, savePassport);
  });

  it(`/GET submodel element by id`, async () => {
    await ctx.asserts.getSubmodelElementByIdV1(createPassport, savePassport);
    await ctx.asserts.getSubmodelElementById(createPassport);
  });

  it(`/GET submodel element value`, async () => {
    await ctx.asserts.getSubmodelElementValueV1(createPassport, savePassport);
    await ctx.asserts.getSubmodelElementValue(createPassport);
  });

  it(`/GET activities`, async () => {
    await ctx.asserts.getActivities(createPassport);
  });

  it(`/GET download activities`, async () => {
    await ctx.asserts.downloadActivities(createPassport);
  });

  describeEuSemanticFilter({
    basePath: basePathV2,
    globals: () => ctx.globals(),
    save: async (organizationId, euSemantic) => {
      const passport = Passport.create({
        organizationId,
        environment: Environment.create({}),
        euSemantic,
      });
      await ctx.getRepositories().dppIdentifiableRepository.save(passport);
      return passport.id;
    },
  });

  describe("/POST export-to-registry", () => {
    const zipBinaryParser = (res: any, callback: (err: Error | null, body: Buffer) => void) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => callback(null, Buffer.concat(chunks)));
    };

    async function createPublishedPassportWithPermalink(orgId: string, publishedUrl?: string) {
      const { aas, submodels } = ctx.getAasObjects();
      const passport = await savePassport(
        Passport.create({
          organizationId: orgId,
          environment: Environment.create({
            assetAdministrationShells: [aas.id],
            submodels: submodels.map((s) => s.id),
            conceptDescriptions: [],
          }),
          lastStatusChange: DigitalProductDocumentStatusChange.create({
            previousStatus: DigitalProductDocumentStatus.Draft,
            currentStatus: DigitalProductDocumentStatus.Published,
          }),
        }),
      );
      const permalinkRepository = ctx.getModuleRef().get(PermalinkRepository, { strict: false });
      const permalink = Permalink.create({ passportId: passport.id }).withOfficial();
      await permalinkRepository.save(
        publishedUrl ? permalink.withPublishedUrl(publishedUrl) : permalink,
      );
      return passport;
    }

    it("returns a ZIP with a registry file", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
      await createPublishedPassportWithPermalink(org.id, "https://open-dpp.example/p/1");
      await createPublishedPassportWithPermalink(org.id, "https://open-dpp.example/p/2");
      await createPassport(org.id); // draft, not exported

      const response = await request(app.getHttpServer())
        .post(`${basePathV2}/export-to-registry`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .buffer()
        .parse(zipBinaryParser)
        .send({});

      expect(response.status).toEqual(200);
      expect(response.header["content-type"]).toEqual("application/zip");
      expect(response.header["content-disposition"]).toMatch(
        /^attachment; filename="eu-registry-export-\d{4}-\d{2}-\d{2}\.zip"$/,
      );
      expect(response.body.includes("batteries-001.json")).toBe(true);
      expect(response.body.includes("failed-passports.json")).toBe(false);
    });

    it("adds failed-passports.json for passports without a published official permalink", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
      await createPublishedPassportWithPermalink(org.id, "https://open-dpp.example/p/1");
      await createPublishedPassportWithPermalink(org.id);

      const response = await request(app.getHttpServer())
        .post(`${basePathV2}/export-to-registry`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .buffer()
        .parse(zipBinaryParser)
        .send({});

      expect(response.status).toEqual(200);
      expect(response.body.includes("batteries-001.json")).toBe(true);
      expect(response.body.includes("failed-passports.json")).toBe(true);
    });

    it("returns 404 when no published passport matches", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
      await createPassport(org.id);

      const response = await request(app.getHttpServer())
        .post(`${basePathV2}/export-to-registry`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({});
      expect(response.status).toEqual(404);
    });

    it("does not export passports of other organizations", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
      await createPublishedPassportWithPermalink(randomUUID(), "https://open-dpp.example/p/other");

      const response = await request(app.getHttpServer())
        .post(`${basePathV2}/export-to-registry`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({});

      expect(response.status).toEqual(404);
    });

    it("rejects an invalid date", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();

      const response = await request(app.getHttpServer())
        .post(`${basePathV2}/export-to-registry`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ startDate: "yesterday" });

      expect(response.status).toEqual(400);
    });
  });

  it("/GET export passport", async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const passport = await createPassport(org.id);

    const response = await request(app.getHttpServer())
      .get(`${basePathV2}/${passport.id}/export`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id);

    expect(response.status).toEqual(200);
    expect(response.body.format).toEqual("open-dpp:json");
    expect(response.body.version).toEqual(LatestAasExportVersion);
    expect(response.body.id).toBeDefined();
    expect(response.body.environment).toBeDefined();
    expect(response.body.environment.assetAdministrationShells).toHaveLength(1);
    expect(response.body.environment.submodels).toHaveLength(2);
    expect(response.body.createdAt).toBeDefined();
    expect(response.body.updatedAt).toBeDefined();
  });

  it("/POST import passport", async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const passport = await createPassport(org.id);

    const exportResponse = await request(app.getHttpServer())
      .get(`${basePathV2}/${passport.id}/export`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id);
    expect(exportResponse.status).toEqual(200);

    const importResponse = await request(app.getHttpServer())
      .post(`${basePathV2}/import`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send(exportResponse.body);

    expect(importResponse.status).toEqual(201);
    expect(importResponse.body.id).toBeDefined();
    expect(importResponse.body.id).not.toEqual(passport.id);
    expect(importResponse.body.organizationId).toEqual(org.id);
    expect(importResponse.body.templateId).toBeNull();
    expect(importResponse.body.environment).toBeDefined();
    expect(importResponse.body.environment.assetAdministrationShells).toHaveLength(1);
    expect(importResponse.body.environment.submodels).toHaveLength(2);

    const upidService = ctx.getModuleRef().get(UniqueProductIdentifierRepository);
    const upids = await upidService.findAllByReferencedId(importResponse.body.id);
    expect(upids).toHaveLength(0); // an imported passport gets no auto-created identifier

    const permalinks = await ctx
      .getModuleRef()
      .get(PermalinkRepository, { strict: false })
      .findAllByPassportId(importResponse.body.id);
    expect(permalinks.map((permalink) => permalink.isOfficial)).toEqual([true]);
  });

  it("/POST import passport with invalid data returns 400", async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();

    const response = await request(app.getHttpServer())
      .post(`${basePathV2}/import`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send({ invalid: "data" });

    expect(response.status).toEqual(400);
  });

  it("/PUT passport status", async () => {
    const { app, getOrganizationAndUserWithCookie } = ctx.globals();
    const { org, userCookie } = await getOrganizationAndUserWithCookie();

    const { dppIdentifiableRepository, uniqueProductIdentifierRepository } = ctx.getRepositories();

    const passport = Passport.create({
      organizationId: org!.id,
      environment: Environment.create({}),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const upi = passport.createUniqueProductIdentifier();

    await uniqueProductIdentifierRepository.save(upi);
    await dppIdentifiableRepository.save(passport);

    const response = await request(app.getHttpServer())
      .put(`${basePathV2}/${passport.id}/status`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org!.id)
      .send({
        method: DigitalProductDocumentStatusModificationMethodDto.Publish,
      });
    expect(response.status).toEqual(200);
    const foundPassport = await dppIdentifiableRepository.findOneOrFail(passport.id);
    expect(foundPassport.isPublished()).toBeTruthy();
  });

  it("blocks structural mutations on a DataOnly passport", async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const { submodels } = ctx.getAasObjects();
    const passport = await createDataOnlyPassport(org.id);
    const submodelElementJson = propertyInputPlainFactory.build();

    const response = await request(app.getHttpServer())
      .post(`${basePathV2}/${passport.id}/submodels/${btoa(submodels[1].id)}/submodel-elements`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id)
      .send(submodelElementJson);

    expect(response.status).toEqual(400);
    expect(response.body.message).toEqual(
      `Passport ${passport.id} editing is restricted to data; structural changes are not allowed`,
    );
  });

  it("still allows value-only edits on a DataOnly passport", async () => {
    await ctx.asserts.modifySubmodelElementValue(createDataOnlyPassport, savePassport);
  });

  describe("multi-language text field", () => {
    it("can be created as a table column", async () => {
      await ctx.asserts.addMultiLanguageColumn(createPassport, savePassport);
    });

    it("allows editing name and texts and records the change", async () => {
      await ctx.asserts.modifyMultiLanguageProperty(createPassport, savePassport);
    });

    it("allows a value-only edit of a table cell on a DataOnly passport", async () => {
      await ctx.asserts.modifyMultiLanguagePropertyValue(createDataOnlyPassport, savePassport);
    });
  });

  it("/DELETE passport", async () => {
    const { app, getOrganizationAndUserWithCookie } = ctx.globals();
    const { org, userCookie } = await getOrganizationAndUserWithCookie();

    const aas = AssetAdministrationShell.create({});
    const submodel = Submodel.create({ idShort: "testSubmodel" });
    aas.addSubmodel(submodel);
    const {
      aasRepository,
      dppIdentifiableRepository,
      submodelRepository,
      uniqueProductIdentifierRepository,
    } = ctx.getRepositories();
    await aasRepository.save(aas);
    await submodelRepository.save(submodel);

    const passport = Passport.create({
      organizationId: org!.id,
      environment: Environment.create({
        assetAdministrationShells: [aas.id],
        submodels: [submodel.id],
        conceptDescriptions: [],
      }),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const upi = passport.createUniqueProductIdentifier();

    await uniqueProductIdentifierRepository.save(upi);
    await dppIdentifiableRepository.save(passport);

    const response = await request(app.getHttpServer())
      .delete(`${basePathV2}/${passport.id}`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org!.id);

    expect(response.status).toEqual(204);
    expect(await aasRepository.findOne(aas.id)).toBeUndefined();
    expect(await submodelRepository.findOne(submodel.id)).toBeUndefined();
    expect(await uniqueProductIdentifierRepository.findOne(upi.uuid)).toBeUndefined();
    expect(await dppIdentifiableRepository.findOne(passport.id)).toBeUndefined();

    const publishedPassport = Passport.create({
      organizationId: org!.id,
      environment: Environment.create({}),
      createdAt: new Date(),
      updatedAt: new Date(),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        currentStatus: DigitalProductDocumentStatus.Published,
      }),
    });

    await dppIdentifiableRepository.save(publishedPassport);

    const responseForPublishedPassport = await request(app.getHttpServer())
      .delete(`${basePathV2}/${publishedPassport.id}`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org!.id);

    expect(responseForPublishedPassport.status).toEqual(403);
    expect(responseForPublishedPassport.body.message).toEqual(
      'Only passports with the status "Draft" can be deleted',
    );
  });

  it("/POST import and /GET export empty passport round-trip", async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();

    const emptyPayload = buildEmptyExportPayload("Instance");

    const importResponse = await request(app.getHttpServer())
      .post(`${basePathV2}/import`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send(emptyPayload);

    expect(importResponse.status).toEqual(201);
    expect(importResponse.body.id).toBeDefined();
    expect(importResponse.body.organizationId).toEqual(org.id);
    expect(importResponse.body.templateId).toBeNull();
    expect(importResponse.body.environment.assetAdministrationShells).toHaveLength(1);
    expect(importResponse.body.environment.submodels).toHaveLength(0);
    expect(importResponse.body.environment.conceptDescriptions).toHaveLength(0);

    const upidService = ctx.getModuleRef().get(UniqueProductIdentifierRepository);
    const upids = await upidService.findAllByReferencedId(importResponse.body.id);
    expect(upids).toHaveLength(0); // passports no longer auto-mint a canonical UPI

    const exportResponse = await request(app.getHttpServer())
      .get(`${basePathV2}/${importResponse.body.id}/export`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id);

    expect(exportResponse.status).toEqual(200);
    expect(exportResponse.body.format).toEqual("open-dpp:json");
    expect(exportResponse.body.version).toEqual(LatestAasExportVersion);
    expect(exportResponse.body.environment.assetAdministrationShells).toHaveLength(1);
    expect(exportResponse.body.environment.submodels).toHaveLength(0);
    expect(exportResponse.body.environment.conceptDescriptions).toHaveLength(0);
  });

  it("/POST import and /GET export passport with all submodel element types", async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();

    const richPayload = buildRichExportPayload("Instance");

    const importResponse = await request(app.getHttpServer())
      .post(`${basePathV2}/import`)
      .set("Cookie", userCookie)
      .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
      .send(richPayload);

    expect(importResponse.status).toEqual(201);
    expect(importResponse.body.id).toBeDefined();
    expect(importResponse.body.organizationId).toEqual(org.id);
    expect(importResponse.body.templateId).toBeNull();
    expect(importResponse.body.environment.assetAdministrationShells).toHaveLength(1);
    expect(importResponse.body.environment.submodels).toHaveLength(1);
    expect(importResponse.body.environment.conceptDescriptions).toHaveLength(1);

    const upidService = ctx.getModuleRef().get(UniqueProductIdentifierRepository);
    const upids = await upidService.findAllByReferencedId(importResponse.body.id);
    expect(upids).toHaveLength(0); // passports no longer auto-mint a canonical UPI

    const exportResponse = await request(app.getHttpServer())
      .get(`${basePathV2}/${importResponse.body.id}/export`)
      .set("Cookie", userCookie)
      .set(ORGANIZATION_ID_HEADER, org.id);

    expect(exportResponse.status).toEqual(200);

    const exportedSubmodel = exportResponse.body.environment.submodels[0];
    expect(exportedSubmodel.submodelElements).toHaveLength(12);

    const elementTypes = exportedSubmodel.submodelElements.map((e: any) => e.modelType).sort();
    expect(elementTypes).toEqual([
      "AnnotatedRelationshipElement",
      "Blob",
      "Entity",
      "File",
      "MultiLanguageProperty",
      "Property",
      "Property",
      "Property",
      "Range",
      "RelationshipElement",
      "SubmodelElementCollection",
      "SubmodelElementList",
    ]);

    // Verify property values are preserved
    const stringProp = exportedSubmodel.submodelElements.find(
      (e: any) => e.idShort === "stringProp",
    );
    expect(stringProp.value).toEqual("hello");
    expect(stringProp.valueType).toEqual("String");

    const intProp = exportedSubmodel.submodelElements.find((e: any) => e.idShort === "intProp");
    expect(intProp.value).toEqual("42");
    expect(intProp.valueType).toEqual("Int");

    // Verify range values are preserved
    const rangeElement = exportedSubmodel.submodelElements.find(
      (e: any) => e.idShort === "rangeElement",
    );
    expect(rangeElement.min).toEqual("0.0");
    expect(rangeElement.max).toEqual("100.0");
    expect(rangeElement.valueType).toEqual("Double");

    // Verify multi-language property values are preserved
    const mlProp = exportedSubmodel.submodelElements.find((e: any) => e.idShort === "mlProp");
    expect(mlProp.value).toEqual([
      { language: "en", text: "English" },
      { language: "de", text: "Deutsch" },
    ]);

    // Verify blob value is preserved
    const blobElement = exportedSubmodel.submodelElements.find(
      (e: any) => e.idShort === "blobElement",
    );
    expect(blobElement.contentType).toEqual("application/octet-stream");
    expect(blobElement.value).toEqual("SGVsbG8=");

    // Verify nested structures are preserved
    const collection = exportedSubmodel.submodelElements.find(
      (e: any) => e.idShort === "collection",
    );
    expect(collection.value).toHaveLength(1);
    expect(collection.value[0].modelType).toEqual("Property");
    expect(collection.value[0].idShort).toEqual("nestedProp");

    const list = exportedSubmodel.submodelElements.find((e: any) => e.idShort === "list");
    expect(list.value).toHaveLength(2);
    expect(list.value[0].idShort).toEqual("listItem1");
    expect(list.value[1].idShort).toEqual("listItem2");

    const entity = exportedSubmodel.submodelElements.find(
      (e: any) => e.idShort === "entityElement",
    );
    expect(entity.statements).toHaveLength(1);
    expect(entity.entityType).toEqual("SelfManagedEntity");

    const annotatedRel = exportedSubmodel.submodelElements.find(
      (e: any) => e.idShort === "annotatedRelElement",
    );
    expect(annotatedRel.annotations).toHaveLength(1);
    expect(annotatedRel.annotations[0].modelType).toEqual("Property");
    expect(annotatedRel.annotations[0].idShort).toEqual("annotProp");
    expect(annotatedRel.annotations[0].value).toEqual("annotation-value");
    expect(annotatedRel.first).toBeDefined();
    expect(annotatedRel.second).toBeDefined();

    // Verify concept descriptions are preserved after import/export round-trip
    const exportedConceptDescriptions = exportResponse.body.environment.conceptDescriptions;
    expect(exportedConceptDescriptions).toHaveLength(1);
    expect(exportedConceptDescriptions[0].idShort).toEqual("conceptDesc1");
    expect(exportedConceptDescriptions[0].displayName).toEqual([
      { language: "en", text: "Test Concept" },
    ]);
    expect(exportedConceptDescriptions[0].isCaseOf).toHaveLength(1);
  });

  it(`/POST Create passport from template snapshots presentation configs`, async () => {
    const { betterAuthHelper, app } = ctx.globals();
    const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
    const authHeaders = {
      Cookie: userCookie,
      "X-OPEN-DPP-ORGANIZATION-ID": org.id,
    };

    const templateRepository = ctx.getModuleRef().get(TemplateRepository);
    const templateId = randomUUID().toString();
    const { aas, submodels } = ctx.getAasObjects();
    const template = Template.create({
      id: templateId,
      organizationId: org.id,
      environment: Environment.create({
        assetAdministrationShells: [aas.id],
        submodels: submodels.map((s) => s.id),
        conceptDescriptions: [],
      }),
    });
    await templateRepository.save(template);

    const listResponse = await request(app.getHttpServer())
      .get(`/v2/templates/${templateId}/presentation-configurations`)
      .set(authHeaders)
      .send();
    expect(listResponse.status).toEqual(200);
    const defaultConfigId = listResponse.body[0].id;

    const patchResponse = await request(app.getHttpServer())
      .patch(`/v2/templates/${templateId}/presentation-configurations/${defaultConfigId}`)
      .set(authHeaders)
      .send({ elementDesign: { "DesignOfProduct.numericField": "BigNumber" } });
    expect(patchResponse.status).toEqual(200);

    const createVariantResponse = await request(app.getHttpServer())
      .post(`/v2/templates/${templateId}/presentation-configurations`)
      .set(authHeaders)
      .send({ label: "Variant A" });
    expect(createVariantResponse.status).toEqual(201);

    const createPassportResponse = await request(app.getHttpServer())
      .post(basePathV2)
      .set(authHeaders)
      .send({ templateId });
    expect(createPassportResponse.status).toEqual(201);
    const passportId = createPassportResponse.body.id;

    const passportConfigsResponse = await request(app.getHttpServer())
      .get(`/${LatestApiVersionWithPrefixDto}/passports/${passportId}/presentation-configurations`)
      .set(authHeaders)
      .send();
    expect(passportConfigsResponse.status).toEqual(200);
    expect(passportConfigsResponse.body).toHaveLength(2);
    expect(passportConfigsResponse.body.map((c: any) => c.label).sort()).toEqual(
      [null, "Variant A"].sort(),
    );

    const passportDefault = passportConfigsResponse.body.find((c: any) => c.label === null);
    expect(passportDefault.elementDesign["DesignOfProduct.numericField"]).toBe("BigNumber");
  });

  describe("atomic stale-config cleanup on delete (HTTP wiring)", () => {
    // Builds a passport whose environment references the shared AAS plus a freshly
    // created `DesignOfProduct` submodel that carries a single top-level `numericField`
    // Property. `DesignOfProduct` is one of the idShorts the OWNER subject is granted
    // Read/Edit/Delete on by the test context, so HTTP delete + override patch are allowed.
    async function createPassportWithDesignSubmodel(
      orgId: string,
      opts: { addAasReference?: boolean } = {},
    ): Promise<{ passport: Passport; submodel: Submodel; property: Property }> {
      const { aas } = ctx.getAasObjects();
      const { aasRepository, submodelRepository } = ctx.getRepositories();

      const submodel = Submodel.create({ idShort: "DesignOfProduct" });
      const property = Property.create({ idShort: "numericField", valueType: DataTypeDef.Double });
      const ability = aas.security.defineAbilityForSubject(
        SubjectAttributes.create({ userRole: UserRole.USER, memberRole: MemberRole.OWNER }),
      );
      submodel.addSubmodelElement(property, { ability });
      await submodelRepository.save(submodel);

      if (opts.addAasReference) {
        const reloadedAas = await aasRepository.findOneOrFail(aas.id);
        reloadedAas.addSubmodelReference(
          Reference.create({
            type: ReferenceTypes.ModelReference,
            keys: [Key.create({ type: KeyTypes.Submodel, value: submodel.id })],
          }),
        );
        await aasRepository.save(reloadedAas);
      }

      const passport = await ctx.getRepositories().dppIdentifiableRepository.save(
        Passport.create({
          id: randomUUID(),
          organizationId: orgId,
          environment: Environment.create({
            assetAdministrationShells: [aas.id],
            submodels: [submodel.id],
            conceptDescriptions: [],
          }),
        }),
      );
      return { passport, submodel, property };
    }

    async function seedOverrides(
      authHeaders: Record<string, string>,
      passportId: string,
      entries: Record<string, string>,
    ): Promise<void> {
      const { app } = ctx.globals();
      const listResponse = await request(app.getHttpServer())
        .get(
          `/${LatestApiVersionWithPrefixDto}/passports/${passportId}/presentation-configurations`,
        )
        .set(authHeaders)
        .send();
      expect(listResponse.status).toEqual(200);
      const configId = listResponse.body[0].id;

      const patchResponse = await request(app.getHttpServer())
        .patch(
          `/${LatestApiVersionWithPrefixDto}/passports/${passportId}/presentation-configurations/${configId}`,
        )
        .set(authHeaders)
        .send({ elementDesign: entries });
      expect(patchResponse.status).toEqual(200);
    }

    async function loadOverrides(passportId: string): Promise<Record<string, string>> {
      const presentationConfigurationRepository = ctx
        .getModuleRef()
        .get(PresentationConfigurationRepository);
      const configs = await presentationConfigurationRepository.findManyByReference({
        referenceType: DigitalProductDocumentTypes.Passport,
        referenceId: passportId,
      });
      const merged: Record<string, string> = {};
      for (const config of configs) {
        for (const [key, value] of config.elementDesign) {
          merged[key] = value;
        }
      }
      return merged;
    }

    // Presentation-config override keys are submodel-PREFIXED: the frontend writes
    // `idShortPathIncludingSubmodel` as the key (e.g. `DesignOfProduct.numericField` — see
    // apps/client AASEditor.vue + ElementPresentationPanel.vue). On element delete the route
    // carries the submodel-relative path (`numericField`), so the cleanup re-prefixes it with
    // the submodel idShort (environment.service.ts deleteSubmodelElement) for
    // `removeElementDesignEntriesForPath` to match and remove the stored override.
    it("DELETE submodel element removes the submodel-prefixed override", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
      const authHeaders = {
        Cookie: userCookie,
        "X-OPEN-DPP-ORGANIZATION-ID": org.id,
      };
      const { passport, submodel, property } = await createPassportWithDesignSubmodel(org.id);

      const overrideKey = `${submodel.idShort}.${property.idShort}`;
      const siblingKey = `${submodel.idShort}.untouched`;
      await seedOverrides(authHeaders, passport.id, {
        [overrideKey]: PresentationComponentName.BigNumber,
        // A sibling override that must survive the delete regardless.
        [siblingKey]: PresentationComponentName.BigNumber,
      });
      // Note: keys contain dots, so use key membership (not nested `toHaveProperty`).
      expect(Object.keys(await loadOverrides(passport.id))).toContain(overrideKey);

      const deleteResponse = await request(app.getHttpServer())
        .delete(
          `${basePathV2}/${passport.id}/submodels/${btoa(submodel.id)}/submodel-elements/${property.idShort}`,
        )
        .set(authHeaders)
        .send();
      expect(deleteResponse.status).toEqual(204);

      const overridesAfter = Object.keys(await loadOverrides(passport.id));
      // The override for the deleted element is removed (cleanup forwards the
      // submodel-prefixed path, so it matches the stored key).
      expect(overridesAfter).not.toContain(overrideKey);
      // The unrelated sibling override stays in place.
      expect(overridesAfter).toContain(siblingKey);
    });

    it("DELETE submodel removes every presentation-config override under that submodel", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, userCookie } = await betterAuthHelper.getRandomOrganizationAndUserWithCookie();
      const authHeaders = {
        Cookie: userCookie,
        "X-OPEN-DPP-ORGANIZATION-ID": org.id,
      };
      const { passport, submodel } = await createPassportWithDesignSubmodel(org.id, {
        addAasReference: true,
      });

      await seedOverrides(authHeaders, passport.id, {
        [`${submodel.idShort}.numericField`]: PresentationComponentName.BigNumber,
        [`${submodel.idShort}.Design_V01.Author.AuthorName`]: PresentationComponentName.BigNumber,
      });
      const before = await loadOverrides(passport.id);
      expect(Object.keys(before)).toHaveLength(2);

      const deleteResponse = await request(app.getHttpServer())
        .delete(`${basePathV2}/${passport.id}/submodels/${btoa(submodel.id)}`)
        .set(authHeaders)
        .send();
      expect(deleteResponse.status).toEqual(204);

      const overridesAfter = await loadOverrides(passport.id);
      const remainingUnderSubmodel = Object.keys(overridesAfter).filter(
        (key) => key === submodel.idShort || key.startsWith(`${submodel.idShort}.`),
      );
      expect(remainingUnderSubmodel).toEqual([]);
    });
  });

  describe("api key authentication", () => {
    it("/GET List passports with API key", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, apiKey } = await betterAuthHelper.createOrganizationAndUserWithApiKey();
      const passport = await createPassport(org.id);

      const response = await request(app.getHttpServer())
        .get(basePathV2)
        .set("x-api-key", apiKey)
        .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
        .send();

      expect(response.status).toEqual(200);
      expect(response.body.result).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: passport.id })]),
      );
    });

    it("/POST Create passport with API key", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, apiKey } = await betterAuthHelper.createOrganizationAndUserWithApiKey();

      const now = new Date("2022-01-01T00:00:00.000Z");
      vi.spyOn(DateTime, "now").mockReturnValue(now);

      const displayName = [{ language: "en", text: "API key passport" }];
      const body = {
        environment: {
          assetAdministrationShells: [{ displayName }],
        },
      };

      const response = await request(app.getHttpServer())
        .post(basePathV2)
        .set("x-api-key", apiKey)
        .set("X-OPEN-DPP-ORGANIZATION-ID", org.id)
        .send(body);

      expect(response.status).toEqual(201);
      expect(response.body.organizationId).toEqual(org.id);
      expect(response.body.id).toBeDefined();
    });

    it("rejects request with invalid API key", async () => {
      const { app } = ctx.globals();

      const response = await request(app.getHttpServer())
        .get(basePathV2)
        .set("x-api-key", "invalid-key")
        .set("X-OPEN-DPP-ORGANIZATION-ID", randomUUID())
        .send();

      expect(response.status).toEqual(403);
    });

    it("rejects request when API key user is not member of organization", async () => {
      const { betterAuthHelper, app } = ctx.globals();
      const { apiKey } = await betterAuthHelper.createOrganizationAndUserWithApiKey();
      const { org: otherOrg } = await betterAuthHelper.createOrganizationAndUserWithCookie();

      const response = await request(app.getHttpServer())
        .get(basePathV2)
        .set("x-api-key", apiKey)
        .set("X-OPEN-DPP-ORGANIZATION-ID", otherOrg.id)
        .send();

      expect(response.status).toEqual(403);
    });
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  describe("the passport limit", () => {
    const { PASSPORT_CREATE_LIMIT } = PolicyKeyList;
    const nextNewYear = new Date(new Date().getFullYear() + 1, 0, 1).toISOString();
    const nextNewYearDate = `${new Date().getFullYear() + 1}-01-01`;

    beforeEach(() => {
      // an earlier test sets the clock of the app to a fixed date
      vi.restoreAllMocks();
    });

    async function organizationWithLimit(limit: number) {
      const { betterAuthHelper, app } = ctx.globals();
      const { org, userCookie } = await betterAuthHelper.createOrganizationAndUserWithCookie();
      const policyManagement = ctx.getModuleRef().get(PolicyManagementService, { strict: false });
      await policyManagement.ensureDefaultPolicies(org.id);
      await policyManagement.setLimits(org.id, { [PASSPORT_CREATE_LIMIT]: limit });
      const authorized = (call: request.Test) =>
        call.set("Cookie", userCookie).set(ORGANIZATION_ID_HEADER, org.id);
      const createBlankPassport = () =>
        authorized(request(app.getHttpServer()).post(basePathV2)).send({
          environment: { assetAdministrationShells: [{}] },
        });
      return { organizationId: org.id, authorized, createBlankPassport };
    }

    const expectUsage = (organizationId: string, expected: number) =>
      expectUsageToEqualRecount(
        ctx.getModuleRef(),
        organizationId,
        PASSPORT_CREATE_LIMIT,
        expected,
      );

    it("creates exactly one of five passports that are created at the same time with one place left", async () => {
      const { organizationId, createBlankPassport } = await organizationWithLimit(5);
      for (let created = 0; created < 4; created++) {
        await createBlankPassport().expect(201);
      }

      // This app has no PolicyGuard, so every refusal comes from the transaction of a create.
      const responses = await Promise.all(Array.from({ length: 5 }, () => createBlankPassport()));

      expect(responses.map((response) => response.status).sort()).toEqual([
        201, 429, 429, 429, 429,
      ]);
      for (const refused of responses.filter((response) => response.status === 429)) {
        expect(refused.body).toEqual({
          error: "limit_exceeded",
          message: "Limit exceeded",
          key: PASSPORT_CREATE_LIMIT,
          limit: 5,
          used: 5,
          reset: nextNewYear,
          resetDate: nextNewYearDate,
        });
      }
      await expectUsage(organizationId, 5);
    });

    it("counts an imported passport and frees its place when it is deleted", async () => {
      const { app } = ctx.globals();
      const { organizationId, authorized, createBlankPassport } = await organizationWithLimit(2);
      const created = await createBlankPassport().expect(201);
      const exported = await authorized(
        request(app.getHttpServer()).get(`${basePathV2}/${created.body.id}/export`),
      ).expect(200);

      const imported = await authorized(
        request(app.getHttpServer()).post(`${basePathV2}/import`),
      ).send(exported.body);

      expect(imported.status).toEqual(201);
      await expectUsage(organizationId, 2);
      const refused = await authorized(
        request(app.getHttpServer()).post(`${basePathV2}/import`),
      ).send(exported.body);
      expect(refused.status).toEqual(429);
      expect(refused.body).toMatchObject({
        error: "limit_exceeded",
        key: PASSPORT_CREATE_LIMIT,
        reset: nextNewYear,
        resetDate: nextNewYearDate,
      });

      await authorized(
        request(app.getHttpServer()).delete(`${basePathV2}/${imported.body.id}`),
      ).expect(204);

      await expectUsage(organizationId, 1);
    });
  });
});
