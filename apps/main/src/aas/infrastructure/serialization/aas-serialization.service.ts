import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import {
  DigitalProductDocumentTypes,
  DigitalProductDocumentTypesType,
  KeyTypes,
} from "@open-dpp/dto";
import {
  PresentationConfigurationService,
  PresentationReferenceHolder,
} from "../../../presentation-configurations/application/services/presentation-configuration.service";
import { z } from "zod/v4";
import { DbSessionOptions } from "../../../database/query-options";
import { EuSemantic } from "../../../digital-product-document/domain/eu-semantic";
import { PassportEditingMode } from "../../../digital-product-document/domain/editing-mode";
import { MediaService } from "../../../media/infrastructure/media.service";
import { Passport } from "../../../passports/domain/passport";
import { PresentationConfigurationRepository } from "../../../presentation-configurations/infrastructure/presentation-configuration.repository";
import { Template } from "../../../templates/domain/template";
import { AssetAdministrationShell } from "../../domain/asset-adminstration-shell";
import { ConceptDescription } from "../../domain/concept-description";
import { Environment } from "../../domain/environment";
import { PassportExportable } from "../../domain/exportable/passport-exportable";
import { TemplateExportable } from "../../domain/exportable/template-exportable";
import { SubjectAttributes } from "../../domain/security/subject-attributes";
import { Submodel } from "../../domain/submodel-base/submodel";
import { EnvironmentService } from "../../presentation/environment.service";
import {
  mapAssetAdministrationShells,
  mapConceptDescriptions,
  mapSubmodels,
} from "./aas-import.mapper";
import {
  AasExportLatestVersion,
  PassportExportLatestVersion,
  PassportExportLatestVersionSchema,
  TemplateExportLatestVersion,
  TemplateExportLatestVersionSchema,
} from "./export-schemas/aas-export-types";
import { extractMediaIds } from "./extract-media-ids";
import { ParseWithMigration } from "./export-schemas/aas-export-migration";
import { PresentationConfiguration } from "../../../presentation-configurations/domain/presentation-configuration";

export {
  DataTypeDefV1_0,
  KeyTypesV1_0,
  LanguageTypeSchemaV1_0,
} from "./export-schemas/aas-export-v1.schema";

interface ImportedEnvironmentData {
  shells: AssetAdministrationShell[];
  submodels: Submodel[];
  conceptDescriptions: ConceptDescription[];
  schema: AasExportLatestVersion;
}

@Injectable()
export class AasSerializationService {
  private readonly logger = new Logger(AasSerializationService.name);

  constructor(
    private readonly environmentService: EnvironmentService,
    private readonly mediaService: MediaService,
    private readonly presentationConfigurationService: PresentationConfigurationService,
    private readonly presentationConfigurationRepository: PresentationConfigurationRepository,
  ) {}

  async exportPassport(
    passport: Passport,
    subject: SubjectAttributes,
  ): Promise<PassportExportLatestVersion> {
    const expandedEnvironment = await this.environmentService.loadExpandedEnvironment(
      passport.environment,
    );
    const presentationConfiguration = await this.presentationConfigurationService.getEffective(
      passportToHolder(passport),
    );
    const aasExportable = PassportExportable.fromPassport(
      passport,
      expandedEnvironment,
      presentationConfiguration,
    );
    return PassportExportLatestVersionSchema.parse(aasExportable.toExportPlain(subject));
  }

  async exportTemplate(
    template: Template,
    subject: SubjectAttributes,
  ): Promise<TemplateExportLatestVersion> {
    const expandedEnvironment = await this.environmentService.loadExpandedEnvironment(
      template.environment,
    );
    const presentationConfiguration = await this.presentationConfigurationService.getEffective(
      templateToHolder(template),
    );
    const aasExportable = TemplateExportable.fromTemplate(
      template,
      expandedEnvironment,
      presentationConfiguration,
    );

    const aasExportablePlain = aasExportable.toExportPlain(subject);

    return TemplateExportLatestVersionSchema.parse(aasExportablePlain);
  }

  async importPassport(
    data: any,
    organizationId: string,
    savePassport: (passport: Passport, options: DbSessionOptions) => Promise<void>,
    afterPersist?: (passport: Passport, options: DbSessionOptions) => Promise<void>,
  ): Promise<Passport> {
    return this.importEntity(
      data,
      organizationId,
      (environment, schema: PassportExportLatestVersion) =>
        Passport.create({
          organizationId,
          environment,
          createdAt: new Date(),
          updatedAt: new Date(),
          editingMode: schema.editingMode ?? PassportEditingMode.Full,
          euSemantic: EuSemantic.createIfPresent(schema.euSemantic),
        }),
      DigitalProductDocumentTypes.Passport,
      savePassport,
      afterPersist,
    );
  }

  async importTemplate(
    data: any,
    organizationId: string,
    saveTemplate: (template: Template, options: DbSessionOptions) => Promise<void>,
    afterPersist?: (template: Template, options: DbSessionOptions) => Promise<void>,
  ): Promise<Template> {
    return this.importEntity(
      data,
      organizationId,
      (environment, schema) =>
        Template.create({
          organizationId,
          environment,
          createdAt: new Date(),
          updatedAt: new Date(),
          euSemantic: EuSemantic.createIfPresent(schema.euSemantic),
        }),
      DigitalProductDocumentTypes.Template,
      saveTemplate,
      afterPersist,
    );
  }

