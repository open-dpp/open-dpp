import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getModelToken } from "@nestjs/mongoose";
import { LatestApiVersionWithPrefixDto, DigitalProductDocumentTypes } from "@open-dpp/dto";
import type { Model } from "mongoose";
import request from "supertest";
import { Environment } from "../../aas/domain/environment";
import { SubjectAttributes } from "../../aas/domain/security/subject-attributes";
import {
  ConceptDescriptionDoc,
  ConceptDescriptionSchema,
} from "../../aas/infrastructure/schemas/concept-description.schema";
import { createAasTestContext } from "../../aas/presentation/aas.test.context";

import { BrandingRepository } from "../../branding/infrastructure/branding.repository";
import { BrandingDoc, BrandingSchema } from "../../branding/infrastructure/branding.schema";
import { DatabaseModule } from "../../database/database.module";
import {
  DigitalProductDocumentStatus,
  DigitalProductDocumentStatusChange,
} from "../../digital-product-document/domain/digital-product-document-status";
import { ORGANIZATION_ID_HEADER } from "../../identity/auth/presentation/decorators/organization-id.decorator";
import { MemberRole } from "../../identity/organizations/domain/member-role.enum";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { Passport } from "../../passports/domain/passport";
import { PassportRepository } from "../../passports/infrastructure/passport.repository";
import { PassportDoc, PassportSchema } from "../../passports/infrastructure/passport.schema";
import { PresentationConfiguration } from "../../presentation-configurations/domain/presentation-configuration";
import { PresentationConfigurationRepository } from "../../presentation-configurations/infrastructure/presentation-configuration.repository";
import {
  PresentationConfigurationDoc,
  PresentationConfigurationSchema,
} from "../../presentation-configurations/infrastructure/presentation-configuration.schema";
import { PresentationConfigurationsModule } from "../../presentation-configurations/presentation-configurations.module";
import { Permalink } from "../domain/permalink";
import { PermalinkRepository } from "../infrastructure/permalink.repository";
import { PermalinkDoc, PermalinkSchema } from "../infrastructure/permalink.schema";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
import { PermalinkModule } from "../permalink.module";
import { PermalinkApplicationService } from "../application/services/permalink.application.service";
import { UniqueProductIdentifier } from "../../unique-product-identifier/domain/unique.product.identifier";
import { UniqueProductIdentifierRepository } from "../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import {
  UniqueProductIdentifierDoc,
  UniqueProductIdentifierSchema,
} from "../../unique-product-identifier/infrastructure/unique-product-identifier.schema";
import { UniqueProductIdentifierModule } from "../../unique-product-identifier/unique.product.identifier.module";

