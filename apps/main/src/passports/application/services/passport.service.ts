import type { Connection } from "mongoose";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { DbSessionOptions } from "../../../database/query-options";
import { TransactionService } from "../../../database/transaction.service";
import { PassportEditingMode } from "../../../digital-product-document/domain/editing-mode";
import { EuSemantic } from "../../../digital-product-document/domain/eu-semantic";
import type { PassportEditingModeType } from "../../../digital-product-document/domain/editing-mode";
import { Environment } from "../../../aas/domain/environment";
import { ExpandedEnvironment } from "../../../aas/domain/expanded-environment";
import { PassportExportable } from "../../../aas/domain/exportable/passport-exportable";
import { SubjectAttributes } from "../../../aas/domain/security/subject-attributes";
import { EnvironmentService, UserContext } from "../../../aas/presentation/environment.service";
import { PermalinkApplicationService } from "../../../permalink/application/services/permalink.application.service";
import { PermalinkRepository } from "../../../permalink/infrastructure/permalink.repository";
import { PolicyService } from "../../../policy/infrastructure/policy.service";
import {
  PresentationConfigurationService,
  PresentationReferenceHolder,
} from "../../../presentation-configurations/application/services/presentation-configuration.service";
import { PresentationConfigurationRepository } from "../../../presentation-configurations/infrastructure/presentation-configuration.repository";
import { Template } from "../../../templates/domain/template";
import { TemplateRepository } from "../../../templates/infrastructure/template.repository";
import { UniqueProductIdentifierRepository } from "../../../unique-product-identifier/infrastructure/unique-product-identifier.repository";
import { Passport } from "../../domain/passport";
import { PassportRepository } from "../../infrastructure/passport.repository";
import {
  DigitalProductDocumentStatusModificationDto,
  DigitalProductDocumentStatusModificationMethodDto,
  PassportDtoSchema,
  DigitalProductDocumentTypes,
  PolicyKeyList,
} from "@open-dpp/dto";
import { handleDppStatusChangeRequest } from "../../../digital-product-document/domain/digital-product-document-status";
import { DigitalProductDocumentService } from "../../../digital-product-document/application/digital-product-document.service";
import { ActivityRepository } from "../../../activity-history/infrastructure/activity.repository";
import { DigitalProductDocumentStatusChangedActivity } from "../../../activity-history/domain/activities/digital-product-document-status-changed.activity";

@Injectable()
export class PassportService {
  private readonly logger = new Logger(PassportService.name);
  public readonly digitalProductDocumentService: DigitalProductDocumentService<Passport>;
  constructor(
    private readonly passportRepository: PassportRepository,
    private readonly activityRepository: ActivityRepository,
    private readonly environmentService: EnvironmentService,
    @InjectConnection() private connection: Connection,
    private readonly uniqueProductIdentifierRepository: UniqueProductIdentifierRepository,
    private readonly presentationConfigurationService: PresentationConfigurationService,
    private readonly presentationConfigurationRepository: PresentationConfigurationRepository,
    private readonly permalinkRepository: PermalinkRepository,
    private readonly permalinkApplicationService: PermalinkApplicationService,
    private readonly templateRepository: TemplateRepository,
    private readonly transactionService: TransactionService,
    private readonly policyService: PolicyService,
  ) {
    this.digitalProductDocumentService = new DigitalProductDocumentService(
      this.environmentService,
      this.passportRepository,
      this.activityRepository,
      this.presentationConfigurationService,
    );
  }

  async getExpandedProductPassport(passportId: string): Promise<PassportExportable> {
    const passport = await this.passportRepository.findOne(passportId);
    if (!passport) {
      throw new NotFoundException(`Product passport with id ${passportId} not found`);
    }
    const presentationConfiguration = await this.presentationConfigurationService.getEffective(
      passportToHolder(passport),
    );

    if (!passport.environment) {
      this.logger.warn(
        `Passport ${passportId} has no environment; returning empty shells and submodels`,
      );

      return PassportExportable.fromPassport(
        passport,
        ExpandedEnvironment.fromEnvironment(
          Environment.create({}),
          new Map(),
          new Map(),
          new Map(),
        ),
        presentationConfiguration,
      );
    }

    const expandedEnvironment = await this.environmentService.loadExpandedEnvironment(
      passport.environment,
    );

    return PassportExportable.fromPassport(
      passport,
      expandedEnvironment,
      presentationConfiguration,
    );
  }

  async modifyPassportStatus(
    correlationId: string,
    organizationId: string,
    id: string,
    body: DigitalProductDocumentStatusModificationDto,
    userContext: UserContext,
  ) {
    const passport =
      await this.digitalProductDocumentService.loadDigitalProductDocumentAndCheckOwnership(
        id,
        userContext.subject,
        organizationId,
      );
    handleDppStatusChangeRequest(passport, body);
    const activity = DigitalProductDocumentStatusChangedActivity.create({
      correlationId,
      userId: userContext.userId,
      digitalProductDocumentId: id,
      item: passport,
    });

    const saved = await this.transactionService.withTransaction(async (options) => {
      const persisted = await this.passportRepository.save(passport, options);
      if (body.method === DigitalProductDocumentStatusModificationMethodDto.Publish) {
        await this.permalinkApplicationService.freezeAllForPassport(persisted, options);
      }
      if (!activity.isNoop()) {
        await this.activityRepository.createMany([activity], options);
      }
      return persisted;
    });
    return PassportDtoSchema.parse(saved.toPlain());
  }

