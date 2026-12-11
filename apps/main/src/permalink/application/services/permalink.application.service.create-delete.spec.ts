import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ConflictException } from "@nestjs/common";
import { ConflictError } from "@open-dpp/exception";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { gs1DataAttributesPlainFactory } from "@open-dpp/testing";
import type { Model } from "mongoose";
import { ActivityHistoryModule } from "../../../activity-history/activity-history.module";
import { AasModule } from "../../../aas/aas.module";
import { Environment } from "../../../aas/domain/environment";
import {
  AssetAdministrationShellDoc,
  AssetAdministrationShellSchema,
} from "../../../aas/infrastructure/schemas/asset-administration-shell.schema";
import { SubmodelDoc, SubmodelSchema } from "../../../aas/infrastructure/schemas/submodel.schema";
import { BrandingDoc } from "../../../branding/infrastructure/branding.schema";
import { generateMongoConfig } from "../../../database/config";
import { DatabaseModule } from "../../../database/database.module";
import { EmailService } from "../../../email/email.service";
import { OrganizationsModule } from "../../../identity/organizations/organizations.module";
import { UsersModule } from "../../../identity/users/users.module";
import { Passport } from "../../../passports/domain/passport";
import { PassportRepository } from "../../../passports/infrastructure/passport.repository";
import { PassportDoc, PassportSchema } from "../../../passports/infrastructure/passport.schema";
import { PresentationConfiguration } from "../../../presentation-configurations/domain/presentation-configuration";
import { PresentationConfigurationRepository } from "../../../presentation-configurations/infrastructure/presentation-configuration.repository";
import { PresentationConfigurationsModule } from "../../../presentation-configurations/presentation-configurations.module";
import {
  UniqueProductIdentifierDoc,
  UniqueProductIdentifierSchema,
} from "../../../unique-product-identifier/infrastructure/unique-product-identifier.schema";
import { Permalink } from "../../domain/permalink";
import { PermalinkRepository } from "../../infrastructure/permalink.repository";
import { PermalinkDoc } from "../../infrastructure/permalink.schema";
import { PermalinkModule } from "../../permalink.module";
import { PermalinkApplicationService } from "./permalink.application.service";

let module: TestingModule;
let service: PermalinkApplicationService;
let permalinkRepository: PermalinkRepository;
let passportRepository: PassportRepository;
let presentationConfigurationRepository: PresentationConfigurationRepository;
let permalinkModel: Model<PermalinkDoc>;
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
      ]),
      ActivityHistoryModule,
      AasModule,
      DatabaseModule,
      UsersModule,
      OrganizationsModule,
      PresentationConfigurationsModule,
      PermalinkModule,
    ],
    providers: [PassportRepository],
  })
    .overrideProvider(EmailService)
    .useValue({ send: vi.fn() })
    .compile();
  await module.init();

  service = module.get(PermalinkApplicationService);
  permalinkRepository = module.get(PermalinkRepository);
  passportRepository = module.get(PassportRepository);
  presentationConfigurationRepository = module.get(PresentationConfigurationRepository);
  permalinkModel = module.get<Model<PermalinkDoc>>(getModelToken(PermalinkDoc.name), {
    strict: false,
  });
  brandingModel = module.get<Model<BrandingDoc>>(getModelToken(BrandingDoc.name), {
    strict: false,
  });
  await permalinkModel.syncIndexes();
});

afterAll(async () => {
  await module.close();
});

async function seedPassport(options?: { published?: boolean }) {
  const passport = Passport.create({
    id: randomUUID(),
    organizationId: randomUUID(),
    environment: Environment.create({
      assetAdministrationShells: [],
      submodels: [],
      conceptDescriptions: [],
    }),
  });
  if (options?.published) {
    passport.publish();
  }
  await passportRepository.save(passport);
  return passport;
}

async function seedConfig(passport: Passport) {
  const config = PresentationConfiguration.createForPassport({
    organizationId: passport.organizationId,
    referenceId: passport.id,
  });
  await presentationConfigurationRepository.save(config);
  return config;
}