describe("PermalinkController", () => {
  const basePathV1 = "/v1/p";
  const basePathV2 = "/v2/p";

  const ctx = createAasTestContext(
    basePathV1,
    basePathV2,
    {
      imports: [
        DatabaseModule,
        PermalinkModule,
        PresentationConfigurationsModule,
        InstanceSettingsModule,
        UniqueProductIdentifierModule,
      ],
      providers: [
        PermalinkRepository,
        PermalinkApplicationService,
        PassportRepository,
        BrandingRepository,
        PresentationConfigurationRepository,
        UniqueProductIdentifierRepository,
      ],
    },
    [
      { name: PassportDoc.name, schema: PassportSchema },
      { name: BrandingDoc.name, schema: BrandingSchema },
      { name: PermalinkDoc.name, schema: PermalinkSchema },
      { name: PresentationConfigurationDoc.name, schema: PresentationConfigurationSchema },
      { name: ConceptDescriptionDoc.name, schema: ConceptDescriptionSchema },
      { name: UniqueProductIdentifierDoc.name, schema: UniqueProductIdentifierSchema },
    ],
    PermalinkRepository,
    SubjectAttributes.create({ userRole: UserRole.USER, memberRole: MemberRole.OWNER }),
  );

  async function createPassportWithPermalink(
    options: { slug?: string | null; published?: boolean; organizationId?: string } = {},
  ): Promise<any> {
    const { aas, submodels } = ctx.getAasObjects();

    const environment = Environment.create({
      assetAdministrationShells: [aas.id],
      submodels: submodels.map((s) => s.id),
      conceptDescriptions: [],
    });

    const organizationId = options.organizationId ?? randomUUID();
    const lastStatusChange =
      options.published === false
        ? DigitalProductDocumentStatusChange.create({})
        : DigitalProductDocumentStatusChange.create({
            previousStatus: DigitalProductDocumentStatus.Draft,
            currentStatus: DigitalProductDocumentStatus.Published,
          });
    const passport = Passport.create({
      id: randomUUID(),
      organizationId,
      environment,
      lastStatusChange,
    });

    const config = PresentationConfiguration.createForPassport({
      organizationId,
      referenceId: passport.id,
    });

    const permalink = Permalink.create({
      passportId: passport.id,
      presentationConfigurationId: config.id,
      slug: options.slug ?? null,
    });

    await ctx.getModuleRef().get(PassportRepository).save(passport);
    await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
    await ctx.getRepositories().dppIdentifiableRepository.save(permalink);

    return {
      id: permalink.id,
      permalink,
      passport,
      config,
      getOrganizationId: () => passport.organizationId,
      getEnvironment: () => environment,
      toPlain: () => ({ id: permalink.id }),
    };
  }

  // The read endpoints resolve the caller against the organization that owns the passport.
  const createPassportOfOrganization = (organizationId?: string) =>
    createPassportWithPermalink({ organizationId });

  it(`/GET bundle from permalink by UUID`, async () => {
    const { userCookie } = await ctx
      .globals()
      .betterAuthHelper.getUserWithCookie(ctx.globals().userId);

    const fixture = await createPassportWithPermalink();

    const response = await request(ctx.globals().app.getHttpServer())
      .get(`/${LatestApiVersionWithPrefixDto}/p/${fixture.id}`)
      .set("Cookie", userCookie);

    expect(response.status).toEqual(200);
    expect(response.body.passport.id).toEqual(fixture.passport.id);
    expect(response.body.branding).toBeDefined();
    expect(response.body.presentationConfiguration.id).toEqual(fixture.config.id);
  });

  it(`/GET bundle from permalink by slug`, async () => {
    const slug = `slug-${randomUUID().slice(0, 8)}`;
    const fixture = await createPassportWithPermalink({ slug });

    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p/${slug}`,
    );

    expect(response.status).toEqual(200);
    expect(response.body.passport.id).toEqual(fixture.passport.id);
  });

  it(`/GET returns 404 for unknown permalink id`, async () => {
    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p/${randomUUID()}`,
    );

    expect(response.status).toEqual(404);
  });

  it(`/GET returns 404 for unknown slug`, async () => {
    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p/nonexistent-slug`,
    );

    expect(response.status).toEqual(404);
  });

  it(`/GET permalink by passport id`, async () => {
    const fixture = await createPassportWithPermalink();

    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p?passportId=${fixture.passport.id}`,
    );

    expect(response.status).toEqual(200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body.length).toEqual(1);
    expect(response.body[0].id).toEqual(fixture.id);
  });

  it(`/GET permalink by passport id returns empty array when missing`, async () => {
    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p?passportId=${randomUUID()}`,
    );

    expect(response.status).toEqual(200);
    expect(response.body).toEqual([]);
  });

  it(`/GET by passport id stays consistent for a non-member of a draft passport that has permalinks`, async () => {
    const fixture = await createPassportWithPermalink({ published: false });

    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p?passportId=${fixture.passport.id}`,
    );

    expect(response.status).toEqual(200);
    expect(response.body).toEqual([]);
  });

  describe("GET /${LatestApiVersion}/p?passportId=... — NoSQL injection hardening", () => {
    it.each([
      ["passportId[$gt]=", "$gt operator object"],
      ["passportId[$ne]=", "$ne operator object"],
      ["passportId[$regex]=.*", "$regex operator object"],
      ["passportId=not-a-uuid", "non-UUID string"],
      ["", "missing passportId"],
    ])("rejects %s with 400 (%s)", async (queryString) => {
      const response = await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p${queryString.length > 0 ? `?${queryString}` : ""}`,
      );
      expect(response.status).toEqual(400);
    });

    it("returns 200 with empty list for a valid but unknown UUID", async () => {
      const response = await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p?passportId=${randomUUID()}`,
      );
      expect(response.status).toEqual(200);
      expect(response.body).toEqual([]);
    });
  });

  describe("GET /${LatestApiVersion}/p?passportId=... — lazy backfill for pre-refactor passports", () => {
    async function seedBarePassport(orgId: string) {
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: orgId,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      return passport;
    }

    it("synthesises config + permalink for a member of the owning org and returns the new permalink", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await seedBarePassport(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p?passportId=${passport.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id);

      expect(response.status).toEqual(200);
      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body).toHaveLength(1);
      expect(response.body[0].id).toBeDefined();

      const config = await ctx
        .getModuleRef()
        .get(PresentationConfigurationRepository)
        .findByReference({
          referenceType: DigitalProductDocumentTypes.Passport,
          referenceId: passport.id,
        });
      expect(config).toBeDefined();

      const persistedPermalink = await ctx
        .getModuleRef()
        .get(PermalinkRepository)
        .findByPresentationConfigurationId(config!.id);
      expect(persistedPermalink).toBeDefined();
      expect(persistedPermalink!.id).toEqual(response.body[0].id);
    });

    it("returns the existing permalink without creating duplicates when it already exists", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await seedBarePassport(org.id);
      const config = PresentationConfiguration.createForPassport({
        organizationId: org.id,
        referenceId: passport.id,
      });
      const existingPermalink = Permalink.create({
        passportId: passport.id,
        presentationConfigurationId: config.id,
      });
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
      await ctx.getModuleRef().get(PermalinkRepository).save(existingPermalink);

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p?passportId=${passport.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id);

      expect(response.status).toEqual(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0].id).toEqual(existingPermalink.id);

      const allPermalinks = await ctx
        .getModuleRef()
        .get(PermalinkRepository)
        .findAllByPassportId(passport.id);
      expect(allPermalinks).toHaveLength(1);
    });

    it("returns [] for an anonymous caller and does not create rows", async () => {
      const orgId = randomUUID();
      const passport = await seedBarePassport(orgId);

      const response = await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p?passportId=${passport.id}`,
      );

      expect(response.status).toEqual(200);
      expect(response.body).toEqual([]);

      const config = await ctx
        .getModuleRef()
        .get(PresentationConfigurationRepository)
        .findByReference({
          referenceType: DigitalProductDocumentTypes.Passport,
          referenceId: passport.id,
        });
      expect(config).toBeUndefined();
    });

    it("returns [] for a member of a different org and does not create rows", async () => {
      const ownerOrgId = randomUUID();
      const passport = await seedBarePassport(ownerOrgId);
      const outsider = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p?passportId=${passport.id}`)
        .set("Cookie", outsider.userCookie)
        .set(ORGANIZATION_ID_HEADER, outsider.org.id);

      expect(response.status).toEqual(200);
      expect(response.body).toEqual([]);

      const config = await ctx
        .getModuleRef()
        .get(PresentationConfigurationRepository)
        .findByReference({
          referenceType: DigitalProductDocumentTypes.Passport,
          referenceId: passport.id,
        });
      expect(config).toBeUndefined();
    });

    it("returns [] when the passport row is missing entirely (authenticated caller)", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const ghostPassportId = randomUUID();

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p?passportId=${ghostPassportId}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id);

      expect(response.status).toEqual(200);
      expect(response.body).toEqual([]);
    });

    it("synthesises only the missing permalink when the config already exists", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await seedBarePassport(org.id);
      const config = PresentationConfiguration.createForPassport({
        organizationId: org.id,
        referenceId: passport.id,
      });
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p?passportId=${passport.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id);

      expect(response.status).toEqual(200);
      expect(response.body).toHaveLength(1);

      const persistedPermalink = await ctx
        .getModuleRef()
        .get(PermalinkRepository)
        .findByPresentationConfigurationId(config.id);
      expect(persistedPermalink).toBeDefined();
      expect(persistedPermalink!.id).toEqual(response.body[0].id);

      const configs = await ctx
        .getModuleRef()
        .get(PresentationConfigurationRepository)
        .findManyByReference({
          referenceType: DigitalProductDocumentTypes.Passport,
          referenceId: passport.id,
        });
      expect(configs).toHaveLength(1);
      expect(configs[0].id).toEqual(config.id);
    });
  });

  it(`/GET rejects permalink when its bound config is template-type (data corruption)`, async () => {
    const fixture = await createPassportWithPermalink();
    const templateConfig = PresentationConfiguration.create({
      organizationId: fixture.passport.organizationId,
      referenceId: randomUUID(),
      referenceType: DigitalProductDocumentTypes.Template,
    });
    await ctx.getModuleRef().get(PresentationConfigurationRepository).save(templateConfig);
    const permalink = Permalink.create({
      passportId: fixture.passport.id,
      presentationConfigurationId: templateConfig.id,
    });
    await ctx.getRepositories().dppIdentifiableRepository.save(permalink);

    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`,
    );

    expect(response.status).toEqual(404);
  });

  it(`/GET renders the standard view (presentationConfiguration null) for a bare permalink`, async () => {
    const fixture = await createPassportWithPermalink();
    const bare = Permalink.create({ passportId: fixture.passport.id });
    await ctx.getRepositories().dppIdentifiableRepository.save(bare);

    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p/${bare.id}`,
    );

    expect(response.status).toEqual(200);
    expect(response.body.passport.id).toEqual(fixture.passport.id);
    expect(response.body.presentationConfiguration).toBeNull();
  });

  it(`/GET shells`, async () => {
    await ctx.asserts.getShells(createPassportOfOrganization);
  });

  it(`/GET submodels`, async () => {
    await ctx.asserts.getSubmodels(createPassportOfOrganization);
  });

  it(`/GET submodel by id`, async () => {
    await ctx.asserts.getSubmodelById(createPassportOfOrganization);
  });

  it(`/GET submodel value`, async () => {
    await ctx.asserts.getSubmodelValue(createPassportOfOrganization);
  });

  it(`/GET submodel elements`, async () => {
    await ctx.asserts.getSubmodelElements(createPassportOfOrganization);
  });

  it(`/GET submodel element by id`, async () => {
    await ctx.asserts.getSubmodelElementById(createPassportOfOrganization);
  });

  it(`/GET submodel element value`, async () => {
    await ctx.asserts.getSubmodelElementValue(createPassportOfOrganization);
  });

  describe("draft passports — privacy gate", () => {
    it("returns 404 to anonymous when the passport is in draft", async () => {
      const fixture = await createPassportWithPermalink({ published: false });

      const response = await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p/${fixture.id}`,
      );

      expect(response.status).toEqual(404);
    });

    it("returns 200 to a member of the owning org for a draft passport", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: org.id,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      const config = PresentationConfiguration.createForPassport({
        organizationId: org.id,
        referenceId: passport.id,
      });
      const permalink = Permalink.create({
        passportId: passport.id,
        presentationConfigurationId: config.id,
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
      await ctx.getRepositories().dppIdentifiableRepository.save(permalink);

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id);

      expect(response.status).toEqual(200);
      expect(response.body.passport.id).toEqual(passport.id);
    });

    it("returns 200 to a member of the owning org for a draft passport without the organization header", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: org.id,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      const config = PresentationConfiguration.createForPassport({
        organizationId: org.id,
        referenceId: passport.id,
      });
      const permalink = Permalink.create({
        passportId: passport.id,
        presentationConfigurationId: config.id,
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
      await ctx.getRepositories().dppIdentifiableRepository.save(permalink);

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie);

      expect(response.status).toEqual(200);
      expect(response.body.passport.id).toEqual(passport.id);
    });

    it("returns 404 to a member of a different org for a draft passport", async () => {
      const { org: ownerOrg } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const outsider = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: ownerOrg.id,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      const config = PresentationConfiguration.createForPassport({
        organizationId: ownerOrg.id,
        referenceId: passport.id,
      });
      const permalink = Permalink.create({
        passportId: passport.id,
        presentationConfigurationId: config.id,
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
      await ctx.getRepositories().dppIdentifiableRepository.save(permalink);

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", outsider.userCookie)
        .set(ORGANIZATION_ID_HEADER, outsider.org.id);

      expect(response.status).toEqual(404);
    });
  });

  describe("POST /permalinks — gs1-link", () => {
    const emptyEnvironment = () =>
      Environment.create({
        assetAdministrationShells: [],
        submodels: [],
        conceptDescriptions: [],
      });

    async function createPassportInOrg(orgId: string): Promise<Passport> {
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: orgId,
        environment: emptyEnvironment(),
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      return passport;
    }

    async function createGs1Upi(
      orgId: string,
      passport: Passport,
    ): Promise<UniqueProductIdentifier> {
      const upi = UniqueProductIdentifier.createGs1({
        referenceId: passport.id,
        organizationId: orgId,
        gtin: "09501101020917",
        serial: `SER-${randomUUID().slice(0, 8)}`,
      });
      await ctx.getModuleRef().get(UniqueProductIdentifierRepository).save(upi);
      return upi;
    }

    async function createOpenDppUpi(
      orgId: string,
      passport: Passport,
    ): Promise<UniqueProductIdentifier> {
      const upi = UniqueProductIdentifier.create({
        referenceId: passport.id,
        organizationId: orgId,
      });
      await ctx.getModuleRef().get(UniqueProductIdentifierRepository).save(upi);
      return upi;
    }

    async function createConfig(
      orgId: string,
      passport: Passport,
    ): Promise<PresentationConfiguration> {
      const config = PresentationConfiguration.createForPassport({
        organizationId: orgId,
        referenceId: passport.id,
      });
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
      return config;
    }

    function postPermalink(cookie: string, orgId: string, body: Record<string, unknown>) {
      return request(ctx.globals().app.getHttpServer())
        .post(`/${LatestApiVersionWithPrefixDto}/permalinks`)
        .set("Cookie", cookie)
        .set(ORGANIZATION_ID_HEADER, orgId)
        .send(body);
    }

    it("rejects binding to another org's presentation config with 403", async () => {
      const attacker = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const victim = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const attackerPassport = await createPassportInOrg(attacker.org.id);
      const upi = await createGs1Upi(attacker.org.id, attackerPassport);
      const victimPassport = await createPassportInOrg(victim.org.id);
      const victimConfig = await createConfig(victim.org.id, victimPassport);

      const response = await postPermalink(attacker.userCookie, attacker.org.id, {
        kind: "gs1-link",
        passportId: attackerPassport.id,
        uniqueProductIdentifierId: upi.uuid,
        presentationConfigurationId: victimConfig.id,
      });

      expect(response.status).toEqual(403);
      const persisted = await ctx
        .getModuleRef()
        .get(PermalinkRepository)
        .findByPresentationConfigurationId(victimConfig.id);
      expect(persisted).toBeUndefined();
    });

    it("creates a gs1-link permalink bound to a config of the same passport", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const upi = await createGs1Upi(org.id, passport);
      const config = await createConfig(org.id, passport);

      const response = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: upi.uuid,
        presentationConfigurationId: config.id,
      });

      expect(response.status).toEqual(201);
      expect(response.body.presentationConfigurationId).toEqual(config.id);
      expect(response.body.uniqueProductIdentifierId).toEqual(upi.uuid);
      expect(response.body.passportId).toEqual(passport.id);
    });

    it("rejects a config belonging to a different passport with 400", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const otherPassport = await createPassportInOrg(org.id);
      const upi = await createGs1Upi(org.id, passport);
      const foreignConfig = await createConfig(org.id, otherPassport);

      const response = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: upi.uuid,
        presentationConfigurationId: foreignConfig.id,
      });

      expect(response.status).toEqual(400);
    });

    it("rejects a UPI belonging to a different passport with 400", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const otherPassport = await createPassportInOrg(org.id);
      const foreignUpi = await createGs1Upi(org.id, otherPassport);

      const response = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: foreignUpi.uuid,
      });

      expect(response.status).toEqual(400);
    });

    it("returns 404 when the presentation config does not exist", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const upi = await createGs1Upi(org.id, passport);

      const response = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: upi.uuid,
        presentationConfigurationId: randomUUID(),
      });

      expect(response.status).toEqual(404);
    });

    it("rejects a non-GS1 unique product identifier with 400 and persists nothing", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const upi = await createOpenDppUpi(org.id, passport);

      const response = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: upi.uuid,
      });

      expect(response.status).toEqual(400);
      const persisted = await ctx
        .getModuleRef()
        .get(PermalinkRepository)
        .findGs1LinkByUpiId(upi.uuid);
      expect(persisted).toBeUndefined();
    });

    it("creates a gs1-link permalink when presentationConfigurationId is omitted", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const upi = await createGs1Upi(org.id, passport);

      const response = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: upi.uuid,
      });

      expect(response.status).toEqual(201);
      expect(response.body.presentationConfigurationId).toBeNull();
      expect(response.body.uniqueProductIdentifierId).toEqual(upi.uuid);
    });

    it("binds several gs1-links to the same config (uniqueness is per UPI, not per config)", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const config = await createConfig(org.id, passport);
      const first = await createGs1Upi(org.id, passport);
      const second = await createGs1Upi(org.id, passport);

      const firstResponse = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: first.uuid,
        presentationConfigurationId: config.id,
      });
      const secondResponse = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: second.uuid,
        presentationConfigurationId: config.id,
      });

      expect(firstResponse.status).toEqual(201);
      expect(secondResponse.status).toEqual(201);
    });
  });

  describe("POST /permalinks — open-dpp", () => {
    const emptyEnvironment = () =>
      Environment.create({
        assetAdministrationShells: [],
        submodels: [],
        conceptDescriptions: [],
      });

    async function createPassportInOrg(orgId: string): Promise<Passport> {
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: orgId,
        environment: emptyEnvironment(),
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      return passport;
    }

    function postPermalink(cookie: string, orgId: string, body: Record<string, unknown>) {
      return request(ctx.globals().app.getHttpServer())
        .post(`/${LatestApiVersionWithPrefixDto}/permalinks`)
        .set("Cookie", cookie)
        .set(ORGANIZATION_ID_HEADER, orgId)
        .send(body);
    }

    it("creates a bare permalink (passportId only)", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);

      const response = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
      });

      expect(response.status).toEqual(201);
      expect(response.body.kind).toEqual("open-dpp");
      expect(response.body.passportId).toEqual(passport.id);
      expect(response.body.presentationConfigurationId).toBeNull();
      expect(response.body.uniqueProductIdentifierId).toBeNull();
    });

    it("creates a permalink bound to an open-dpp UPI of the same passport", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const upi = UniqueProductIdentifier.create({
        referenceId: passport.id,
        organizationId: org.id,
      });
      await ctx.getModuleRef().get(UniqueProductIdentifierRepository).save(upi);

      const response = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
        uniqueProductIdentifierId: upi.uuid,
      });

      expect(response.status).toEqual(201);
      expect(response.body.uniqueProductIdentifierId).toEqual(upi.uuid);
    });

    it("rejects a GS1-type UPI on the open-dpp kind with 400 (strict kind matching)", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const gs1Upi = UniqueProductIdentifier.createGs1({
        referenceId: passport.id,
        organizationId: org.id,
        gtin: "09501101020917",
        serial: `SER-${randomUUID().slice(0, 8)}`,
      });
      await ctx.getModuleRef().get(UniqueProductIdentifierRepository).save(gs1Upi);

      const response = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
        uniqueProductIdentifierId: gs1Upi.uuid,
      });

      expect(response.status).toEqual(400);
    });

    it("rejects the legacy 'presentation' kind with 400", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);

      const response = await postPermalink(userCookie, org.id, {
        kind: "presentation",
        passportId: passport.id,
      });

      expect(response.status).toEqual(400);
    });

    it("returns 404 for an unknown passport", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();

      const response = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: randomUUID(),
      });

      expect(response.status).toEqual(404);
    });

    it("returns 403 for a passport of a different org", async () => {
      const owner = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const outsider = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(owner.org.id);

      const response = await postPermalink(outsider.userCookie, outsider.org.id, {
        kind: "open-dpp",
        passportId: passport.id,
      });

      expect(response.status).toEqual(403);
    });

    it("creates a permalink with a vanity slug and returns 409 on a duplicate", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const slug = `vanity-${randomUUID().slice(0, 8)}`;

      const first = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
        slug,
      });
      const second = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
        slug,
      });

      expect(first.status).toEqual(201);
      expect(first.body.slug).toEqual(slug);
      expect(second.status).toEqual(409);
    });
  });

  describe("POST /permalinks — official flag", () => {
    async function createPassportInOrg(orgId: string): Promise<Passport> {
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: orgId,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      return passport;
    }

    async function publish(passport: Passport) {
      await ctx
        .getModuleRef()
        .get<Model<BrandingDoc>>(getModelToken(BrandingDoc.name))
        .create({ organizationId: passport.organizationId });
      passport.publish();
      await ctx.getModuleRef().get(PassportRepository).save(passport);
    }

    function postPermalink(cookie: string, orgId: string, body: Record<string, unknown>) {
      return request(ctx.globals().app.getHttpServer())
        .post(`/${LatestApiVersionWithPrefixDto}/permalinks`)
        .set("Cookie", cookie)
        .set(ORGANIZATION_ID_HEADER, orgId)
        .send(body);
    }

    async function officialIds(passportId: string) {
      return (await ctx.getModuleRef().get(PermalinkRepository).findAllByPassportId(passportId))
        .filter((permalink) => permalink.isOfficial)
        .map((permalink) => permalink.id);
    }

    async function draftWithOfficialPermalink() {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = await createPassportInOrg(org.id);
      const first = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
      });
      return { org, userCookie, passport, first: first.body };
    }

    it.each([undefined, false])(
      "makes the first permalink official when makeOfficial is %s",
      async (makeOfficial) => {
        const { org, userCookie } = await ctx
          .globals()
          .betterAuthHelper.createOrganizationAndUserWithCookie();
        const passport = await createPassportInOrg(org.id);

        const response = await postPermalink(userCookie, org.id, {
          kind: "open-dpp",
          passportId: passport.id,
          makeOfficial,
        });

        expect(response.status).toEqual(201);
        expect(response.body.isOfficial).toBe(true);
      },
    );

    it("moves the flag to a new permalink on a draft by default", async () => {
      const { org, userCookie, passport } = await draftWithOfficialPermalink();

      const second = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
      });

      expect(second.status).toEqual(201);
      expect(second.body.isOfficial).toBe(true);
      expect(await officialIds(passport.id)).toEqual([second.body.id]);
    });

    it("keeps the official permalink of a draft when makeOfficial is false", async () => {
      const { org, userCookie, passport, first } = await draftWithOfficialPermalink();

      const second = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
        makeOfficial: false,
      });

      expect(second.status).toEqual(201);
      expect(second.body.isOfficial).toBe(false);
      expect(await officialIds(passport.id)).toEqual([first.id]);
    });

    it("lets a gs1-link permalink take the flag on a draft", async () => {
      const { org, userCookie, passport } = await draftWithOfficialPermalink();
      const upi = UniqueProductIdentifier.createGs1({
        referenceId: passport.id,
        organizationId: org.id,
        gtin: "09501101020917",
        serial: `SER-${randomUUID().slice(0, 8)}`,
      });
      await ctx.getModuleRef().get(UniqueProductIdentifierRepository).save(upi);

      const response = await postPermalink(userCookie, org.id, {
        kind: "gs1-link",
        passportId: passport.id,
        uniqueProductIdentifierId: upi.uuid,
        makeOfficial: true,
      });

      expect(response.status).toEqual(201);
      expect(response.body.isOfficial).toBe(true);
      expect(await officialIds(passport.id)).toEqual([response.body.id]);
    });

    it("does not move the flag on a published passport", async () => {
      const { org, userCookie, passport, first } = await draftWithOfficialPermalink();
      await publish(passport);

      const second = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
      });

      expect(second.status).toEqual(201);
      expect(second.body.isOfficial).toBe(false);
      expect(await officialIds(passport.id)).toEqual([first.id]);
    });

    it("rejects makeOfficial true on a published passport with 409 and saves nothing", async () => {
      const { org, userCookie, passport } = await draftWithOfficialPermalink();
      await publish(passport);

      const second = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
        makeOfficial: true,
      });

      expect(second.status).toEqual(409);
      expect(
        await ctx.getModuleRef().get(PermalinkRepository).findAllByPassportId(passport.id),
      ).toHaveLength(1);
    });

    it("rejects a makeOfficial that is not a boolean with 400", async () => {
      const { org, userCookie, passport } = await draftWithOfficialPermalink();

      const response = await postPermalink(userCookie, org.id, {
        kind: "open-dpp",
        passportId: passport.id,
        makeOfficial: "yes",
      });

      expect(response.status).toEqual(400);
    });
  });

  describe("PATCH /p/:id/slug", () => {
    async function createPassportWithPermalinkInOrg(orgId: string, slug: string | null = null) {
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: orgId,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
        lastStatusChange: DigitalProductDocumentStatusChange.create({
          previousStatus: DigitalProductDocumentStatus.Draft,
          currentStatus: DigitalProductDocumentStatus.Published,
        }),
      });
      const config = PresentationConfiguration.createForPassport({
        organizationId: orgId,
        referenceId: passport.id,
      });
      const permalink = Permalink.create({
        passportId: passport.id,
        presentationConfigurationId: config.id,
        slug,
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
      await ctx.getRepositories().dppIdentifiableRepository.save(permalink);
      return { passport, config, permalink };
    }

    it("assigns a slug as a member of the owning org", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink } = await createPassportWithPermalinkInOrg(org.id);
      const slug = `slug-${randomUUID().slice(0, 8)}`;

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug });

      expect(response.status).toEqual(200);
      expect(response.body.id).toEqual(permalink.id);
      expect(response.body.slug).toEqual(slug);

      const refetched = await ctx
        .getModuleRef()
        .get(PermalinkRepository)
        .findOneOrFail(permalink.id);
      expect(refetched.slug).toEqual(slug);
    });

    it("clears a slug when the body sends slug: null", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const initialSlug = `slug-${randomUUID().slice(0, 8)}`;
      const { permalink } = await createPassportWithPermalinkInOrg(org.id, initialSlug);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug: null });

      expect(response.status).toEqual(200);
      expect(response.body.slug).toBeNull();
    });

    it("rejects an invalid slug with 400", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink } = await createPassportWithPermalinkInOrg(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug: "BAD SLUG" });

      expect(response.status).toEqual(400);
    });

    it("rejects a reserved slug with 400", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink } = await createPassportWithPermalinkInOrg(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug: "new" });

      expect(response.status).toEqual(400);
    });

    it("returns 409 on a duplicate slug", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const taken = `slug-${randomUUID().slice(0, 8)}`;
      await createPassportWithPermalinkInOrg(org.id, taken);
      const { permalink: target } = await createPassportWithPermalinkInOrg(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${target.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug: taken });

      expect(response.status).toEqual(409);
    });

    it("returns 403 when the requester's org does not own the passport", async () => {
      const { org: ownerOrg } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const outsider = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink } = await createPassportWithPermalinkInOrg(ownerOrg.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", outsider.userCookie)
        .set(ORGANIZATION_ID_HEADER, outsider.org.id)
        .send({ slug: "trespass" });

      expect(response.status).toEqual(403);
    });

    it("returns 401 / 403 when the request is anonymous", async () => {
      const { org } = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink } = await createPassportWithPermalinkInOrg(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .send({ slug: "anon" });

      expect([401, 403]).toContain(response.status);
    });

    it("succeeds for an org member when the passport is in Draft", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: org.id,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      const config = PresentationConfiguration.createForPassport({
        organizationId: org.id,
        referenceId: passport.id,
      });
      const permalink = Permalink.create({
        passportId: passport.id,
        presentationConfigurationId: config.id,
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
      await ctx.getRepositories().dppIdentifiableRepository.save(permalink);

      const slug = `slug-${randomUUID().slice(0, 8)}`;
      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug });

      expect(response.status).toEqual(200);
      expect(response.body.slug).toEqual(slug);
    });

    it("returns 404 when the permalink does not exist", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${randomUUID()}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug: "ghost" });

      expect(response.status).toEqual(404);
    });

    it("sets a baseUrl override", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink } = await createPassportWithPermalinkInOrg(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ baseUrl: "https://passports.example.com" });

      expect(response.status).toEqual(200);
      expect(response.body.baseUrl).toEqual("https://passports.example.com");
      expect(response.body.publicUrl).toEqual(`https://passports.example.com/${permalink.id}`);
      expect(typeof response.body.fallbackBaseUrl).toBe("string");
      expect(["branding", "instance"]).toContain(response.body.fallbackBaseUrlSource);

      const refetched = await ctx
        .getModuleRef()
        .get(PermalinkRepository)
        .findOneOrFail(permalink.id);
      expect(refetched.baseUrl).toEqual("https://passports.example.com");
    });

    it("clears a baseUrl when the body sends baseUrl: null", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink: created } = await createPassportWithPermalinkInOrg(org.id);
      const seeded = created.withBaseUrl("https://passports.example.com");
      await ctx.getModuleRef().get(PermalinkRepository).save(seeded);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${created.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ baseUrl: null });

      expect(response.status).toEqual(200);
      expect(response.body.baseUrl).toBeNull();
    });

    it("rejects an invalid baseUrl with 400", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink } = await createPassportWithPermalinkInOrg(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ baseUrl: "https://example.com?q=1" });

      expect(response.status).toEqual(400);
    });

    it("updates slug and baseUrl together in one request", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { permalink } = await createPassportWithPermalinkInOrg(org.id);
      const slug = `slug-${randomUUID().slice(0, 8)}`;

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug, baseUrl: "https://passports.example.com" });

      expect(response.status).toEqual(200);
      expect(response.body.slug).toEqual(slug);
      expect(response.body.baseUrl).toEqual("https://passports.example.com");
      expect(response.body.publicUrl).toEqual(`https://passports.example.com/${slug}`);
    });
  });

  describe("GET /p/:id — publicUrl resolution", () => {
    it("uses permalink.baseUrl when set (highest precedence)", async () => {
      const fixture = await createPassportWithPermalink();
      const seeded = fixture.permalink.withBaseUrl("https://override.example.com");
      await ctx.getModuleRef().get(PermalinkRepository).save(seeded);

      const response = await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p/${fixture.id}`,
      );

      expect(response.status).toEqual(200);
      expect(response.body.publicUrl).toEqual(`https://override.example.com/${fixture.id}`);
    });

    it("falls back to OPEN_DPP_URL when neither permalink nor branding has a base URL", async () => {
      const fixture = await createPassportWithPermalink();

      const response = await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p/${fixture.id}`,
      );

      expect(response.status).toEqual(200);
      expect(typeof response.body.publicUrl).toBe("string");
      expect(response.body.publicUrl).toMatch(new RegExp(`/p/${fixture.id}$`));
    });
  });

  describe("GET /p — fallbackBaseUrl resolution", () => {
    async function seedBranding(organizationId: string, permalinkBaseUrl: string) {
      const model = ctx.getModuleRef().get<Model<BrandingDoc>>(getModelToken(BrandingDoc.name));
      await model.create({ organizationId, permalinkBaseUrl });
    }

    it("attributes to 'branding' and returns the branding value when the org has a permalinkBaseUrl", async () => {
      const fixture = await createPassportWithPermalink();
      await seedBranding(fixture.passport.organizationId, "https://branding.example.com");

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p`)
        .query({ passportId: fixture.passport.id });

      expect(response.status).toEqual(200);
      expect(response.body[0].fallbackBaseUrl).toEqual("https://branding.example.com");
      expect(response.body[0].fallbackBaseUrlSource).toEqual("branding");
    });

    it("attributes to 'instance' and returns the OPEN_DPP_URL origin when branding has no permalinkBaseUrl", async () => {
      const fixture = await createPassportWithPermalink();

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p`)
        .query({ passportId: fixture.passport.id });

      expect(response.status).toEqual(200);
      expect(response.body[0].fallbackBaseUrlSource).toEqual("instance");
      expect(response.body[0].fallbackBaseUrl).toEqual(process.env.OPEN_DPP_PERMALINK_BASE_URL);
    });

    it("returns the post-override fallback even when permalink.baseUrl is set", async () => {
      const fixture = await createPassportWithPermalink();
      await seedBranding(fixture.passport.organizationId, "https://branding.example.com");
      const seeded = fixture.permalink.withBaseUrl("https://override.example.com");
      await ctx.getModuleRef().get(PermalinkRepository).save(seeded);

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p`)
        .query({ passportId: fixture.passport.id });

      expect(response.status).toEqual(200);
      expect(response.body[0].baseUrl).toEqual("https://override.example.com");
      expect(response.body[0].publicUrl).toEqual(`https://override.example.com/${fixture.id}`);
      expect(response.body[0].fallbackBaseUrl).toEqual("https://branding.example.com");
      expect(response.body[0].fallbackBaseUrlSource).toEqual("branding");
    });
  });

  describe("GET — lazy freeze on resolve (rule c)", () => {
    it("freezes and persists publishedUrl on first public resolve of a published passport", async () => {
      const slug = `lazy-${randomUUID().slice(0, 8)}`;
      const fixture = await createPassportWithPermalink({ slug });
      await ctx
        .getModuleRef()
        .get<Model<BrandingDoc>>(getModelToken(BrandingDoc.name))
        .create({ organizationId: fixture.passport.organizationId });
      const repo = ctx.getModuleRef().get(PermalinkRepository);
      expect((await repo.findOneOrFail(fixture.id)).publishedUrl).toBeNull();

      const response = await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p/${fixture.id}`,
      );

      expect(response.status).toEqual(200);
      const persisted = (await repo.findOneOrFail(fixture.id)).publishedUrl;
      expect(persisted).toEqual(response.body.publicUrl);
      expect(persisted).toEqual(`http://localhost:3000/p/${slug}`);
    });

    it("keeps the frozen URL even after the org branding base URL changes (immutability)", async () => {
      const slug = `imm-${randomUUID().slice(0, 8)}`;
      const fixture = await createPassportWithPermalink({ slug });
      const brandingModel = ctx
        .getModuleRef()
        .get<Model<BrandingDoc>>(getModelToken(BrandingDoc.name));
      await brandingModel.create({ organizationId: fixture.passport.organizationId });

      await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p/${fixture.id}`,
      );
      const repo = ctx.getModuleRef().get(PermalinkRepository);
      const frozenUrl = (await repo.findOneOrFail(fixture.id)).publishedUrl;

      await brandingModel.updateOne(
        { organizationId: fixture.passport.organizationId },
        { $set: { permalinkBaseUrl: "https://changed.example.com" } },
      );

      const response = await request(ctx.globals().app.getHttpServer()).get(
        `/${LatestApiVersionWithPrefixDto}/p/${fixture.id}`,
      );

      expect(response.status).toEqual(200);
      expect(response.body.publicUrl).toEqual(frozenUrl);
      expect(response.body.publicUrl).toEqual(`http://localhost:3000/p/${slug}`);
    });

    it("does not freeze a draft passport's permalink on resolve", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: org.id,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      const config = PresentationConfiguration.createForPassport({
        organizationId: org.id,
        referenceId: passport.id,
      });
      const permalink = Permalink.create({
        passportId: passport.id,
        presentationConfigurationId: config.id,
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(config);
      await ctx.getRepositories().dppIdentifiableRepository.save(permalink);

      const response = await request(ctx.globals().app.getHttpServer())
        .get(`/${LatestApiVersionWithPrefixDto}/p/${permalink.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id);

      expect(response.status).toEqual(200);
      const refetched = await ctx
        .getModuleRef()
        .get(PermalinkRepository)
        .findOneOrFail(permalink.id);
      expect(refetched.publishedUrl).toBeNull();
    });
  });

  it(`/GET bundle is anonymous readable and never materializes a row`, async () => {
    const fixture = await createPassportWithPermalink();
    const presentationConfigurationRepository = ctx
      .getModuleRef()
      .get(PresentationConfigurationRepository);

    const referenceFilter = {
      referenceType: "passport" as const,
      referenceId: fixture.passport.id,
    };

    const countBefore = await presentationConfigurationRepository.countByReference(referenceFilter);
    expect(countBefore).toEqual(1);

    const response = await request(ctx.globals().app.getHttpServer()).get(
      `/${LatestApiVersionWithPrefixDto}/p/${fixture.id}`,
    );

    expect(response.status).toEqual(200);
    expect(response.body.presentationConfiguration.referenceType).toEqual("passport");
    expect(response.body.presentationConfiguration.referenceId).toEqual(fixture.passport.id);

    const countAfter = await presentationConfigurationRepository.countByReference(referenceFilter);
    expect(countAfter).toEqual(1);
  });

  describe("mutating /permalinks/:id routes work for the owning org", () => {
    async function seedViaServiceFlow(orgId: string) {
      const passport = Passport.create({
        id: randomUUID(),
        organizationId: orgId,
        environment: Environment.create({
          assetAdministrationShells: [],
          submodels: [],
          conceptDescriptions: [],
        }),
      });
      await ctx.getModuleRef().get(PassportRepository).save(passport);

      const configRepository = ctx.getModuleRef().get(PresentationConfigurationRepository);
      const config1 = PresentationConfiguration.createForPassport({
        organizationId: orgId,
        referenceId: passport.id,
      });
      const config2 = PresentationConfiguration.createForPassport({
        organizationId: orgId,
        referenceId: passport.id,
      });
      await configRepository.save(config1);
      await configRepository.save(config2);

      const service = ctx.getModuleRef().get(PermalinkApplicationService);
      const [first] = await service.createPermalinksForConfigs([config1], orgId);
      const second = await service.createOpenDppPermalink({
        passportId: passport.id,
        organizationId: orgId,
        presentationConfigurationId: config2.id,
      });
      return { passport, first, second };
    }

    it("PATCH /permalinks/:id updates the slug for an org member", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { first } = await seedViaServiceFlow(org.id);
      const slug = `slug-${randomUUID().slice(0, 8)}`;

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/permalinks/${first.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ slug });

      expect(response.status).toEqual(200);
      expect(response.body.slug).toEqual(slug);
      const refetched = await ctx.getModuleRef().get(PermalinkRepository).findOneOrFail(first.id);
      expect(refetched.slug).toEqual(slug);
    });

    it("POST /permalinks/:id/primary no longer exists (primary concept removed)", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { second } = await seedViaServiceFlow(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .post(`/${LatestApiVersionWithPrefixDto}/permalinks/${second.id}/primary`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id);

      expect(response.status).toEqual(404);
    });

    it("PATCH /permalinks/:id rebinds the presentation configuration (pre-freeze)", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { passport, first } = await seedViaServiceFlow(org.id);
      const newConfig = PresentationConfiguration.createForPassport({
        organizationId: org.id,
        referenceId: passport.id,
      });
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(newConfig);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/permalinks/${first.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ presentationConfigurationId: newConfig.id });

      expect(response.status).toEqual(200);
      expect(response.body.presentationConfigurationId).toEqual(newConfig.id);
      const refetched = await ctx.getModuleRef().get(PermalinkRepository).findOneOrFail(first.id);
      expect(refetched.presentationConfigurationId).toEqual(newConfig.id);
    });

    it("PATCH /permalinks/:id rebinds the configuration to null (standard view)", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { first } = await seedViaServiceFlow(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/permalinks/${first.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ presentationConfigurationId: null });

      expect(response.status).toEqual(200);
      expect(response.body.presentationConfigurationId).toBeNull();
    });

    it("PATCH /permalinks/:id rejects rebinding to another passport's config with 400", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { first } = await seedViaServiceFlow(org.id);
      const { passport: otherPassport } = await seedViaServiceFlow(org.id);
      const foreignConfig = PresentationConfiguration.createForPassport({
        organizationId: org.id,
        referenceId: otherPassport.id,
      });
      await ctx.getModuleRef().get(PresentationConfigurationRepository).save(foreignConfig);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/permalinks/${first.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id)
        .send({ presentationConfigurationId: foreignConfig.id });

      expect(response.status).toEqual(400);
    });

    it("DELETE /permalinks/:id deletes a permalink for an org member", async () => {
      const { org, userCookie } = await ctx
        .globals()
        .betterAuthHelper.createOrganizationAndUserWithCookie();
      const { second } = await seedViaServiceFlow(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .delete(`/${LatestApiVersionWithPrefixDto}/permalinks/${second.id}`)
        .set("Cookie", userCookie)
        .set(ORGANIZATION_ID_HEADER, org.id);

      expect(response.status).toEqual(204);
      const gone = await ctx.getModuleRef().get(PermalinkRepository).findOne(second.id);
      expect(gone).toBeUndefined();
    });

    it("returns 403 for a member of a different org", async () => {
      const { org } = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const outsider = await ctx.globals().betterAuthHelper.createOrganizationAndUserWithCookie();
      const { first } = await seedViaServiceFlow(org.id);

      const response = await request(ctx.globals().app.getHttpServer())
        .patch(`/${LatestApiVersionWithPrefixDto}/permalinks/${first.id}`)
        .set("Cookie", outsider.userCookie)
        .set(ORGANIZATION_ID_HEADER, outsider.org.id)
        .send({ slug: "trespass" });

      expect(response.status).toEqual(403);
    });
  });
});
