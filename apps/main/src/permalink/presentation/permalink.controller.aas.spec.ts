import { randomUUID } from "node:crypto";
import { beforeAll, describe, it } from "vitest";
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
import { MemberRole } from "../../identity/organizations/domain/member-role.enum";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { InstanceSettingsModule } from "../../instance-settings/instance-settings.module";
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
import { UniqueProductIdentifierRepository } from "../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import {
  UniqueProductIdentifierDoc,
  UniqueProductIdentifierSchema,
} from "../../unique-product-identifier/infrastructure/unique-product-identifier.schema";
import { UniqueProductIdentifierModule } from "../../unique-product-identifier/unique.product.identifier.module";
import { PermalinkApplicationService } from "../application/services/permalink.application.service";
import { Permalink } from "../domain/permalink";
import { PermalinkRepository } from "../infrastructure/permalink.repository";
import { PermalinkDoc, PermalinkSchema } from "../infrastructure/permalink.schema";
import { PermalinkModule } from "../permalink.module";

describe("PermalinkController AAS endpoints", () => {
  const ctx = createAasTestContext(
    "/v1/p",
    "/v2/p",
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

  let passportRepository: PassportRepository;
  let presentationConfigurationRepository: PresentationConfigurationRepository;
  let permalinkRepository: PermalinkRepository;

  beforeAll(() => {
    passportRepository = ctx.getModuleRef().get(PassportRepository);
    presentationConfigurationRepository = ctx
      .getModuleRef()
      .get(PresentationConfigurationRepository);
    permalinkRepository = ctx.getModuleRef().get(PermalinkRepository);
  });

  async function createPassportWithPermalink(organizationId: string = randomUUID()): Promise<any> {
    const { aas, submodels } = ctx.getAasObjects();
    const environment = Environment.create({
      assetAdministrationShells: [aas.id],
      submodels: submodels.map((s) => s.id),
      conceptDescriptions: [],
    });
    const passport = Passport.create({
      id: randomUUID(),
      organizationId,
      environment,
      lastStatusChange: DigitalProductDocumentStatusChange.create({
        previousStatus: DigitalProductDocumentStatus.Draft,
        currentStatus: DigitalProductDocumentStatus.Published,
      }),
    });
    const config = PresentationConfiguration.createForPassport({
      organizationId,
      referenceId: passport.id,
    });
    const permalink = Permalink.create({
      passportId: passport.id,
      presentationConfigurationId: config.id,
    });

    await passportRepository.save(passport);
    await presentationConfigurationRepository.save(config);
    await permalinkRepository.save(permalink);

    return {
      id: permalink.id,
      getOrganizationId: () => passport.organizationId,
      getEnvironment: () => environment,
      toPlain: () => ({ id: permalink.id }),
    };
  }

  // The read endpoints resolve the caller against the organization that owns the passport.
  const createPassportOfOrganization = (organizationId?: string) =>
    createPassportWithPermalink(organizationId);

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
});