describe("PermalinkApplicationService.createOpenDppPermalink", () => {
  async function seedBranding(organizationId: string) {
    await brandingModel.create({ organizationId });
  }

  it("creates a bare permalink (no config, no UPI) bound to the passport", async () => {
    const passport = await seedPassport();

    const created = await service.createOpenDppPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
    });

    expect(created.kind).toBe("open-dpp");
    expect(created.passportId).toBe(passport.id);
    expect(created.presentationConfigurationId).toBeNull();
    expect(created.uniqueProductIdentifierId).toBeNull();

    const persisted = await permalinkRepository.findOneOrFail(created.id);
    expect(persisted.passportId).toBe(passport.id);
    expect(persisted.organizationId).toBe(passport.organizationId);
  });

  it("creates a config-bound permalink", async () => {
    const passport = await seedPassport();
    const config = await seedConfig(passport);

    const created = await service.createOpenDppPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
      presentationConfigurationId: config.id,
    });

    expect(created.presentationConfigurationId).toBe(config.id);
    expect(created.gs1DataAttributes).toBeNull();
  });

  it("creates a UPI-bound permalink", async () => {
    const passport = await seedPassport();
    const upiId = randomUUID();

    const created = await service.createOpenDppPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
      uniqueProductIdentifierId: upiId,
    });

    expect(created.uniqueProductIdentifierId).toBe(upiId);
    expect(created.presentationConfigurationId).toBeNull();
  });

  it("allows multiple permalinks bound to the same UPI (open-dpp kind is not UPI-unique)", async () => {
    const passport = await seedPassport();
    const upiId = randomUUID();

    await service.createOpenDppPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
      uniqueProductIdentifierId: upiId,
    });
    await expect(
      service.createOpenDppPermalink({
        passportId: passport.id,
        organizationId: passport.organizationId,
        uniqueProductIdentifierId: upiId,
      }),
    ).resolves.toBeDefined();
  });

  it("allows multiple permalinks sharing one config", async () => {
    const passport = await seedPassport();
    const config = await seedConfig(passport);

    await service.createOpenDppPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
      presentationConfigurationId: config.id,
    });
    await expect(
      service.createOpenDppPermalink({
        passportId: passport.id,
        organizationId: passport.organizationId,
        presentationConfigurationId: config.id,
      }),
    ).resolves.toBeDefined();
  });

  it("maps a duplicate slug to ConflictException", async () => {
    const passport = await seedPassport();
    const slug = `dup-${randomUUID().slice(0, 8)}`;

    await service.createOpenDppPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
      slug,
    });
    await expect(
      service.createOpenDppPermalink({
        passportId: passport.id,
        organizationId: passport.organizationId,
        slug,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("freezes the new permalink when the passport is already published", async () => {
    const passport = await seedPassport({ published: true });
    await seedBranding(passport.organizationId);

    const created = await service.createOpenDppPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
    });

    expect(created.publishedUrl).not.toBeNull();
    expect(created.publishedUrl).toMatch(/^https?:\/\//);
  });
});

describe("PermalinkApplicationService.createPermalinksForConfigs", () => {
  it("creates one permalink per config, stamped with passportId and organizationId", async () => {
    const passport = await seedPassport();
    const config1 = await seedConfig(passport);
    const config2 = await seedConfig(passport);

    const created = await service.createPermalinksForConfigs(
      [config1, config2],
      passport.organizationId,
    );

    expect(created).toHaveLength(2);
    for (const permalink of created) {
      expect(permalink.passportId).toBe(passport.id);
      expect(permalink.organizationId).toBe(passport.organizationId);
      expect(permalink.kind).toBe("open-dpp");
    }
    expect(created.map((p) => p.presentationConfigurationId).sort()).toEqual(
      [config1.id, config2.id].sort(),
    );
  });

  it("returns the existing permalink instead of creating a second one for the same config", async () => {
    const passport = await seedPassport();
    const config = await seedConfig(passport);

    const [first] = await service.createPermalinksForConfigs([config], passport.organizationId);
    const [second] = await service.createPermalinksForConfigs([config], passport.organizationId);

    expect(second.id).toBe(first.id);
  });
});

