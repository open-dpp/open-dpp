import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { getModelToken, MongooseModule } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { EnvModule, EnvService } from "@open-dpp/env";
import { ConflictError, NotFoundError } from "@open-dpp/exception";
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
import { TransactionService } from "../../../database/transaction.service";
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

describe("PermalinkApplicationService official flag on creation", () => {
  let module: TestingModule;
  let service: PermalinkApplicationService;
  let permalinks: PermalinkRepository;
  let passportRepository: PassportRepository;
  let presentationConfigurationRepository: PresentationConfigurationRepository;
  let transactionService: TransactionService;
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
    await module.get<Model<PermalinkDoc>>(getModelToken(PermalinkDoc.name)).syncIndexes();

    service = module.get(PermalinkApplicationService);
    permalinks = module.get(PermalinkRepository);
    passportRepository = module.get(PassportRepository);
    presentationConfigurationRepository = module.get(PresentationConfigurationRepository);
    transactionService = module.get(TransactionService);
    brandingModel = module.get<Model<BrandingDoc>>(getModelToken(BrandingDoc.name), {
      strict: false,
    });
  });

  afterAll(async () => {
    await module.close();
  });

  async function seedPassport() {
    const passport = Passport.create({
      id: randomUUID(),
      organizationId: randomUUID(),
      environment: Environment.create({
        assetAdministrationShells: [],
        submodels: [],
        conceptDescriptions: [],
      }),
    });
    await passportRepository.save(passport);
    return passport;
  }

  async function publish(passport: Passport) {
    await brandingModel.create({ organizationId: passport.organizationId });
    passport.publish();
    await passportRepository.save(passport);
  }

  async function seedConfig(passport: Passport) {
    const config = PresentationConfiguration.createForPassport({
      organizationId: passport.organizationId,
      referenceId: passport.id,
    });
    await presentationConfigurationRepository.save(config);
    return config;
  }

  const createOpenDpp = (passport: Passport, makeOfficial?: boolean) =>
    service.createOpenDppPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
      makeOfficial,
    });

  const createGs1Link = (passport: Passport, makeOfficial?: boolean) =>
    service.createGs1LinkPermalink({
      passportId: passport.id,
      organizationId: passport.organizationId,
      uniqueProductIdentifierId: randomUUID(),
      makeOfficial,
    });

  async function officialIds(passport: Passport) {
    return (await permalinks.findAllByPassportId(passport.id))
      .filter((permalink) => permalink.isOfficial)
      .map((permalink) => permalink.id);
  }

  describe.each([
    ["open-dpp", createOpenDpp],
    ["gs1-link", createGs1Link],
  ])("%s permalink", (_, create) => {
    describe("on a draft", () => {
      it.each([undefined, true, false])(
        "makes the first permalink official when makeOfficial is %s",
        async (makeOfficial) => {
          const passport = await seedPassport();

          const created = await create(passport, makeOfficial);

          expect(created.isOfficial).toBe(true);
          expect(await officialIds(passport)).toEqual([created.id]);
        },
      );

      it.each([undefined, true])(
        "moves the flag to a later permalink when makeOfficial is %s",
        async (makeOfficial) => {
          const passport = await seedPassport();
          await createOpenDpp(passport);

          const created = await create(passport, makeOfficial);

          expect(created.isOfficial).toBe(true);
          expect(await officialIds(passport)).toEqual([created.id]);
        },
      );

      it("keeps the official permalink when makeOfficial is false", async () => {
        const passport = await seedPassport();
        const first = await createOpenDpp(passport);

        const created = await create(passport, false);

        expect(created.isOfficial).toBe(false);
        expect(await officialIds(passport)).toEqual([first.id]);
      });
    });

    describe("on a published passport", () => {
      async function publishedPassportWithOfficialPermalink() {
        const passport = await seedPassport();
        const official = await createOpenDpp(passport);
        await publish(passport);
        return { passport, official };
      }

      it.each([undefined, false])(
        "leaves the official permalink alone when makeOfficial is %s",
        async (makeOfficial) => {
          const { passport, official } = await publishedPassportWithOfficialPermalink();

          const created = await create(passport, makeOfficial);

          expect(created.isOfficial).toBe(false);
          expect(await officialIds(passport)).toEqual([official.id]);
        },
      );

      it("rejects makeOfficial true with a conflict and saves nothing", async () => {
        const { passport } = await publishedPassportWithOfficialPermalink();

        await expect(create(passport, true)).rejects.toThrow(ConflictError);

        expect(await permalinks.findAllByPassportId(passport.id)).toHaveLength(1);
      });

      it("makes the permalink official when the passport has no official one yet", async () => {
        const passport = await seedPassport();
        await publish(passport);

        const created = await create(passport, false);

        expect(created.isOfficial).toBe(true);
      });
    });
  });

  it("freezes a new permalink of a published passport and still keeps its flag", async () => {
    const passport = await seedPassport();
    await publish(passport);

    const created = await createOpenDpp(passport);

    expect(created.publishedUrl).not.toBeNull();
    expect((await permalinks.findOneOrFail(created.id)).isOfficial).toBe(true);
  });

  it("does not move the flag for permalinks created from configurations", async () => {
    const passport = await seedPassport();
    const first = await seedConfig(passport);
    const second = await seedConfig(passport);

    const created = await service.createPermalinksForConfigs(
      [first, second],
      passport.organizationId,
    );

    expect(created.map((permalink) => permalink.isOfficial)).toEqual([true, false]);
    expect(await officialIds(passport)).toEqual([created[0].id]);
  });

  it("does not take the flag from a permalink created by the user", async () => {
    const passport = await seedPassport();
    const official = await createOpenDpp(passport);
    const config = await seedConfig(passport);

    const [created] = await service.createPermalinksForConfigs([config], passport.organizationId);

    expect(created.isOfficial).toBe(false);
    expect(await officialIds(passport)).toEqual([official.id]);
  });

  it("makes the default permalink of a passport official", async () => {
    const passport = await seedPassport();

    const created = await service.ensureDefaultForPassport(passport);

    expect(created.isOfficial).toBe(true);
  });

  it("joins the transaction of the caller and rolls the flag move back with it", async () => {
    const passport = await seedPassport();
    const first = await createOpenDpp(passport);

    await expect(
      transactionService.withTransaction(async (options) => {
        await service.createOpenDppPermalink(
          { passportId: passport.id, organizationId: passport.organizationId },
          options,
        );
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");

    expect(await officialIds(passport)).toEqual([first.id]);
    expect(await permalinks.findAllByPassportId(passport.id)).toHaveLength(1);
  });

  describe("makeOfficial", () => {
    it("refuses a move with a passport that was loaded before a publish committed", async () => {
      const passport = await seedPassport();
      await brandingModel.create({ organizationId: passport.organizationId });
      const first = await createOpenDpp(passport);
      const second = await createOpenDpp(passport, false);
      const staleDraft = (await passportRepository.findOneOrFail(passport.id)) as Passport;
      await service.freezeAllForPassport(passport);

      await expect(service.makeOfficial(staleDraft, second.id)).rejects.toThrow(ConflictError);

      expect(await officialIds(passport)).toEqual([first.id]);
    });

    it("rejects a permalink the passport does not have", async () => {
      const passport = await seedPassport();
      await createOpenDpp(passport);
      const foreign = await createOpenDpp(await seedPassport());

      await expect(service.makeOfficial(passport, foreign.id)).rejects.toThrow(NotFoundError);
    });
  });

  it.each([
    ["gains", 1],
    ["loses", 0],
  ])(
    "keeps the flag move when it commits while the permalink that %s the flag is edited",
    async (_, editedIndex) => {
      const passport = await seedPassport();
      const first = await createOpenDpp(passport);
      const second = await createOpenDpp(passport, false);
      const edited = [first, second][editedIndex];
      const read = permalinks.findOneOrFail.bind(permalinks);
      const spy = vi.spyOn(permalinks, "findOneOrFail").mockImplementationOnce(async (...args) => {
        const stale = await read(...args);
        await service.makeOfficial(passport, second.id);
        return stale;
      });
      const slug = `edited-${randomUUID()}`;

      try {
        await service.updatePermalink(edited.id, { slug });
      } finally {
        spy.mockRestore();
      }

      expect(await officialIds(passport)).toEqual([second.id]);
      expect((await permalinks.findOneOrFail(edited.id)).slug).toBe(slug);
    },
  );

  describe.each([
    ["deletePermalink", createOpenDpp, (p: Permalink) => service.deletePermalink(p.id)],
    [
      "deleteGs1LinkForUpi",
      createGs1Link,
      (p: Permalink) => service.deleteGs1LinkForUpi(p.uniqueProductIdentifierId!),
    ],
  ])("%s", (_, create, remove) => {
    it("moves the flag to the newest remaining permalink when the official one is deleted", async () => {
      const passport = await seedPassport();
      await createOpenDpp(passport);
      const newest = await createOpenDpp(passport, false);
      const official = await create(passport, true);

      await remove(official);

      expect(await officialIds(passport)).toEqual([newest.id]);
      expect(await permalinks.findAllByPassportId(passport.id)).toHaveLength(2);
    });

    it("keeps the official permalink when another one is deleted", async () => {
      const passport = await seedPassport();
      const first = await createOpenDpp(passport);
      const other = await create(passport, false);

      await remove(other);

      expect(await officialIds(passport)).toEqual([first.id]);
    });
  });

  it("keeps the last permalink when the last two are deleted concurrently", async () => {
    const passport = await seedPassport();
    const first = await createOpenDpp(passport);
    const second = await createOpenDpp(passport, false);

    const results = await Promise.allSettled([
      service.deletePermalink(first.id),
      service.deletePermalink(second.id),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await permalinks.findAllByPassportId(passport.id)).toHaveLength(1);
    expect(await officialIds(passport)).toHaveLength(1);
  });

  it("keeps exactly one frozen official permalink when a move races the publish freeze", async () => {
    const passport = await seedPassport();
    await brandingModel.create({ organizationId: passport.organizationId });
    await createOpenDpp(passport);
    const second = await createOpenDpp(passport, false);

    await Promise.allSettled([
      service.makeOfficial(passport, second.id),
      service.freezeAllForPassport(passport),
    ]);

    const all = await permalinks.findAllByPassportId(passport.id);
    const official = all.filter((permalink) => permalink.isOfficial);
    expect(official).toHaveLength(1);
    expect(official[0].publishedUrl).not.toBeNull();
  });

  it("ends with exactly one official permalink when the first ones are created concurrently", async () => {
    const passport = await seedPassport();

    await Promise.all(Array.from({ length: 5 }, () => createOpenDpp(passport)));

    expect(await permalinks.findAllByPassportId(passport.id)).toHaveLength(5);
    expect(await officialIds(passport)).toHaveLength(1);
  });
});
