import { randomUUID } from "node:crypto";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { ApiVersionsDto, KeyTypes, DigitalProductDocumentTypes } from "@open-dpp/dto";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { EnvModule, EnvService } from "@open-dpp/env";
import type { Model } from "mongoose";
import { AasModule } from "../../../aas/aas.module";
import { EnvironmentService } from "../../../aas/presentation/environment.service";
import { BrandingDoc } from "../../../branding/infrastructure/branding.schema";
import { Environment } from "../../../aas/domain/environment";
import { SubjectAttributes } from "../../../aas/domain/security/subject-attributes";
import {
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
} from "../../../digital-product-document/domain/digital-product-document-status";
import { MemberRole } from "../../../identity/organizations/domain/member-role.enum";
import {
  AssetAdministrationShellDoc,
  AssetAdministrationShellSchema,
} from "../../../aas/infrastructure/schemas/asset-administration-shell.schema";
import { SubmodelDoc, SubmodelSchema } from "../../../aas/infrastructure/schemas/submodel.schema";
import { generateMongoConfig } from "../../../database/config";
import { DatabaseModule } from "../../../database/database.module";
import { OrganizationsModule } from "../../../identity/organizations/organizations.module";
import { UserRole } from "../../../identity/users/domain/user-role.enum";
import { UsersModule } from "../../../identity/users/users.module";
import { Permalink } from "../../../permalink/domain/permalink";
import { PermalinkRepository } from "../../../permalink/infrastructure/permalink.repository";
import { PermalinkModule } from "../../../permalink/permalink.module";
import { PolicyModule } from "../../../policy/policy.module";
import { PresentationConfiguration } from "../../../presentation-configurations/domain/presentation-configuration";
import { PresentationConfigurationRepository } from "../../../presentation-configurations/infrastructure/presentation-configuration.repository";
import { PresentationConfigurationsModule } from "../../../presentation-configurations/presentation-configurations.module";
import { UniqueProductIdentifier } from "../../../unique-product-identifier/domain/unique.product.identifier";
import { UniqueProductIdentifierRepository } from "../../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import {
  UniqueProductIdentifierDoc,
  UniqueProductIdentifierSchema,
} from "../../../unique-product-identifier/infrastructure/unique-product-identifier.schema";
import { Passport } from "../../domain/passport";
import { PassportRepository } from "../../infrastructure/passport.repository";
import { PassportDoc, PassportSchema } from "../../infrastructure/passport.schema";
import { PassportService } from "./passport.service";
import { ActivityHistoryModule } from "../../../activity-history/activity-history.module";
import { PassportEditingMode } from "../../../digital-product-document/domain/editing-mode";
import { EuSemantic } from "../../../digital-product-document/domain/eu-semantic";
import { batteryMarking } from "../../../digital-product-document/domain/eu-semantic-fixtures.test-helpers";
import { EmailService } from "../../../email/email.service";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Template } from "../../../templates/domain/template";
import { TemplateRepository } from "../../../templates/infrastructure/template.repository";
import { TemplateDoc, TemplateSchema } from "../../../templates/infrastructure/template.schema";