  private async importEntity<T extends { id: string }>(
    data: unknown,
    organizationId: string,
    entityFactory: (environment: Environment, schema: AasExportLatestVersion) => T,
    referenceType: DigitalProductDocumentTypesType,
    saveEntity: (entity: T, options: DbSessionOptions) => Promise<void>,
    afterPersist?: (entity: T, options: DbSessionOptions) => Promise<void>,
  ): Promise<T> {
    try {
      const { shells, submodels, conceptDescriptions, schema } = this.parseAndMapEnvironment(
        data,
        referenceType,
      );

      const { shells: sanitizedShells, submodels: sanitizedSubmodels } =
        await this.nullifyForeignMedia(shells, submodels, organizationId);

      const environment = Environment.create({
        assetAdministrationShells: sanitizedShells.map((aas) => aas.id),
        submodels: sanitizedSubmodels.map((s) => s.id),
        conceptDescriptions: conceptDescriptions.map((cd) => cd.id),
      });

      const entity = entityFactory(environment, schema);

      const presentationConfiguration = buildImportedPresentationConfiguration({
        schema,
        organizationId,
        referenceId: entity.id,
        referenceType,
      });

      await this.environmentService.persistImportedEnvironment(
        sanitizedShells,
        sanitizedSubmodels,
        conceptDescriptions,
        async (options) => {
          await saveEntity(entity, options);
          if (presentationConfiguration) {
            await this.presentationConfigurationRepository.save(presentationConfiguration, options);
          }
          if (afterPersist) {
            await afterPersist(entity, options);
          }
        },
      );

      return entity;
    } catch (error) {
      if (error instanceof z.ZodError) {
        const details = error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
        throw new BadRequestException(`Invalid import data format: ${details.join("; ")}`);
      }
      this.logger.error(
        `Failed to import ${referenceType} for organization ${organizationId}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  private async nullifyForeignMedia(
    shells: AssetAdministrationShell[],
    submodels: Submodel[],
    organizationId: string,
  ): Promise<{ shells: AssetAdministrationShell[]; submodels: Submodel[] }> {
    const mediaIds = extractMediaIds(shells, submodels);
    if (mediaIds.length === 0) {
      return { shells, submodels };
    }

    const foundMedia = await this.mediaService.findByIds(mediaIds);
    const foreignMediaIds = new Set(
      foundMedia.filter((m) => m.ownedByOrganizationId !== organizationId).map((m) => m.id),
    );
    for (const mediaId of mediaIds) {
      if (!foreignMediaIds.has(mediaId) && !foundMedia.find((m) => m.id === mediaId)) {
        foreignMediaIds.add(mediaId);
      }
    }

    if (foreignMediaIds.size === 0) {
      return { shells, submodels };
    }

    const sanitizedShells = shells.map((shell) =>
      shell.withAssetInformation(
        shell.assetInformation.withDefaultThumbnails(
          shell.assetInformation.defaultThumbnails.filter((t) => !foreignMediaIds.has(t.path)),
        ),
      ),
    );

    const sanitizedSubmodels = submodels.map((submodel) => {
      const plain = submodel.toPlain();
      return Submodel.fromPlain({
        ...plain,
        submodelElements: this.withNullifiedForeignFileValues(
          plain.submodelElements,
          foreignMediaIds,
        ),
      });
    });

    return { shells: sanitizedShells, submodels: sanitizedSubmodels };
  }

  private withNullifiedForeignFileValues(
    elements: Record<string, any>[],
    foreignMediaIds: Set<string>,
  ): Record<string, any>[] {
    return elements.map((element) => {
      let result = element;

      if (
        element.modelType === KeyTypes.File &&
        typeof element.value === "string" &&
        foreignMediaIds.has(element.value)
      ) {
        result = { ...element, value: null };
      } else if (Array.isArray(element.value)) {
        const newValue = this.withNullifiedForeignFileValues(element.value, foreignMediaIds);
        result = { ...element, value: newValue };
      }

      return result;
    });
  }

  private parseAndMapEnvironment(
    data: unknown,
    referenceType: DigitalProductDocumentTypesType,
  ): ImportedEnvironmentData {
    const schema = ParseWithMigration(data, referenceType);

    const { submodels, idMapping } = mapSubmodels(schema.environment.submodels);

    return {
      shells: mapAssetAdministrationShells(schema.environment.assetAdministrationShells, idMapping),
      submodels,
      conceptDescriptions: mapConceptDescriptions(schema.environment.conceptDescriptions),
      schema,
    };
  }
}

function buildImportedPresentationConfiguration(params: {
  schema: AasExportLatestVersion;
  organizationId: string;
  referenceId: string;
  referenceType: (typeof DigitalProductDocumentTypes)[keyof typeof DigitalProductDocumentTypes];
}): PresentationConfiguration | null {
  const { schema, organizationId, referenceId, referenceType } = params;
  if (schema.presentationConfiguration) {
    return PresentationConfiguration.create({
      organizationId,
      referenceId,
      referenceType,
      elementDesign: schema.presentationConfiguration.elementDesign,
      defaultComponents: schema.presentationConfiguration.defaultComponents,
    });
  }
  return null;
}

function passportToHolder(passport: Passport): PresentationReferenceHolder {
  return {
    id: passport.id,
    organizationId: passport.organizationId,
    referenceType: DigitalProductDocumentTypes.Passport,
  };
}

function templateToHolder(template: Template): PresentationReferenceHolder {
  return {
    id: template.id,
    organizationId: template.organizationId,
    referenceType: DigitalProductDocumentTypes.Template,
  };
}