describe("PermalinkApplicationService.createGs1LinkPermalink", () => {
  it("(a) creates a gs1-link permalink with upiId, passportId, optional fields", async () => {
    const upiUuid = randomUUID();
    const passportId = randomUUID();
    const gs1DataAttributes = gs1DataAttributesPlainFactory.build();

    const created = await service.createGs1LinkPermalink({
      passportId,
      uniqueProductIdentifierId: upiUuid,
      gs1DataAttributes,
      organizationId: randomUUID(),
    });

    expect(created.uniqueProductIdentifierId).toBe(upiUuid);
    expect(created.passportId).toBe(passportId);
    expect(created.presentationConfigurationId).toBeNull();
    expect(created.gs1DataAttributes).toEqual(gs1DataAttributes);

    const persisted = await permalinkRepository.findOneOrFail(created.id);
    expect(persisted.uniqueProductIdentifierId).toBe(upiUuid);
    expect(persisted.passportId).toBe(passportId);
    expect(persisted.presentationConfigurationId).toBeNull();
    expect(persisted.gs1DataAttributes).toEqual(gs1DataAttributes);
  });

  it("(a) optional fields default to null when omitted", async () => {
    const upiUuid = randomUUID();

    const created = await service.createGs1LinkPermalink({
      passportId: randomUUID(),
      uniqueProductIdentifierId: upiUuid,
      organizationId: randomUUID(),
    });

    expect(created.uniqueProductIdentifierId).toBe(upiUuid);
    expect(created.presentationConfigurationId).toBeNull();
    expect(created.gs1DataAttributes).toBeNull();
  });

  it("(a) accepts optional presentationConfigurationId", async () => {
    const upiUuid = randomUUID();
    const configId = randomUUID();

    const created = await service.createGs1LinkPermalink({
      passportId: randomUUID(),
      uniqueProductIdentifierId: upiUuid,
      presentationConfigurationId: configId,
      organizationId: randomUUID(),
    });

    expect(created.uniqueProductIdentifierId).toBe(upiUuid);
    expect(created.presentationConfigurationId).toBe(configId);
  });

  it("(b) a second gs1-link permalink for the same UPI throws ConflictException", async () => {
    const upiUuid = randomUUID();

    await service.createGs1LinkPermalink({
      passportId: randomUUID(),
      uniqueProductIdentifierId: upiUuid,
      organizationId: randomUUID(),
    });

    await expect(
      service.createGs1LinkPermalink({
        passportId: randomUUID(),
        uniqueProductIdentifierId: upiUuid,
        organizationId: randomUUID(),
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("(c) invalid gs1DataAttributes AI key surfaces as ValueError", async () => {
    const upiUuid = randomUUID();

    const { ValueError } = await import("@open-dpp/exception");
    await expect(
      service.createGs1LinkPermalink({
        passportId: randomUUID(),
        uniqueProductIdentifierId: upiUuid,
        gs1DataAttributes: { "9999": "invalid-key" } as any,
        organizationId: randomUUID(),
      }),
    ).rejects.toThrow(ValueError);
  });

  it("(e) persists the caller's organizationId", async () => {
    const organizationId = randomUUID();

    const created = await service.createGs1LinkPermalink({
      passportId: randomUUID(),
      uniqueProductIdentifierId: randomUUID(),
      organizationId,
    });

    const persisted = await permalinkRepository.findOneOrFail(created.id);
    expect(persisted.organizationId).toBe(organizationId);
  });

  it("(f) a duplicate-key on a different index is rethrown, not misreported as UPI conflict", async () => {
    await permalinkModel.collection.deleteMany({});
    await permalinkModel.collection.createIndex(
      { presentationConfigurationId: 1 },
      { unique: true, name: "presentationConfigurationId_1" },
    );
    await service.createGs1LinkPermalink({
      passportId: randomUUID(),
      uniqueProductIdentifierId: randomUUID(),
      organizationId: randomUUID(),
    });

    try {
      let thrown: unknown;
      try {
        await service.createGs1LinkPermalink({
          passportId: randomUUID(),
          uniqueProductIdentifierId: randomUUID(),
          organizationId: randomUUID(),
        });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeDefined();
      expect(thrown).not.toBeInstanceOf(ConflictException);
    } finally {
      await permalinkModel.syncIndexes();
    }
  });
});

describe("PermalinkApplicationService.deleteGs1LinkForUpi", () => {
  it("deletes the unpublished gs1-link permalink referencing the UPI", async () => {
    const upiUuid = randomUUID();
    const passportId = randomUUID();
    await permalinkRepository.save(Permalink.create({ passportId }).withOfficial());
    const created = await service.createGs1LinkPermalink({
      passportId,
      uniqueProductIdentifierId: upiUuid,
      organizationId: randomUUID(),
    });

    await service.deleteGs1LinkForUpi(upiUuid);

    expect(await permalinkRepository.findOne(created.id)).toBeUndefined();
  });

  it("refuses to delete the passport's last permalink", async () => {
    const upiUuid = randomUUID();
    const created = await service.createGs1LinkPermalink({
      passportId: randomUUID(),
      uniqueProductIdentifierId: upiUuid,
      organizationId: randomUUID(),
    });

    await expect(service.deleteGs1LinkForUpi(upiUuid)).rejects.toThrow(ConflictError);

    expect(await permalinkRepository.findOne(created.id)).toBeDefined();
  });

  it("is a no-op when the UPI has no gs1-link permalink", async () => {
    await expect(service.deleteGs1LinkForUpi(randomUUID())).resolves.toBeUndefined();
  });

  it("throws ConflictError when the gs1-link permalink is published (frozen)", async () => {
    const upiUuid = randomUUID();
    const created = await service.createGs1LinkPermalink({
      passportId: randomUUID(),
      uniqueProductIdentifierId: upiUuid,
      organizationId: randomUUID(),
    });
    await permalinkRepository.save(created.withPublishedUrl("https://frozen.example.com/x"));

    await expect(service.deleteGs1LinkForUpi(upiUuid)).rejects.toThrow(ConflictError);
  });
});

describe("PermalinkApplicationService.deletePermalink", () => {
  async function seedPermalink(options?: { publishedUrl?: string; passportId?: string }) {
    let permalink = Permalink.create({
      passportId: options?.passportId ?? randomUUID(),
      presentationConfigurationId: randomUUID(),
    });
    if (options?.publishedUrl) {
      permalink = permalink.withPublishedUrl(options.publishedUrl);
    }
    await permalinkRepository.save(permalink);
    return permalink;
  }

  it("rejects deletion of a published permalink (publishedUrl set)", async () => {
    const permalink = await seedPermalink({ publishedUrl: "https://example.com/p/foo" });

    await expect(service.deletePermalink(permalink.id)).rejects.toThrow(ConflictError);

    expect(await permalinkRepository.findOne(permalink.id)).toBeDefined();
  });

  it("refuses to delete a passport's last permalink", async () => {
    const permalink = await seedPermalink();

    await expect(service.deletePermalink(permalink.id)).rejects.toThrow(ConflictError);

    expect(await permalinkRepository.findOne(permalink.id)).toBeDefined();
  });

  it("deletes an unpublished gs1-link permalink", async () => {
    const { passportId } = await seedPermalink();
    const gs1Link = Permalink.create({
      kind: "gs1-link" as const,
      passportId,
      uniqueProductIdentifierId: randomUUID(),
      presentationConfigurationId: null,
    });
    await permalinkRepository.save(gs1Link);

    await service.deletePermalink(gs1Link.id);

    expect(await permalinkRepository.findOne(gs1Link.id)).toBeUndefined();
  });

  it("rejects deletion of a published gs1-link permalink", async () => {
    let gs1Link = Permalink.create({
      kind: "gs1-link" as const,
      passportId: randomUUID(),
      uniqueProductIdentifierId: randomUUID(),
      presentationConfigurationId: null,
    });
    gs1Link = gs1Link.withPublishedUrl("https://id.example.com/gs1/v1/01/04006381333931");
    await permalinkRepository.save(gs1Link);

    await expect(service.deletePermalink(gs1Link.id)).rejects.toThrow(ConflictError);

    expect(await permalinkRepository.findOne(gs1Link.id)).toBeDefined();
  });
});