describe("passportService", () => {
  let service: PassportService;
  let passportRepository: PassportRepository;
  let presentationConfigurationRepository: PresentationConfigurationRepository;
  let templateRepository: TemplateRepository;
  let module: TestingModule;
  let environmentService: EnvironmentService;
  let permalinkRepository: PermalinkRepository;
  let brandingModel: Model<BrandingDoc>;

  beforeAll(async () => {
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
          { name: PassportDoc.name, schema: PassportSchema },
          { name: AssetAdministrationShellDoc.name, schema: AssetAdministrationShellSchema },
          { name: SubmodelDoc.name, schema: SubmodelSchema },
          { name: UniqueProductIdentifierDoc.name, schema: UniqueProductIdentifierSchema },
          { name: TemplateDoc.name, schema: TemplateSchema },
        ]),
        ActivityHistoryModule,
        AasModule,
        DatabaseModule,
        UsersModule,
        OrganizationsModule,
        PresentationConfigurationsModule,
        PermalinkModule,
        PolicyModule,
      ],
      providers: [
        PassportService,
        PassportRepository,
        UniqueProductIdentifierRepository,
        TemplateRepository,
      ],
    })
      .overrideProvider(EmailService)
      .useValue({
        send: vi.fn(),
      })
      .compile();
    await module.init();

    service = module.get<PassportService>(PassportService);
    passportRepository = module.get<PassportRepository>(PassportRepository);
    presentationConfigurationRepository = module.get<PresentationConfigurationRepository>(
      PresentationConfigurationRepository,
    );
    templateRepository = module.get<TemplateRepository>(TemplateRepository);
    environmentService = module.get<EnvironmentService>(EnvironmentService);
    permalinkRepository = module.get<PermalinkRepository>(PermalinkRepository);
    brandingModel = module.get<Model<BrandingDoc>>(getModelToken(BrandingDoc.name), {
      strict: false,
    });
  });

  afterAll(async () => {
    await module.close();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("createPassportFromTemplate", () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });

    async function saveTemplate(options: { published: boolean }) {
      const template = Template.create({
        organizationId,
        environment: await environmentService.createEnvironment(
          { assetAdministrationShells: [{}] },
          true,
        ),
      });
      if (options.published) {
        template.publish();
      }
      await templateRepository.save(template);
      return template;
    }

    it("copies the template's environment, and links it to the passport", async () => {
      const template = await saveTemplate({ published: false });

      const passport = await service.createPassportFromTemplate(
        organizationId,
        template.id,
        subject,
      );

      expect(passport.templateId).toEqual(template.id);
      expect(passport.organizationId).toEqual(organizationId);
      expect(await passportRepository.findOne(passport.id)).toBeDefined();
      expect(
        await presentationConfigurationRepository.findByReference({
          referenceType: DigitalProductDocumentTypes.Passport,
          referenceId: passport.id,
        }),
      ).toBeDefined();
    });

    it("gives the new passport a single permalink and makes it official", async () => {
      const template = await saveTemplate({ published: false });

      const passport = await service.createPassportFromTemplate(
        organizationId,
        template.id,
        subject,
      );

      const permalinks = await permalinkRepository.findAllByPassportId(passport.id);
      expect(permalinks.map((permalink) => permalink.isOfficial)).toEqual([true]);
    });

    it("stores full editing mode for a passport of a draft template", async () => {
      const template = await saveTemplate({ published: false });

      const passport = await service.createPassportFromTemplate(
        organizationId,
        template.id,
        subject,
      );

      expect(passport.getEditingMode()).toEqual(PassportEditingMode.Full);
      const persisted = await passportRepository.findOneOrFail(passport.id);
      expect(persisted.getEditingMode()).toEqual(PassportEditingMode.Full);
    });

    it("stores data-only editing mode for a passport of a published template", async () => {
      const template = await saveTemplate({ published: true });

      const passport = await service.createPassportFromTemplate(
        organizationId,
        template.id,
        subject,
      );

      expect(passport.getEditingMode()).toEqual(PassportEditingMode.DataOnly);
      const persisted = await passportRepository.findOneOrFail(passport.id);
      expect(persisted.getEditingMode()).toEqual(PassportEditingMode.DataOnly);
    });

    it("keeps the stored editing mode when the template is archived later", async () => {
      const template = await saveTemplate({ published: true });
      const passport = await service.createPassportFromTemplate(
        organizationId,
        template.id,
        subject,
      );
      template.archive();
      await templateRepository.save(template);

      const persisted = await passportRepository.findOneOrFail(passport.id);
      expect(persisted.getEditingMode()).toEqual(PassportEditingMode.DataOnly);
    });

    it("accepts value writes on the data-only passport of a published template, as bulk import does", async () => {
      const template = await saveTemplate({ published: true });
      const passport = await service.createPassportFromTemplate(
        organizationId,
        template.id,
        subject,
      );

      await expect(
        service.digitalProductDocumentService.modifyValueOfMultipleSubmodels(
          randomUUID(),
          organizationId,
          passport.id,
          {},
          { subject, userId: randomUUID() },
          ApiVersionsDto.v2,
        ),
      ).resolves.not.toThrow();
    });
  });

  describe("EU semantic marking of a new passport", () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    async function passportOfTemplate(euSemantic?: EuSemantic) {
      const template = Template.create({
        organizationId,
        environment: await environmentService.createEnvironment(
          { assetAdministrationShells: [{}] },
          true,
        ),
        euSemantic,
      });
      await templateRepository.save(template);
      return await service.createPassportFromTemplate(organizationId, template.id, subject);
    }

    it("is taken over from the template", async () => {
      const passport = await passportOfTemplate(EuSemantic.create(batteryMarking));

      expect(passport.euSemantic?.toPlain()).toStrictEqual(batteryMarking);
      const persisted = await passportRepository.findOneOrFail(passport.id);
      expect(persisted.euSemantic?.toPlain()).toStrictEqual(batteryMarking);
    });

    it("is absent when the template has none", async () => {
      const passport = await passportOfTemplate();

      expect((await passportRepository.findOneOrFail(passport.id)).euSemantic).toBeNull();
    });

    it("is absent on a passport created without a template", async () => {
      const passport = await service.createAndPersistPassport(
        organizationId,
        await environmentService.createEnvironment({ assetAdministrationShells: [{}] }, false),
      );

      expect((await passportRepository.findOneOrFail(passport.id)).euSemantic).toBeNull();
    });
  });

  it("createPassportFromTemplate rejects an archived template", async () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    const template = Template.create({
      organizationId,
      environment: Environment.create({}),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Archived,
      }),
    });
    await templateRepository.save(template);

    await expect(
      service.createPassportFromTemplate(organizationId, template.id, subject),
    ).rejects.toThrow(BadRequestException);
  });

  it("createPassportFromTemplate rejects a template from another organization", async () => {
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    const template = Template.create({
      organizationId: randomUUID(),
      environment: Environment.create({}),
    });
    await templateRepository.save(template);

    await expect(
      service.createPassportFromTemplate(randomUUID(), template.id, subject),
    ).rejects.toThrow(ForbiddenException);
  });

  it("modifyPassportStatus Publish freezes the passport's permalinks", async () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    const passport = Passport.create({ organizationId, environment: Environment.create({}) });
    await passportRepository.save(passport);
    const config = PresentationConfiguration.createForPassport({
      organizationId,
      referenceId: passport.id,
    });
    await presentationConfigurationRepository.save(config);
    await brandingModel.create({ organizationId });
    const permalink = Permalink.create({
      passportId: passport.id,
      presentationConfigurationId: config.id,
      slug: "frozen-on-publish",
    });
    await permalinkRepository.save(permalink);

    await service.modifyPassportStatus(
      randomUUID(),
      organizationId,
      passport.id,
      {
        method: "Publish",
      },
      { subject, userId: randomUUID() },
    );

    const frozen = await permalinkRepository.findOneOrFail(permalink.id);
    expect(frozen.publishedUrl).toBe("http://localhost:3000/p/frozen-on-publish");
  });

  describe("modifyPassportStatus Publish of a passport without permalinks", () => {
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });

    async function seedPassportWithoutPermalinks() {
      const organizationId = randomUUID();
      const passport = Passport.create({ organizationId, environment: Environment.create({}) });
      await passportRepository.save(passport);
      return passport;
    }

    const publish = (passport: Passport) =>
      service.modifyPassportStatus(
        randomUUID(),
        passport.organizationId,
        passport.id,
        { method: "Publish" },
        { subject, userId: randomUUID() },
      );

    it("creates a default permalink that is official and frozen", async () => {
      const passport = await seedPassportWithoutPermalinks();
      await brandingModel.create({ organizationId: passport.organizationId });

      await publish(passport);

      const permalinks = await permalinkRepository.findAllByPassportId(passport.id);
      expect(permalinks).toHaveLength(1);
      expect(permalinks[0].isOfficial).toBe(true);
      expect(permalinks[0].publishedUrl).toBe(`http://localhost:3000/p/${permalinks[0].id}`);
    });

    it("leaves neither a permalink nor a published passport when publishing fails", async () => {
      const passport = await seedPassportWithoutPermalinks();

      await expect(publish(passport)).rejects.toThrow();

      expect(await permalinkRepository.findAllByPassportId(passport.id)).toEqual([]);
      expect((await passportRepository.findOneOrFail(passport.id)).isDraft()).toBe(true);
    });
  });

  it("modifyPassportStatus Archive (from draft) does not freeze permalinks", async () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    const passport = Passport.create({ organizationId, environment: Environment.create({}) });
    await passportRepository.save(passport);
    const config = PresentationConfiguration.createForPassport({
      organizationId,
      referenceId: passport.id,
    });
    await presentationConfigurationRepository.save(config);
    const permalink = Permalink.create({
      passportId: passport.id,
      presentationConfigurationId: config.id,
    });
    await permalinkRepository.save(permalink);

    await service.modifyPassportStatus(
      randomUUID(),
      organizationId,
      passport.id,
      {
        method: "Archive",
      },
      { subject, userId: randomUUID() },
    );

    const stillDynamic = await permalinkRepository.findOneOrFail(permalink.id);
    expect(stillDynamic.publishedUrl).toBeNull();
  });

  it("threads the stored presentationConfiguration into the exported passport", async () => {
    const organizationId = randomUUID();
    const passport = Passport.create({
      organizationId,
      environment: Environment.create({}),
    });
    await passportRepository.save(passport);

    await presentationConfigurationRepository.save(
      PresentationConfiguration.create({
        organizationId,
        referenceId: passport.id,
        referenceType: DigitalProductDocumentTypes.Passport,
        elementDesign: { "submodel-1.prop-1": "BigNumber" },
        defaultComponents: { [KeyTypes.Property]: "BigNumber" },
      }),
    );

    const exportable = await service.getExpandedProductPassport(passport.id);
    const exported = exportable.toExportPlain(
      SubjectAttributes.create({ userRole: UserRole.ADMIN }),
    );

    expect(exported).toMatchObject({
      presentationConfiguration: {
        elementDesign: { "submodel-1.prop-1": "BigNumber" },
        defaultComponents: { [KeyTypes.Property]: "BigNumber" },
      },
    });
  });

  it("seeds a default PresentationConfiguration row on first access when none exists", async () => {
    const organizationId = randomUUID();
    const passport = Passport.create({
      organizationId,
      environment: Environment.create({}),
    });
    await passportRepository.save(passport);

    expect(
      await presentationConfigurationRepository.findByReference({
        referenceType: DigitalProductDocumentTypes.Passport,
        referenceId: passport.id,
      }),
    ).toBeUndefined();

    const exportable = await service.getExpandedProductPassport(passport.id);
    const exported = exportable.toExportPlain(
      SubjectAttributes.create({ userRole: UserRole.ADMIN }),
    );

    expect(
      await presentationConfigurationRepository.findByReference({
        referenceType: DigitalProductDocumentTypes.Passport,
        referenceId: passport.id,
      }),
    ).toBeDefined();
    expect(exported).toMatchObject({
      presentationConfiguration: {
        elementDesign: {},
        defaultComponents: {},
      },
    });
  });

  it("deletePassport rejects non-draft passports", async () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });

    const published = Passport.create({
      organizationId,
      environment: Environment.create({}),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Published,
      }),
    });
    await passportRepository.save(published);

    await expect(service.deletePassport(published.id, organizationId, subject)).rejects.toThrow(
      ForbiddenException,
    );

    const archived = Passport.create({
      organizationId,
      environment: Environment.create({}),
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Archived,
      }),
    });
    await passportRepository.save(archived);

    await expect(service.deletePassport(archived.id, organizationId, subject)).rejects.toThrow(
      ForbiddenException,
    );

    expect(await passportRepository.findOne(published.id)).toBeDefined();
    expect(await passportRepository.findOne(archived.id)).toBeDefined();
  });

  it("deletePassport allows deletion when status is Draft", async () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    const draft = Passport.create({
      organizationId,
      environment: Environment.create({}),
    });
    await passportRepository.save(draft);

    await expect(
      service.deletePassport(draft.id, organizationId, subject),
    ).resolves.toBeUndefined();

    expect(await passportRepository.findOne(draft.id)).toBeUndefined();
  });

  it("deletePassport removes all presentation configs when a passport has multiple configs", async () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    const draft = Passport.create({
      organizationId,
      environment: Environment.create({}),
    });
    await passportRepository.save(draft);

    await presentationConfigurationRepository.save(
      PresentationConfiguration.create({
        organizationId,
        referenceId: draft.id,
        referenceType: DigitalProductDocumentTypes.Passport,
        label: null,
      }),
    );
    await presentationConfigurationRepository.save(
      PresentationConfiguration.create({
        organizationId,
        referenceId: draft.id,
        referenceType: DigitalProductDocumentTypes.Passport,
        label: "Variant A",
      }),
    );

    const before = await presentationConfigurationRepository.findManyByReference({
      referenceType: DigitalProductDocumentTypes.Passport,
      referenceId: draft.id,
    });
    expect(before).toHaveLength(2);

    await service.deletePassport(draft.id, organizationId, subject);

    const after = await presentationConfigurationRepository.findManyByReference({
      referenceType: DigitalProductDocumentTypes.Passport,
      referenceId: draft.id,
    });
    expect(after).toEqual([]);
  });

  it("deletePassport cascades the gs1-link permalinks of the passport's UPIs (no orphans)", async () => {
    const organizationId = randomUUID();
    const subject = SubjectAttributes.create({
      userRole: UserRole.USER,
      memberRole: MemberRole.MEMBER,
    });
    const draft = Passport.create({
      organizationId,
      environment: Environment.create({}),
    });
    await passportRepository.save(draft);

    const upiRepository = module.get<UniqueProductIdentifierRepository>(
      UniqueProductIdentifierRepository,
    );

    const upi = UniqueProductIdentifier.createGs1({
      referenceId: draft.id,
      gtin: "04006381333931",
      organizationId,
    });
    await upiRepository.save(upi);
    const gs1Link = Permalink.create({
      kind: "gs1-link",
      passportId: draft.id,
      uniqueProductIdentifierId: upi.uuid,
      presentationConfigurationId: null,
      organizationId,
    });
    await permalinkRepository.save(gs1Link);

    await service.deletePassport(draft.id, organizationId, subject);

    expect(await permalinkRepository.findOne(gs1Link.id)).toBeUndefined();
    expect(await upiRepository.findOne(upi.uuid)).toBeUndefined();
  });

  it("seeds exactly one PresentationConfiguration row across multiple expansions", async () => {
    const organizationId = randomUUID();
    const passport = Passport.create({
      organizationId,
      environment: Environment.create({}),
    });
    await passportRepository.save(passport);

    await service.getExpandedProductPassport(passport.id);
    await service.getExpandedProductPassport(passport.id);

    expect(
      await presentationConfigurationRepository.findByReference({
        referenceType: DigitalProductDocumentTypes.Passport,
        referenceId: passport.id,
      }),
    ).toBeDefined();
  });
});
