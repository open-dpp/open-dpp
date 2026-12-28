import { randomUUID } from "node:crypto";
import { type Mock, afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { PermissionKind, Permissions } from "@open-dpp/dto";

import { EventEmitterModule } from "@nestjs/event-emitter";
import { EnvModule, EnvService } from "@open-dpp/env";
import { allPermissionsPlainAllow } from "@open-dpp/testing";
import { generateMongoConfig } from "../../../database/config";
import { MemberRole } from "../../../identity/organizations/domain/member-role.enum";
import { OrganizationsModule } from "../../../identity/organizations/organizations.module";
import { UserRole } from "../../../identity/users/domain/user-role.enum";
import { UsersModule } from "../../../identity/users/users.module";
import { Media } from "../../../media/domain/media";
import { MediaService } from "../../../media/infrastructure/media.service";
import { Passport } from "../../../passports/domain/passport";
import { PassportRepository } from "../../../passports/infrastructure/passport.repository";
import { PassportDoc, PassportSchema } from "../../../passports/infrastructure/passport.schema";
import { PresentationConfigurationService } from "../../../presentation-configurations/application/services/presentation-configuration.service";
import { PresentationConfigurationRepository } from "../../../presentation-configurations/infrastructure/presentation-configuration.repository";
import {
  PresentationConfigurationDoc,
  PresentationConfigurationSchema,
} from "../../../presentation-configurations/infrastructure/presentation-configuration.schema";
import { Template } from "../../../templates/domain/template";
import { TemplateRepository } from "../../../templates/infrastructure/template.repository";
import { TemplateDoc, TemplateSchema } from "../../../templates/infrastructure/template.schema";
import { IdShortPath } from "../../domain/common/id-short-path";
import { Environment } from "../../domain/environment";
import { createAasObject } from "../../domain/security/aas-object";
import { AccessPermissionRule } from "../../domain/security/access-permission-rule";
import { Permission } from "../../domain/security/permission";
import { PermissionPerObject } from "../../domain/security/permission-per-object";
import { SubjectAttributes } from "../../domain/security/subject-attributes";
import { registerSubmodelElementClasses } from "../../domain/submodel-base/register-submodel-element-classes";
import { EnvironmentService } from "../../presentation/environment.service";
import { BadRequestException, Logger } from "@nestjs/common";
import { AasRepository } from "../aas.repository";
import { ConceptDescriptionRepository } from "../concept-description.repository";
import {
  AssetAdministrationShellDoc,
  AssetAdministrationShellSchema,
} from "../schemas/asset-administration-shell.schema";
import {
  ConceptDescriptionDoc,
  ConceptDescriptionSchema,
} from "../schemas/concept-description.schema";
import { SubmodelDoc, SubmodelSchema } from "../schemas/submodel.schema";
import { SubmodelRepository } from "../submodel.repository";
import { AasSerializationService } from "./aas-serialization.service";
import {
  AasExportVersion,
  AasExportVersionType,
  LatestAasExportVersion,
} from "./export-schemas/aas-export-shared";
import { DigitalProductDocumentStatus } from "../../../digital-product-document/domain/digital-product-document-status";
import {
  EditingMode,
  PassportEditingMode,
} from "../../../digital-product-document/domain/editing-mode";
import { ActivityHistoryModule } from "../../../activity-history/activity-history.module";
import { TransactionService } from "../../../database/transaction.service";
import { EmailService } from "../../../email/email.service";

const adminPlain = {
  subjectAttribute: [
    {
      category: null,
      description: [],
      displayName: [],
      embeddedDataSpecifications: [],
      extensions: [],
      idShort: "userRole",
      modelType: "Property",
      qualifiers: [],
      semanticId: null,
      supplementalSemanticIds: [],
      value: UserRole.ADMIN,
      valueId: null,
      valueType: "String",
    },
  ],
};

const memberPlain = {
  subjectAttribute: [
    {
      category: null,
      description: [],
      displayName: [],
      embeddedDataSpecifications: [],
      extensions: [],
      idShort: "userRole",
      modelType: "Property",
      qualifiers: [],
      semanticId: null,
      supplementalSemanticIds: [],
      value: UserRole.USER,
      valueId: null,
      valueType: "String",
    },
    {
      category: null,
      description: [],
      displayName: [],
      embeddedDataSpecifications: [],
      extensions: [],
      idShort: "memberRole",
      modelType: "Property",
      qualifiers: [],
      semanticId: null,
      supplementalSemanticIds: [],
      value: MemberRole.MEMBER,
      valueId: null,
      valueType: "String",
    },
  ],
};

const submodel1SecReference = {
  category: null,
  description: [],
  displayName: [],
  embeddedDataSpecifications: [],
  extensions: [],
  idShort: "submodel-1",
  modelType: "ReferenceElement",
  qualifiers: [],
  semanticId: null,
  supplementalSemanticIds: [],
  value: null,
};

const submodel2SecReference = {
  category: null,
  description: [],
  displayName: [],
  embeddedDataSpecifications: [],
  extensions: [],
  idShort: "submodel-2",
  modelType: "ReferenceElement",
  qualifiers: [],
  semanticId: null,
  supplementalSemanticIds: [],
  value: null,
};

const securityForV2_0 = {
  localAccessControl: {
    accessPermissionRules: [
      {
        targetSubjectAttributes: adminPlain,
        permissionsPerObject: [
          {
            object: submodel1SecReference,
            permissions: [
              {
                kindOfPermission: "Allow",
                permission: "Read",
              },
            ],
          },
          {
            object: submodel2SecReference,
            permissions: [
              {
                kindOfPermission: "Allow",
                permission: "Read",
              },
            ],
          },
        ],
      },
      {
        targetSubjectAttributes: memberPlain,
        permissionsPerObject: [
          {
            object: submodel2SecReference,
            permissions: [
              {
                kindOfPermission: "Allow",
                permission: "Read",
              },
            ],
          },
        ],
      },
    ],
  },
};

function buildExportData(
  overrides: {
    defaultThumbnails?: Array<{ path: string; contentType: string | null }>;
    submodelElements?: any[];
    version?: AasExportVersionType;
  } = {},
) {
  const version = overrides.version ?? AasExportVersion.v2_0;
  const security = overrides.version !== AasExportVersion.v1_0 ? securityForV2_0 : undefined;
  return {
    id: randomUUID(),
    format: "open-dpp:json",
    version,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    environment: {
      assetAdministrationShells: [
        {
          id: randomUUID(),
          extensions: [],
          category: null,
          idShort: "shell-1",
          displayName: [],
          description: [],
          administration: null,
          embeddedDataSpecifications: [],
          derivedFrom: null,
          submodels: [],
          assetInformation: {
            assetKind: "Instance",
            globalAssetId: null,
            specificAssetIds: [],
            assetType: null,
            defaultThumbnails: overrides.defaultThumbnails ?? [],
          },
          security,
        },
      ],
      submodels: [
        {
          id: randomUUID(),
          extensions: [],
          category: null,
          idShort: "submodel-1",
          displayName: [],
          description: [],
          administration: null,
          kind: null,
          semanticId: null,
          supplementalSemanticIds: [],
          qualifiers: [],
          embeddedDataSpecifications: [],
          submodelElements: overrides.submodelElements ?? [],
        },
        {
          id: randomUUID(),
          extensions: [],
          category: null,
          idShort: "submodel-2",
          displayName: [],
          description: [],
          administration: null,
          kind: null,
          semanticId: null,
          supplementalSemanticIds: [],
          qualifiers: [],
          embeddedDataSpecifications: [],
          submodelElements: overrides.submodelElements ?? [],
        },
      ],
      conceptDescriptions: [],
    },
  };
}

function createMockMedia(id: string, organizationId: string): Media {
  return Media.loadFromDb({
    id,
    ownedByOrganizationId: organizationId,
    createdByUserId: "user-1",
    title: "test",
    description: "test",
    mimeType: "image/webp",
    fileExtension: "webp",
    size: 100,
    originalFilename: "test.webp",
    uniqueProductIdentifier: null,
    dataFieldId: null,
    bucket: "dpp",
    objectName: "test",
    eTag: "etag",
    versionId: "v1",
  });
}

describe("aasSerializationService", () => {
  let aasSerializationService: AasSerializationService;
  let passportRepository: PassportRepository;
  let templateRepository: TemplateRepository;
  let module: TestingModule;
  let mockMediaService: { findByIds: Mock<any> };
  let environmentService: EnvironmentService;

  beforeAll(async () => {
    registerSubmodelElementClasses();

    mockMediaService = {
      findByIds: vi.fn<any>().mockResolvedValue([]),
    };

    module = await Test.createTestingModule({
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
        MongooseModule.forFeature([
          { name: AssetAdministrationShellDoc.name, schema: AssetAdministrationShellSchema },
          { name: SubmodelDoc.name, schema: SubmodelSchema },
          {
            name: PassportDoc.name,
            schema: PassportSchema,
          },
          {
            name: TemplateDoc.name,
            schema: TemplateSchema,
          },
          {
            name: ConceptDescriptionDoc.name,
            schema: ConceptDescriptionSchema,
          },
          {
            name: PresentationConfigurationDoc.name,
            schema: PresentationConfigurationSchema,
          },
        ]),
        ActivityHistoryModule,
        UsersModule,
        OrganizationsModule,
      ],
      providers: [
        TransactionService,
        EnvironmentService,
        PassportRepository,
        TemplateRepository,
        AasRepository,
        SubmodelRepository,
        AasSerializationService,
        ConceptDescriptionRepository,
        PresentationConfigurationRepository,
        PresentationConfigurationService,
        {
          provide: MediaService,
          useValue: mockMediaService,
        },
      ],
    })
      .overrideProvider(EmailService)
      .useValue({
        send: vi.fn(),
      })
      .compile();

    aasSerializationService = module.get<AasSerializationService>(AasSerializationService);
    passportRepository = module.get<PassportRepository>(PassportRepository);
    templateRepository = module.get<TemplateRepository>(TemplateRepository);
    environmentService = module.get<EnvironmentService>(EnvironmentService);
  });

  beforeEach(() => {
    mockMediaService.findByIds.mockReset();
    mockMediaService.findByIds.mockResolvedValue([]);
  });

  it("should export a passport", async () => {
    const passport = Passport.create({
      id: randomUUID(),
      organizationId: "org-1",
      createdAt: new Date(),
      updatedAt: new Date(),
      environment: Environment.create({
        assetAdministrationShells: [],
        submodels: [],
        conceptDescriptions: [],
      }),
    });
    await passportRepository.save(passport);
    const foundAas = await passportRepository.findOneOrFail(passport.id);
    const subject = SubjectAttributes.create({ userRole: UserRole.ADMIN });
    const exportResult = await aasSerializationService.exportPassport(foundAas, subject);
    expect(exportResult).toBeDefined();
    expect(exportResult.format).toBe("open-dpp:json");
    expect(exportResult.version).toBe(LatestAasExportVersion);
  });

  describe("importPassport - media ownership validation", () => {
    const orgId = "org-1";

    it("should import passport when no media references exist", async () => {
      const data = buildExportData();

      const passport = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      expect(passport).toBeDefined();
      expect(mockMediaService.findByIds).not.toHaveBeenCalled();
    });

    it("should import passport when all media belong to the same organization", async () => {
      const mediaId = randomUUID();
      const data = buildExportData({
        defaultThumbnails: [{ path: mediaId, contentType: "image/webp" }],
      });

      mockMediaService.findByIds.mockResolvedValue([createMockMedia(mediaId, orgId)]);

      const passport = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      expect(passport).toBeDefined();
      expect(mockMediaService.findByIds).toHaveBeenCalledWith([mediaId]);
    });

    it("should nullify thumbnail when media belongs to a different organization", async () => {
      const mediaId = randomUUID();
      const data = buildExportData({
        defaultThumbnails: [{ path: mediaId, contentType: "image/webp" }],
      });

      mockMediaService.findByIds.mockResolvedValue([createMockMedia(mediaId, "other-org")]);

      const passport = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      expect(passport).toBeDefined();
      const loaded = await passportRepository.findOneOrFail(passport!.id);
      const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
      const exported = await aasSerializationService.exportPassport(loaded, admin);
      expect(
        exported.environment.assetAdministrationShells[0].assetInformation.defaultThumbnails,
      ).toEqual([]);
    });

    it("should allow import when media ID does not exist in database", async () => {
      const mediaId = randomUUID();
      const data = buildExportData({
        defaultThumbnails: [{ path: mediaId, contentType: "image/webp" }],
      });

      mockMediaService.findByIds.mockResolvedValue([]);

      const passport = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      expect(passport).toBeDefined();
    });

    it("should nullify File value when media belongs to a different organization", async () => {
      const fileMediaId = randomUUID();
      const data = buildExportData({
        submodelElements: [
          {
            modelType: "File",
            idShort: "productImage",
            contentType: "image/webp",
            value: fileMediaId,
            extensions: [],
            category: null,
            displayName: [],
            description: [],
            semanticId: null,
            supplementalSemanticIds: [],
            qualifiers: [],
            embeddedDataSpecifications: [],
          },
        ],
      });

      mockMediaService.findByIds.mockResolvedValue([createMockMedia(fileMediaId, "other-org")]);

      const passport = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      expect(passport).toBeDefined();
      const loaded = await passportRepository.findOneOrFail(passport!.id);
      const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });

      const exported = await aasSerializationService.exportPassport(loaded, admin);
      const fileElement = exported.environment.submodels[0].submodelElements[0];
      expect(fileElement).toMatchObject({
        idShort: "productImage",
        value: null,
      });
    });
  });

  describe("importPassport - ID isolation", () => {
    const orgId = "org-1";

    it("should generate new submodel IDs so imported passport does not share submodels with the original", async () => {
      const originalSubmodelId = randomUUID();
      const data: any = buildExportData();
      data.environment.submodels[0].id = originalSubmodelId;
      data.environment.assetAdministrationShells[0].submodels = [
        {
          type: "ModelReference",
          keys: [{ type: "Submodel", value: originalSubmodelId }],
          referredSemanticId: null,
        },
      ];

      const passport = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      const importedSubmodelIds = passport.environment.submodels;
      expect(importedSubmodelIds).toHaveLength(2);
      expect(importedSubmodelIds[0]).not.toBe(originalSubmodelId);
    });

    it("should remap shell submodel references to the new submodel IDs", async () => {
      const originalSubmodelId = randomUUID();
      const data: any = buildExportData();
      data.environment.submodels[0].id = originalSubmodelId;
      data.environment.assetAdministrationShells[0].submodels = [
        {
          type: "ModelReference",
          keys: [{ type: "Submodel", value: originalSubmodelId }],
          referredSemanticId: null,
        },
      ];

      const passport = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      const loaded = await passportRepository.findOneOrFail(passport.id);
      const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });

      const exported = await aasSerializationService.exportPassport(loaded, admin);

      expect(exported.environment.assetAdministrationShells[0].security).toEqual(securityForV2_0);

      const exportedSubmodelId = exported.environment.submodels[0].id;
      expect(exportedSubmodelId).not.toBe(originalSubmodelId);

      const shellSubmodelRef = exported.environment.assetAdministrationShells[0].submodels[0];
      expect(shellSubmodelRef.keys[0].value).toBe(exportedSubmodelId);

      const member = SubjectAttributes.create({
        userRole: UserRole.USER,
        memberRole: MemberRole.MEMBER,
      });

      const exportedForMember = await aasSerializationService.exportPassport(loaded, member);
      expect(exportedForMember.environment.assetAdministrationShells[0].security).toEqual({
        localAccessControl: {
          accessPermissionRules: [
            {
              targetSubjectAttributes: adminPlain,
              permissionsPerObject: [
                {
                  object: submodel2SecReference,
                  permissions: [
                    {
                      kindOfPermission: "Allow",
                      permission: "Read",
                    },
                  ],
                },
              ],
            },
            {
              targetSubjectAttributes: memberPlain,
              permissionsPerObject: [
                {
                  object: submodel2SecReference,
                  permissions: [
                    {
                      kindOfPermission: "Allow",
                      permission: "Read",
                    },
                  ],
                },
              ],
            },
          ],
        },
      });
      expect(exportedForMember.environment.submodels).toEqual([
        {
          administration: {
            revision: "0",
            version: "1",
          },
          category: null,
          description: [],
          displayName: [],
          embeddedDataSpecifications: [],
          extensions: [],
          id: expect.any(String),
          idShort: "submodel-2",
          kind: null,
          qualifiers: [],
          semanticId: null,
          submodelElements: [],
          supplementalSemanticIds: [],
        },
      ]);
    });

    it("should import passport of version 1.0", async () => {
      const originalSubmodelId = randomUUID();
      const data: any = buildExportData({ version: AasExportVersion.v1_0 });
      data.environment.submodels[0].id = originalSubmodelId;
      data.environment.assetAdministrationShells[0].submodels = [
        {
          type: "ModelReference",
          keys: [{ type: "Submodel", value: originalSubmodelId }],
          referredSemanticId: null,
        },
      ];

      const passport = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      expect(passport.isDraft()).toEqual(true);

      const expandedEnv = await environmentService.loadExpandedEnvironment(passport.environment);
      const anonymous = SubjectAttributes.create({ userRole: UserRole.ANONYMOUS });

      const readPermission = [
        Permission.create({ permission: Permissions.Read, kindOfPermission: PermissionKind.Allow }),
      ];
      expect(
        expandedEnv.shells[0].security.localAccessControl.findRuleOfSubject(anonymous),
      ).toEqual(
        AccessPermissionRule.create({
          targetSubjectAttributes: anonymous,
          permissionsPerObject: [
            PermissionPerObject.create({
              object: createAasObject(
                IdShortPath.create({ path: expandedEnv.submodels[0].idShort }),
              ),
              permissions: readPermission,
            }),
            PermissionPerObject.create({
              object: createAasObject(
                IdShortPath.create({ path: expandedEnv.submodels[1].idShort }),
              ),
              permissions: readPermission,
            }),
          ],
        }),
      );

      const member = SubjectAttributes.create({
        userRole: UserRole.USER,
        memberRole: MemberRole.MEMBER,
      });

      expect(expandedEnv.shells[0].security.localAccessControl.findRuleOfSubject(member)).toEqual(
        AccessPermissionRule.create({
          targetSubjectAttributes: member,
          permissionsPerObject: [
            PermissionPerObject.create({
              object: createAasObject(
                IdShortPath.create({ path: expandedEnv.submodels[0].idShort }),
              ),
              permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
            }),
            PermissionPerObject.create({
              object: createAasObject(
                IdShortPath.create({ path: expandedEnv.submodels[1].idShort }),
              ),
              permissions: allPermissionsPlainAllow.map(Permission.fromPlain),
            }),
          ],
        }),
      );

      expect(expandedEnv.submodels[0].id).not.toEqual(originalSubmodelId);
    });
  });

  it("should import passport with status published as draft", async () => {
    const data: any = {
      ...buildExportData({ version: AasExportVersion.v3_0 }),
      lastStatusChange: {
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Published,
      },
    };

    const passport = await aasSerializationService.importPassport(
      data,
      randomUUID(),
      async (p, options) => {
        await passportRepository.save(p, options);
      },
    );

    expect(passport.isDraft()).toEqual(true);
  });

  describe("importTemplate - media ownership validation", () => {
    const orgId = "org-1";

    it("should import template when all media belong to the same organization", async () => {
      const mediaId = randomUUID();
      const data = buildExportData({
        defaultThumbnails: [{ path: mediaId, contentType: "image/webp" }],
      });

      mockMediaService.findByIds.mockResolvedValue([createMockMedia(mediaId, orgId)]);

      const template = await aasSerializationService.importTemplate(
        data,
        orgId,
        async (t, options) => {
          await templateRepository.save(t, options);
        },
      );

      expect(template).toBeDefined();
    });

    it("should nullify thumbnail when media belongs to a different organization or does not exist", async () => {
      const mediaId = randomUUID();
      const data = buildExportData({
        defaultThumbnails: [
          { path: mediaId, contentType: "image/webp" },
          { path: "non-existing-media", contentType: "image/webp" },
        ],
      });

      mockMediaService.findByIds.mockResolvedValue([createMockMedia(mediaId, "other-org")]);

      const template = await aasSerializationService.importTemplate(
        data,
        orgId,
        async (t, options) => {
          await templateRepository.save(t, options);
        },
      );

      expect(template).toBeDefined();
      const loaded = await templateRepository.findOneOrFail(template.id);
      const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });

      const exported = await aasSerializationService.exportTemplate(loaded, admin);
      expect(
        exported.environment.assetAdministrationShells[0].assetInformation.defaultThumbnails,
      ).toEqual([]);
    });
  });

  it("should import passport of version 3 and converts reference elements to properties", async () => {
    const data = buildExportData({
      version: AasExportVersion.v3_0,
      submodelElements: [
        {
          extensions: [],
          category: null,
          idShort: "carbonFootprintStudy",
          displayName: [
            {
              language: "de",
              text: "Studie zum CO₂-Fußabdruck",
            },
            {
              language: "en",
              text: "Carbon footprint study",
            },
          ],
          description: [],
          semanticId: null,
          supplementalSemanticIds: [],
          qualifiers: [],
          embeddedDataSpecifications: [],
          modelType: "ReferenceElement",
          value: null,
        },
      ],
    });
    const importResult = await aasSerializationService.importPassport(
      data,
      randomUUID(),
      async (p, options) => {
        await passportRepository.save(p, options);
      },
    );
    const loaded = await passportRepository.findOneOrFail(importResult.id);
    const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
    const exported = await aasSerializationService.exportPassport(loaded, admin);
    expect(exported.environment.submodels[0].submodelElements[0].modelType).toEqual("Property");
    expect(exported.version).toEqual(LatestAasExportVersion);
  });

  describe("presentation configuration", () => {
    const orgId = "org-1";

    it("seeds a default PresentationConfiguration row when exporting a passport with none", async () => {
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: orgId,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      await passportRepository.save(passport);

      const presentationConfigurationRepository = module.get<PresentationConfigurationRepository>(
        PresentationConfigurationRepository,
      );
      expect(
        await presentationConfigurationRepository.findByReference({
          referenceType: "passport",
          referenceId: passport.id,
        }),
      ).toBeUndefined();

      const subject = SubjectAttributes.create({ userRole: UserRole.ADMIN });
      const exportResult = await aasSerializationService.exportPassport(passport, subject);

      expect(exportResult.version).toBe(LatestAasExportVersion);
      expect(
        await presentationConfigurationRepository.findByReference({
          referenceType: "passport",
          referenceId: passport.id,
        }),
      ).toBeDefined();
    });

    it("round-trips the PresentationConfiguration through v3 export/import", async () => {
      const data = buildExportData({ version: AasExportVersion.v3_0 });
      (data as any).presentationConfiguration = {
        elementDesign: { "submodel-1.prop-1": "BigNumber" },
        defaultComponents: { Property: "BigNumber", File: "BigNumber" },
      };

      const imported = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      const presentationConfigurationRepository = module.get<PresentationConfigurationRepository>(
        PresentationConfigurationRepository,
      );
      const stored = await presentationConfigurationRepository.findByReference({
        referenceType: "passport",
        referenceId: imported.id,
      });
      expect(stored).toBeDefined();
      expect(Object.fromEntries(stored!.elementDesign)).toEqual({
        "submodel-1.prop-1": "BigNumber",
      });
      expect(Object.fromEntries(stored!.defaultComponents)).toEqual({
        Property: "BigNumber",
        File: "BigNumber",
      });

      const loadedPassport = await passportRepository.findOneOrFail(imported.id);
      const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
      const reExported = await aasSerializationService.exportPassport(loadedPassport, admin);
      expect(reExported.presentationConfiguration).toEqual({
        elementDesign: { "submodel-1.prop-1": "BigNumber" },
        defaultComponents: { Property: "BigNumber", File: "BigNumber" },
      });
    });

    it("omits presentationConfiguration on v1/v2 import and seeds a default on subsequent export", async () => {
      const data = buildExportData({ version: AasExportVersion.v2_0 });

      const imported = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      const presentationConfigurationRepository = module.get<PresentationConfigurationRepository>(
        PresentationConfigurationRepository,
      );
      expect(
        await presentationConfigurationRepository.findByReference({
          referenceType: "passport",
          referenceId: imported.id,
        }),
      ).toBeUndefined();

      const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
      const reExported = await aasSerializationService.exportPassport(imported, admin);

      expect(
        await presentationConfigurationRepository.findByReference({
          referenceType: "passport",
          referenceId: imported.id,
        }),
      ).toBeDefined();
      expect(reExported.presentationConfiguration).toEqual({
        elementDesign: {},
        defaultComponents: {},
      });
    });

    it("rolls back the whole import when the PresentationConfiguration save fails", async () => {
      const data = buildExportData({ version: AasExportVersion.v3_0 });
      (data as any).presentationConfiguration = {
        elementDesign: { "submodel-1.prop-1": "BigNumber" },
        defaultComponents: { Property: "BigNumber" },
      };

      const presentationConfigurationRepository = module.get<PresentationConfigurationRepository>(
        PresentationConfigurationRepository,
      );
      const aasRepository = module.get<AasRepository>(AasRepository);
      const submodelRepository = module.get<SubmodelRepository>(SubmodelRepository);

      const saveSpy = vi
        .spyOn(presentationConfigurationRepository, "save")
        .mockRejectedValueOnce(new Error("boom"));
      const serviceLogger = (aasSerializationService as unknown as { logger: Logger }).logger;
      const logSpy = vi.spyOn(serviceLogger, "error").mockImplementation(() => {});

      let capturedPassport: Passport | undefined;
      try {
        await expect(
          aasSerializationService.importPassport(data, orgId, async (p, options) => {
            capturedPassport = p;
            await passportRepository.save(p, options);
          }),
        ).rejects.toThrow("boom");

        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining(orgId), expect.anything());
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("passport"), expect.anything());
      } finally {
        saveSpy.mockRestore();
        logSpy.mockRestore();
      }

      expect(capturedPassport).toBeDefined();
      expect(await passportRepository.findOne(capturedPassport!.id)).toBeUndefined();
      expect(
        await presentationConfigurationRepository.findByReference({
          referenceType: "passport",
          referenceId: capturedPassport!.id,
        }),
      ).toBeUndefined();
      for (const shellId of capturedPassport!.environment!.assetAdministrationShells) {
        expect(await aasRepository.findOne(shellId)).toBeUndefined();
      }
      for (const submodelId of capturedPassport!.environment!.submodels) {
        expect(await submodelRepository.findOne(submodelId)).toBeUndefined();
      }
    });

    it("rolls back the whole importTemplate when the PresentationConfiguration save fails", async () => {
      const data = buildExportData({ version: AasExportVersion.v3_0 });
      (data as any).presentationConfiguration = {
        elementDesign: { "submodel-1.prop-1": "BigNumber" },
        defaultComponents: { Property: "BigNumber" },
      };

      const presentationConfigurationRepository = module.get<PresentationConfigurationRepository>(
        PresentationConfigurationRepository,
      );
      const aasRepository = module.get<AasRepository>(AasRepository);
      const submodelRepository = module.get<SubmodelRepository>(SubmodelRepository);

      const saveSpy = vi
        .spyOn(presentationConfigurationRepository, "save")
        .mockRejectedValueOnce(new Error("boom"));
      const serviceLogger = (aasSerializationService as unknown as { logger: Logger }).logger;
      const logSpy = vi.spyOn(serviceLogger, "error").mockImplementation(() => {});

      let capturedTemplate: Template | undefined;
      try {
        await expect(
          aasSerializationService.importTemplate(data, orgId, async (t, options) => {
            capturedTemplate = t;
            await templateRepository.save(t, options);
          }),
        ).rejects.toThrow("boom");

        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining(orgId), expect.anything());
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("template"), expect.anything());
      } finally {
        saveSpy.mockRestore();
        logSpy.mockRestore();
      }

      expect(capturedTemplate).toBeDefined();
      expect(await templateRepository.findOne(capturedTemplate!.id)).toBeUndefined();
      expect(
        await presentationConfigurationRepository.findByReference({
          referenceType: "template",
          referenceId: capturedTemplate!.id,
        }),
      ).toBeUndefined();
      for (const shellId of capturedTemplate!.environment!.assetAdministrationShells) {
        expect(await aasRepository.findOne(shellId)).toBeUndefined();
      }
      for (const submodelId of capturedTemplate!.environment!.submodels) {
        expect(await submodelRepository.findOne(submodelId)).toBeUndefined();
      }
    });

    it("rejects a malformed v3 presentationConfiguration with a precise validation path", async () => {
      const data = buildExportData({ version: AasExportVersion.v3_0 });
      (data as any).presentationConfiguration = {
        elementDesign: 42,
        defaultComponents: { Property: "BigNumber" },
      };

      let capturedPassport: Passport | undefined;
      let capturedError: unknown;
      try {
        await aasSerializationService.importPassport(data, orgId, async (p, options) => {
          capturedPassport = p;
          await passportRepository.save(p, options);
        });
      } catch (error) {
        capturedError = error;
      }

      expect(capturedError).toBeInstanceOf(BadRequestException);
      const message = (capturedError as BadRequestException).message;
      expect(message).toContain("Invalid import data format:");
      expect(message).toContain("presentationConfiguration.elementDesign");
      expect(capturedPassport).toBeUndefined();
    });
  });

  describe("editing mode export/import", () => {
    const orgId = "org-1";

    it("imports a v5.0 template as an editable draft", async () => {
      const data = buildExportData({ version: AasExportVersion.v5_0 });

      const imported = await aasSerializationService.importTemplate(
        data,
        orgId,
        async (t, options) => {
          await templateRepository.save(t, options);
        },
      );

      expect(imported.getEditingMode()).toEqual(EditingMode.Full);
    });

    it("defaults editingMode to Full on v5.0 import (Passport)", async () => {
      const data = buildExportData({ version: AasExportVersion.v5_0 });

      const imported = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );

      expect(imported.getEditingMode()).toEqual(PassportEditingMode.Full);
    });

    it("ignores a legacy passportEditingMode on v6.0 template import and does not export it", async () => {
      const data = buildExportData({ version: AasExportVersion.v6_0 });
      (data as any).passportEditingMode = PassportEditingMode.DataOnly;

      const imported = await aasSerializationService.importTemplate(
        data,
        orgId,
        async (t, options) => {
          await templateRepository.save(t, options);
        },
      );
      expect(imported.getEditingMode()).toEqual(EditingMode.Full);

      const loaded = await templateRepository.findOneOrFail(imported.id);
      const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
      const reExported = await aasSerializationService.exportTemplate(loaded, admin);
      expect(reExported).not.toHaveProperty("passportEditingMode");
    });

    it("rejects a passport import whose editingMode is ReadOnly", async () => {
      const data = buildExportData({ version: AasExportVersion.v6_0 });
      (data as any).editingMode = EditingMode.ReadOnly;

      await expect(
        aasSerializationService.importPassport(data, orgId, async (p, options) => {
          await passportRepository.save(p, options);
        }),
      ).rejects.toThrow("Invalid import data format");
    });

    it("round-trips editingMode through v6.0 export/import (Passport)", async () => {
      const data = buildExportData({ version: AasExportVersion.v6_0 });
      (data as any).editingMode = PassportEditingMode.DataOnly;

      const imported = await aasSerializationService.importPassport(
        data,
        orgId,
        async (p, options) => {
          await passportRepository.save(p, options);
        },
      );
      expect(imported.getEditingMode()).toEqual(PassportEditingMode.DataOnly);

      const loaded = await passportRepository.findOneOrFail(imported.id);
      const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
      const reExported = await aasSerializationService.exportPassport(loaded, admin);
      expect((reExported as any).editingMode).toEqual(PassportEditingMode.DataOnly);
    });
  });

  describe("multi-language property export/import", () => {
    const orgId = "org-1";
    const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
    const base = {
      extensions: [],
      category: null,
      displayName: [{ language: "en", text: "Label" }],
      description: [],
      semanticId: null,
      supplementalSemanticIds: [],
      qualifiers: [],
      embeddedDataSpecifications: [],
    };
    const multiLanguageProperty = (idShort: string) => ({
      ...base,
      modelType: "MultiLanguageProperty",
      idShort,
      value: [
        { language: "en", text: "First line\nSecond line" },
        { language: "de", text: "Zerbrechlich: Vorsicht, Ägypten" },
      ],
      valueId: null,
    });
    const table = {
      ...base,
      modelType: "SubmodelElementList",
      idShort: "table",
      orderRelevant: true,
      semanticIdListElement: null,
      valueTypeListElement: null,
      typeValueListElement: "SubmodelElementCollection",
      value: [
        {
          ...base,
          modelType: "SubmodelElementCollection",
          idShort: "row",
          value: [multiLanguageProperty("column")],
        },
      ],
    };
    // Foreign media forces the import to rebuild the submodel from its plain form.
    const foreignFile = {
      ...base,
      modelType: "File",
      idShort: "file",
      contentType: "image/png",
      value: "foreign-media-id",
    };
    const submodelElements = [multiLanguageProperty("field"), table, foreignFile];
    const expectedElements = [
      multiLanguageProperty("field"),
      table,
      { ...foreignFile, value: null },
    ];

    beforeEach(() => {
      mockMediaService.findByIds.mockResolvedValue([
        createMockMedia("foreign-media-id", "other-org"),
      ]);
    });

    it("keeps all texts through a passport export/import round trip", async () => {
      const importPassport = async (data: unknown) => {
        const imported = await aasSerializationService.importPassport(
          data,
          orgId,
          async (p, options) => {
            await passportRepository.save(p, options);
          },
        );
        const loaded = await passportRepository.findOneOrFail(imported.id);
        return aasSerializationService.exportPassport(loaded, admin);
      };

      const exported = await importPassport(
        buildExportData({ version: AasExportVersion.v6_0, submodelElements }),
      );
      const reImported = await importPassport(JSON.parse(JSON.stringify(exported)));

      for (const result of [exported, reImported]) {
        expect(result.environment.submodels[0].submodelElements).toMatchObject(expectedElements);
      }
    });

    it("keeps all texts through a template export/import round trip", async () => {
      const importTemplate = async (data: unknown) => {
        const imported = await aasSerializationService.importTemplate(
          data,
          orgId,
          async (t, options) => {
            await templateRepository.save(t, options);
          },
        );
        const loaded = await templateRepository.findOneOrFail(imported.id);
        return aasSerializationService.exportTemplate(loaded, admin);
      };

      const exported = await importTemplate(
        buildExportData({ version: AasExportVersion.v6_0, submodelElements }),
      );
      const reImported = await importTemplate(JSON.parse(JSON.stringify(exported)));

      for (const result of [exported, reImported]) {
        expect(result.environment.submodels[0].submodelElements).toMatchObject(expectedElements);
      }
    });
  });

  describe("EU semantic marking export/import", () => {
    const admin = SubjectAttributes.create({ userRole: UserRole.ADMIN });
    const marking = {
      core: { version: "1.0.0" },
      productGroup: { code: "battery", version: "1.0.0-feb-27" },
      productSubGroup: { code: "evb", version: "1.0.0" },
    };
    const markedData = (euSemantic: unknown, version: AasExportVersionType = "6.0") => ({
      ...buildExportData({ version }),
      euSemantic,
    });

    const documentTypes = [
      {
        type: "template",
        importDocument: (data: unknown, organizationId: string) =>
          aasSerializationService.importTemplate(data, organizationId, async (t, options) => {
            await templateRepository.save(t, options);
          }),
        exportDocument: async (id: string) =>
          aasSerializationService.exportTemplate(await templateRepository.findOneOrFail(id), admin),
        findAll: (organizationId: string) =>
          templateRepository.findAllByOrganizationId(organizationId),
      },
      {
        type: "passport",
        importDocument: (data: unknown, organizationId: string) =>
          aasSerializationService.importPassport(data, organizationId, async (p, options) => {
            await passportRepository.save(p, options);
          }),
        exportDocument: async (id: string) =>
          aasSerializationService.exportPassport(await passportRepository.findOneOrFail(id), admin),
        findAll: (organizationId: string) =>
          passportRepository.findAllByOrganizationId(organizationId),
      },
    ];

    describe.each(documentTypes)("$type", ({ importDocument, exportDocument, findAll }) => {
      it("keeps the marking through import, export and import", async () => {
        const imported = await importDocument(markedData(marking), randomUUID());
        const exported = await exportDocument(imported.id);
        // an exported file is JSON, where dates are strings
        const file = JSON.parse(JSON.stringify(exported));
        const reImported = await importDocument(file, randomUUID());

        expect(imported.euSemantic?.toPlain()).toStrictEqual(marking);
        expect(exported.euSemantic).toStrictEqual(marking);
        expect(reImported.euSemantic?.toPlain()).toStrictEqual(marking);
      });

      it("neither adds nor exports a marking for an unmarked file", async () => {
        const imported = await importDocument(
          buildExportData({ version: AasExportVersion.v6_0 }),
          randomUUID(),
        );

        expect(imported.euSemantic).toBeNull();
        expect(await exportDocument(imported.id)).not.toHaveProperty("euSemantic");
      });

      it("ignores a marking in a file older than version 6.0", async () => {
        const imported = await importDocument(
          markedData(marking, AasExportVersion.v5_0),
          randomUUID(),
        );

        expect(imported.euSemantic).toBeNull();
      });

      it.each([
        [
          "an unknown value",
          { ...marking, productGroup: { code: "batery", version: "1.0.0" } },
          "euSemantic.productGroup.code",
        ],
        ["a misspelled key", { ...marking, productSubgroup: {} }, "productSubgroup"],
        [
          "a sub-group of another product group",
          { ...marking, productGroup: { code: "textile", version: "1.0.0" } },
          'Product sub-group "evb" does not belong to product group "textile"',
        ],
      ])("rejects %s and persists nothing", async (_, euSemantic, message) => {
        const organizationId = randomUUID();

        await expect(importDocument(markedData(euSemantic), organizationId)).rejects.toThrow(
          message,
        );
        expect((await findAll(organizationId)).items).toEqual([]);
      });
    });
  });

  afterAll(async () => {
    await module.close();
  });
});