  /**
   * Creates a passport with a copy of the environment of the template.
   *
   * `storeAlongside` runs in the transaction that stores the passport, for what the caller must
   * store together with it. The environment is copied before that transaction, and so only once.
   * MongoDB runs a transaction again when another one changed the same data in the meantime, and
   * every new or deleted passport of the Organization changes the Usage of its passport quota. A
   * copy made inside the transaction would be made again each time, and the earlier ones would
   * stay behind.
   */
  async createPassportFromTemplate(
    organizationId: string,
    templateId: string,
    subject: SubjectAttributes,
    storeAlongside?: (passport: Passport, options: DbSessionOptions) => Promise<unknown>,
  ): Promise<Passport> {
    const template = await this.loadTemplateAndCheckOwnership(templateId, subject, organizationId);
    if (template.isArchived()) {
      throw new BadRequestException(
        `Template ${templateId} is archived and cannot be used to create a passport`,
      );
    }
    const environment = await this.environmentService.copyEnvironment(template.environment);
    return await this.transactionService.withTransaction(async (options) => {
      const passport = await this.createAndPersistPassport(
        organizationId,
        environment,
        templateId,
        options,
        template.isPublished() ? PassportEditingMode.DataOnly : PassportEditingMode.Full,
        template.euSemantic,
      );
      await storeAlongside?.(passport, options);
      return passport;
    });
  }

  /**
   * Pass `options` to join an existing transaction (e.g. so a caller can persist related
   * data alongside the passport atomically); omit it to run in its own transaction.
   *
   * The passport is counted in that transaction, before it is written. That refuses it with a
   * `LimitExceededError` once the yearly limit is reached, also when the place was taken by a
   * request that ran at the same time.
   */
  async createAndPersistPassport(
    organizationId: string,
    environment: Environment,
    templateId?: string,
    options?: DbSessionOptions,
    editingMode?: PassportEditingModeType,
    euSemantic?: EuSemantic | null,
  ): Promise<Passport> {
    const passport = Passport.create({
      organizationId,
      templateId,
      environment,
      editingMode,
      euSemantic,
    });

    // Passports no longer auto-mint a canonical OPEN_DPP_UUID UPI: media keys on the
    // passport and public access resolves through permalinks, so no identifier is needed.
    const persist = async (txOptions: DbSessionOptions) => {
      await this.takePlaceOfPassportQuota(passport, txOptions);
      const persisted = await this.passportRepository.save(passport, txOptions);
      const snapshotConfigs =
        await this.presentationConfigurationService.snapshotTemplateConfigsToPassport(
          persisted,
          txOptions,
        );
      const configs =
        snapshotConfigs.length > 0
          ? snapshotConfigs
          : [
              await this.presentationConfigurationService.ensureDefaultForPassport(
                persisted,
                txOptions,
              ),
            ];
      await this.permalinkApplicationService.createPermalinksForConfigs(
        configs,
        organizationId,
        txOptions,
      );
      return persisted;
    };

    return options
      ? await persist(options)
      : await this.transactionService.withTransaction(persist);
  }

  /**
   * Saves an imported passport in the transaction that persists its environment. Counted like
   * every other new passport.
   */
  async persistImportedPassport(passport: Passport, options: DbSessionOptions): Promise<void> {
    await this.takePlaceOfPassportQuota(passport, options);
    await this.passportRepository.save(passport, options);
  }

  /**
   * Raises the Usage of the yearly passport quota by the new passport. It comes first in the
   * transaction, so a refusal writes nothing of the passport. An environment that was stored for
   * the passport before the transaction stays behind.
   */
  private async takePlaceOfPassportQuota(
    passport: Passport,
    options: DbSessionOptions,
  ): Promise<void> {
    await this.policyService.raiseUsage(
      passport.organizationId,
      PolicyKeyList.PASSPORT_CREATE_LIMIT,
      1,
      options,
      passport.createdAt,
    );
  }

  private async loadTemplateAndCheckOwnership(
    id: string,
    subject: SubjectAttributes,
    organizationId: string,
  ): Promise<Template> {
    const template = await this.templateRepository.findOneOrFail(id);
    if (template.getOrganizationId() !== organizationId || subject.memberRole === undefined) {
      throw new ForbiddenException();
    }
    return template;
  }

  async deletePassport(id: string, organizationId: string, subject: SubjectAttributes) {
    const passport =
      await this.digitalProductDocumentService.loadDigitalProductDocumentAndCheckOwnership(
        id,
        subject,
        organizationId,
      );
    if (!passport.isDraft()) {
      throw new ForbiddenException('Only passports with the status "Draft" can be deleted');
    }

    const upis = await this.uniqueProductIdentifierRepository.findAllByReferencedId(passport.id);

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        // Gives the place back together with the delete, if the passport was created this year.
        await this.policyService.lowerUsage(
          passport.organizationId,
          PolicyKeyList.PASSPORT_CREATE_LIMIT,
          1,
          { session },
          passport.createdAt,
        );
        // The passport was read before the transaction. If another request deleted it since,
        // this fails and the place is not freed a second time.
        await this.passportRepository.deleteByIdOrFail(passport.id, { session });
        await this.environmentService.deleteEnvironment(passport.getEnvironment(), { session });
        await this.permalinkRepository.deleteGs1LinksByUpiIds(
          upis.map((upi) => upi.uuid),
          { session },
        );
        await this.uniqueProductIdentifierRepository.deleteByReferenceId(passport.id, { session });
        await this.activityRepository.deleteByAggregateId(passport.id, { session });
        await this.permalinkRepository.deleteAllByPassportId(passport.id, { session });
        await this.presentationConfigurationRepository.deleteByReference(
          { referenceType: DigitalProductDocumentTypes.Passport, referenceId: passport.id },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }
  }
}

function passportToHolder(passport: Passport): PresentationReferenceHolder {
  return {
    id: passport.id,
    organizationId: passport.organizationId,
    referenceType: DigitalProductDocumentTypes.Passport,
  };
}
