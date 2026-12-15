import type { Connection } from "mongoose";

import { randomUUID } from "node:crypto";
import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import {
  ApiVersionsDtoType,
  AssetAdministrationShellCreateDto,
  AssetAdministrationShellJsonSchema,
  AssetAdministrationShellModificationDto,
  AssetAdministrationShellPaginationResponseDto,
  AssetAdministrationShellPaginationResponseDtoSchema,
  AssetAdministrationShellResponseDto,
  AssetKind,
  SubmodelElementListResponseDto,
  SubmodelElementPaginationResponseDto,
  SubmodelElementResponseDto,
  SubmodelPaginationResponseDto,
  SubmodelResponseDto,
  ValueResponseDto,
} from "@open-dpp/dto";

import { NotFoundError, ValueError } from "@open-dpp/exception";

import { DbSessionOptions } from "../../database/query-options";
import { Pagination } from "../../pagination/pagination";
import { PagingResult } from "../../pagination/paging-result";
import { Passport } from "../../passports/domain/passport";
import { MediaService } from "../../media/infrastructure/media.service";
import { Template } from "../../templates/domain/template";
import { AssetAdministrationShell } from "../domain/asset-adminstration-shell";
import { AssetInformation } from "../domain/asset-information";
import { IdShortPath } from "../domain/common/id-short-path";
import { LanguageText } from "../domain/common/language-text";
import { ConceptDescription } from "../domain/concept-description";
import { Environment } from "../domain/environment";
import { ExpandedEnvironment } from "../domain/expanded-environment";
import { Security } from "../domain/security/security";
import { SubjectAttributes } from "../domain/security/subject-attributes";
import { SubmodelSecurityContext } from "../domain/security/submodel-security-context";
import { Submodel } from "../domain/submodel-base/submodel";
import { AasRepository } from "../infrastructure/aas.repository";
import { ConceptDescriptionRepository } from "../infrastructure/concept-description.repository";
import { extractMediaIds } from "../infrastructure/serialization/extract-media-ids";
import { SubmodelRepository } from "../infrastructure/submodel.repository";
import { DigitalProductPassportIdentifiableEnvironmentPopulateDecorator } from "./digital-product-passport-identifiable-environment-populate-decorator";
import { PopulateOptions } from "./environment-populate-decorator";
import { ActivityRepository } from "../../activity-history/infrastructure/activity.repository";
import { SubmodelElementModifiedActivity } from "../../activity-history/domain/activities/submodel-element-modified.activity";
import { RowAddedActivity } from "../../activity-history/domain/activities/row-added.activity";
import { SubmodelElementAddedActivity } from "../../activity-history/domain/activities/submodel-element-added.activity";
import { SubmodelElementDeletedActivity } from "../../activity-history/domain/activities/submodel-element-deleted.activity";
import { SubmodelModifiedActivity } from "../../activity-history/domain/activities/submodel-modified.activity";
import { SubmodelValueModifiedActivity } from "../../activity-history/domain/activities/submodel-value-modified.activity";
import { SubmodelElementValueModifiedActivity } from "../../activity-history/domain/activities/submodel-element-value-modified.activity";
import { AssetAdministrationShellModifiedActivity } from "../../activity-history/domain/activities/asset-administration-shell-modified.activity";
import { PolicyDeletedActivity } from "../../activity-history/domain/activities/policy-deleted.activity";
import { ColumnAddedActivity } from "../../activity-history/domain/activities/column-added.activity";
import { ColumnModifiedActivity } from "../../activity-history/domain/activities/column-modified.activity";
import { ColumnDeletedActivity } from "../../activity-history/domain/activities/column-deleted.activity";
import { ColumnAddedToGroupActivity } from "../../activity-history/domain/activities/column-added-to-group.activity";
import { ColumnModifiedInGroupActivity } from "../../activity-history/domain/activities/column-modified-in-group.activity";
import { ColumnDeletedFromGroupActivity } from "../../activity-history/domain/activities/column-deleted-from-group.activity";
import { ColumnMovedToGroupActivity } from "../../activity-history/domain/activities/column-moved-to-group.activity";
import { ColumnGroupCreatedActivity } from "../../activity-history/domain/activities/column-group-created.activity";
import { RowDeletedActivity } from "../../activity-history/domain/activities/row-deleted.activity";
import { SubmodelAddedActivity } from "../../activity-history/domain/activities/submodel-added.activity";
import { SubmodelDeletedActivity } from "../../activity-history/domain/activities/submodel-deleted.activity";
import { SubmodelElementRequest } from "./requests/submodel-element.request";
import { SubmodelElementPaginationResponse } from "./responses/submodel-element-pagination.response";
import { SubmodelElementResponse } from "./responses/submodel-element.response";
import { SubmodelPaginationResponse } from "./responses/submodel-pagination.response";
import { SubmodelResponse } from "./responses/submodel.response";
import { ValueResponse } from "./responses/value.response";
import { SubmodelRequest } from "./requests/submodel.request";
import { SubmodelElementListResponse } from "./responses/submodel-element-list.response";
import { SubmodelModificationRequest } from "./requests/submodel-modification.request";
import { ValueModificationRequest } from "./requests/value-modification.request";
import { SubmodelElementModificationRequest } from "./requests/submodel-element-modification.request";
import { MoveSubmodelElementRequest } from "./requests/move-submodel-element.request";
import { SubmodelElementMovedActivity } from "../../activity-history/domain/activities/submodel-element-moved.activity";
import { SubmodelMovedActivity } from "../../activity-history/domain/activities/submodel-moved.activity";
import { EnvironmentServiceEventBus } from "./event-bus/environment-service-event-bus";
import {
  DeleteSubmodelBaseObserver,
  SecurityDeletionObserver,
} from "./event-bus/delete-submodel-base-observer";
import {
  MoveSubmodelBaseObserver,
  SecurityMoveObserver,
} from "./event-bus/move-submodel-base-observer";
import { TransactionService } from "../../database/transaction.service";
import { AasAbility } from "../domain/security/aas-ability";

class SubmodelNotPartOfEnvironmentException extends BadRequestException {
  constructor(id: string) {
    super(`Environment has no submodel with id ${id}`);
  }
}

export type UserContext = {
  subject: SubjectAttributes;
  userId: string;
};

@Injectable()
export class EnvironmentService {
  private readonly logger = new Logger(EnvironmentService.name);
  private aasRepository: AasRepository;
  private submodelRepository: SubmodelRepository;
  private conceptDescriptionRepository: ConceptDescriptionRepository;

  constructor(
    aasRepository: AasRepository,
    submodelRepository: SubmodelRepository,
    conceptDescriptionRepository: ConceptDescriptionRepository,
    private transactionService: TransactionService,
    private activityRepository: ActivityRepository,
    private readonly mediaService: MediaService,
    @InjectConnection() private connection: Connection,
  ) {
    this.aasRepository = aasRepository;
    this.submodelRepository = submodelRepository;
    this.conceptDescriptionRepository = conceptDescriptionRepository;
  }

  async loadAbility(environment: Environment, subject: SubjectAttributes, userId?: string) {
    const security = await this.loadSecurity(environment);
    return security.defineAbilityForSubject(subject, userId);
  }

  private async loadSecurity(environment: Environment): Promise<Security> {
    const aas = await this.getFirstAssetAdministrationShell(environment);
    return aas.security;
  }

  async createEnvironment(
    environmentData: { assetAdministrationShells: AssetAdministrationShellCreateDto[] },
    isTemplate: boolean,
  ): Promise<Environment> {
    const environment = Environment.create({});
    if (environmentData.assetAdministrationShells.length > 1) {
      throw new BadRequestException("Multiple asset administration shells are not supported yet.");
    }
    const assetKind = isTemplate ? AssetKind.Type : AssetKind.Instance;
    const createIdAndAssetInformation = () => {
      const id = randomUUID();
      const assetInformation = AssetInformation.create({ assetKind, globalAssetId: id });
      return { id, assetInformation };
    };

    const assetAdministrationShells =
      environmentData.assetAdministrationShells.length > 0
        ? environmentData.assetAdministrationShells.map((aas) =>
            AssetAdministrationShell.create({
              ...createIdAndAssetInformation(),
              displayName: aas.displayName?.map(LanguageText.fromPlain),
              description: aas.description?.map(LanguageText.fromPlain),
            }),
          )
        : [AssetAdministrationShell.create({ ...createIdAndAssetInformation() })];
    const firstAas = assetAdministrationShells[0];
    await this.aasRepository.save(firstAas);
    environment.addAssetAdministrationShell(firstAas);

    return environment;
  }

  async deletePolicyBySubjectAndObject(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    object: IdShortPath,
    subject: SubjectAttributes,
    userContext: UserContext,
  ) {
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas
      .withTracking()
      .security.defineAbilityForSubject(userContext.subject, userContext.userId);
    aas.deletePolicyBySubjectAndObject(object, subject, { ability });

    const activity = PolicyDeletedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      aas,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.aasRepository.save(aas, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
    } finally {
      await session.endSession();
    }
  }

  async getAasShells(
    environment: Environment,
    pagination: Pagination,
    subject: SubjectAttributes,
  ): Promise<AssetAdministrationShellPaginationResponseDto> {
    const pages = pagination.nextPages(environment.assetAdministrationShells);
    const shells = await Promise.all(pages.map((p) => this.aasRepository.findOneOrFail(p)));
    const items = shells.map((s) => ({
      toPlain: () => {
        const ability = s.security.defineAbilityForSubject(subject);
        return s.toPlain({ ability });
      },
    }));
    return AssetAdministrationShellPaginationResponseDtoSchema.parse(
      PagingResult.create({ pagination, items }).toPlain(),
    );
  }

  async modifyAasShell(
    correlationId: string,
    digitalProductDocumentId: string,
    organizationId: string,
    environment: Environment,
    aasId: string,
    modification: AssetAdministrationShellModificationDto,
    userContext: UserContext,
  ): Promise<AssetAdministrationShellResponseDto> {
    const aas = await this.findAssetAdministrationShellByIdOrFail(environment, aasId);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);

    let submodelSecurityContext: SubmodelSecurityContext | undefined;
    if (modification.security) {
      const submodelMap = await this.submodelRepository.findByIds(environment.submodels);
      submodelSecurityContext = SubmodelSecurityContext.create({
        submodels: [...submodelMap.values()],
      });
    }

    const mediaIdsBefore = extractMediaIds([aas], []);
    aas.withTracking().modify(modification, {
      subject: userContext.subject,
      ability,
      submodelSecurityContext,
    });
    await this.assertNoForeignMediaIntroduced(
      mediaIdsBefore,
      extractMediaIds([aas], []),
      organizationId,
    );
    const activity = AssetAdministrationShellModifiedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      aas,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.aasRepository.save(aas, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return AssetAdministrationShellJsonSchema.parse(aas.toPlain({ ability }));
    } finally {
      await session.endSession();
    }
  }

  /**
   * Reject a modification that newly points the document at media another organization owns
   * (`Media.ownedByOrganizationId`). The permalink-gated media route refuses to serve such a
   * reference anyway, so fail fast at the write boundary instead of persisting a link that can
   * never resolve. Only ids introduced by this modification are checked — references the
   * document already held are not re-validated — and ids that resolve to no media record are
   * tolerated: a File value or thumbnail path is free-form per AAS and nothing can leak through
   * a dangling one.
   */
  private async assertNoForeignMediaIntroduced(
    mediaIdsBefore: string[],
    mediaIdsAfter: string[],
    organizationId: string,
  ): Promise<void> {
    const before = new Set(mediaIdsBefore);
    const introduced = mediaIdsAfter.filter((id) => !before.has(id));
    if (introduced.length === 0) {
      return;
    }
    const foreign = (await this.mediaService.findByIds(introduced)).filter(
      (media) => media.ownedByOrganizationId !== organizationId,
    );
    if (foreign.length > 0) {
      throw new ValueError(
        `Media ${foreign.map((media) => media.id).join(", ")} is not owned by this organization.`,
      );
    }
  }

  async getSubmodels(
    environment: Environment,
    pagination: Pagination,
    subject: SubjectAttributes,
    version: ApiVersionsDtoType,
  ): Promise<SubmodelPaginationResponseDto> {
    const pages = pagination.nextPages(environment.submodels);
    const submodels = await Promise.all(pages.map((p) => this.submodelRepository.findOneOrFail(p)));
    const ability = await this.loadAbility(environment, subject);
    const pagingResult = PagingResult.create({ pagination, items: submodels });
    return SubmodelPaginationResponse.create({ pagingResult, version, ability }).toJSON();
  }

  async modifySubmodel(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    modificationRequest: SubmodelModificationRequest,
    userContext: UserContext,
  ): Promise<SubmodelResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    submodel.modify(modificationRequest.toDomain(), { ability });

    const activity = SubmodelModifiedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelResponse.create({
        submodel,
        version: modificationRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async addSubmodelToEnvironment(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelRequest: SubmodelRequest,
    saveEnvironment: (options: DbSessionOptions) => Promise<void>,
    userContext: UserContext,
  ): Promise<SubmodelResponseDto> {
    const aas = await this.getFirstAssetAdministrationShell(environment);

    const submodel = environment.withTracking().addSubmodel(submodelRequest.toDomain());
    aas.withTracking().addSubmodel(submodel);
    const activity = SubmodelAddedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      aas,
      submodel,
      environment,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const options = { session };
        await saveEnvironment(options);
        await this.submodelRepository.save(submodel, options);
        await this.aasRepository.save(aas, options);
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], options);
        }
      });
      return SubmodelResponse.create({
        submodel,
        version: submodelRequest.version,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async deleteSubmodelFromEnvironment(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    saveEnvironment: (options: DbSessionOptions) => Promise<void>,
    userContext: UserContext,
    deleteObservers: DeleteSubmodelBaseObserver[],
  ): Promise<void> {
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const options = { session };
        // check permission (and mutate the in-memory environment) before any
        // destructive persistence, so a denial doesn't waste a delete + save
        environment.withTracking().deleteSubmodel(submodel, ability);

        await this.submodelRepository.deleteById(submodel.id, options);
        aas.withTracking().deleteSubmodel(submodel);
        await this.aasRepository.save(aas, options);

        await saveEnvironment(options);
        const activity = SubmodelDeletedActivity.create({
          digitalProductDocumentId,
          userId: userContext.userId,
          correlationId,
          aas,
          submodel,
          environment,
        });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], options);
        }
        for (const observer of deleteObservers) {
          await observer.onDelete({ pathToDelete: submodel.getIdShortPath() }, options);
        }
      });
    } finally {
      await session.endSession();
    }
  }

  async moveSubmodel(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    position: number,
    saveEnvironment: (options: DbSessionOptions) => Promise<void>,
    userContext: UserContext,
    version: ApiVersionsDtoType,
  ): Promise<SubmodelResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);

    environment.withTracking().moveSubmodel(submodel, position, ability);

    const activity = SubmodelMovedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      submodelId,
      environment,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const options = { session };
        await saveEnvironment(options);
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], options);
        }
      });
      return SubmodelResponse.create({ submodel, version, ability }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async deleteSubmodelElement(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    userContext: UserContext,
    deleteObservers: DeleteSubmodelBaseObserver[],
  ): Promise<void> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId.toString());
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);
    const eventBus = EnvironmentServiceEventBus.create({
      deleteObservers: [...deleteObservers, SecurityDeletionObserver.create({ aas })],
    });
    submodel.withTracking().deleteSubmodelElement(idShortPath, {
      ability,
      onDelete: (s) => eventBus.publishDeleteEvent({ pathToDelete: s.getIdShortPath() }),
    });
    const activity = SubmodelElementDeletedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      aas,
      submodel,
    });
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const options = { session };
        await eventBus.notify(options);
        await this.submodelRepository.save(submodel, options);
        await this.aasRepository.save(aas, options);
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], options);
        }
      });
    } finally {
      await session.endSession();
    }
  }

  private async findSubmodelByIdOrFail(
    environment: Environment,
    submodelId: string,
  ): Promise<Submodel> {
    if (environment.submodels.includes(submodelId)) {
      return await this.submodelRepository.findOneOrFail(submodelId);
    } else {
      throw new SubmodelNotPartOfEnvironmentException(submodelId);
    }
  }

  public async findAssetAdministrationShellByIdOrFail(
    environment: Environment,
    aasId: string,
  ): Promise<AssetAdministrationShell> {
    if (environment.assetAdministrationShells.includes(aasId)) {
      return await this.aasRepository.findOneOrFail(aasId);
    } else {
      throw new BadRequestException(
        `Environment has no asset administration shell with id ${aasId}`,
      );
    }
  }

  async getSubmodelById(
    environment: Environment,
    submodelId: string,
    subject: SubjectAttributes,
    version: ApiVersionsDtoType,
  ): Promise<SubmodelResponseDto> {
    const ability = await this.loadAbility(environment, subject);
    const result = await this.findSubmodelByIdOrFail(environment, submodelId);
    return SubmodelResponse.create({ submodel: result, version, ability }).toJSON();
  }

  async getSubmodelValue(
    environment: Environment,
    submodelId: string,
    subject: SubjectAttributes,
    version: ApiVersionsDtoType,
  ): Promise<ValueResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);

    const ability = await this.loadAbility(environment, subject);
    return ValueResponse.create({ submodel, version, ability }).toJSON();
  }

  async getSubmodelElements(
    environment: Environment,
    submodelId: string,
    pagination: Pagination,
    subject: SubjectAttributes,
    version: ApiVersionsDtoType,
  ): Promise<SubmodelElementPaginationResponseDto> {
    const ability = await this.loadAbility(environment, subject);
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const pages = pagination.nextPages(submodel.getSubmodelElements().map((e) => e.idShort));
    const submodelElements = submodel
      .getSubmodelElements()
      .filter((e) => pages.includes(e.idShort));
    const pagingResult = PagingResult.create({ pagination, items: submodelElements });
    return SubmodelElementPaginationResponse.create({ pagingResult, version, ability }).toJSON();
  }

  async addSubmodelElement(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    submodelElementBody: SubmodelElementRequest,
    userContext: UserContext,
    idShortPath?: IdShortPath,
  ): Promise<SubmodelElementResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    const submodelElement = submodel
      .withTracking()
      .addSubmodelElement(submodelElementBody.toDomain(), { idShortPath, ability });
    const activity = SubmodelElementAddedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      submodel,
    });
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementResponse.create({
        submodelElement,
        version: submodelElementBody.version,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async modifyValueOfMultipleSubmodels(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    modificationRequests: Map<string, ValueModificationRequest>,
    userContext: UserContext,
  ) {
    const submodels = [
      ...(await this.submodelRepository.findByIds(environment.submodels)).values(),
    ];
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    for (const [submodelIdentifier, valueRepresentation] of modificationRequests) {
      const submodel = submodels.find(
        (s) => s.idShort === submodelIdentifier || s.id === submodelIdentifier,
      );
      if (!submodel) {
        throw new NotFoundError(
          `Environment has no submodel with identifier "${submodelIdentifier}".`,
        );
      }
      await this.modifyValueOfSubmodelHelper(
        correlationId,
        digitalProductDocumentId,
        submodel,
        ability,
        valueRepresentation,
        userContext,
      );
    }
  }

  async modifyValueOfSubmodel(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    modificationRequest: ValueModificationRequest,
    userContext: UserContext,
  ) {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    return await this.modifyValueOfSubmodelHelper(
      correlationId,
      digitalProductDocumentId,
      submodel,
      ability,
      modificationRequest,
      userContext,
    );
  }

  async modifySubmodelElement(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    modificationRequest: SubmodelElementModificationRequest,
    idShortPath: IdShortPath,
    { subject, userId }: UserContext,
  ): Promise<SubmodelElementResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, subject, userId);
    const submodelElement = submodel.modifySubmodelElement(
      modificationRequest.toDomain(),
      idShortPath,
      {
        ability,
      },
    );
    const activity = SubmodelElementModifiedActivity.create({
      digitalProductDocumentId,
      userId,
      correlationId,
      submodel,
    });
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementResponse.create({
        submodelElement,
        version: modificationRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async modifyValueOfSubmodelElement(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    modificationRequest: ValueModificationRequest,
    idShortPath: IdShortPath,
    { subject, userId }: UserContext,
  ): Promise<SubmodelElementResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, subject, userId);
    const submodelElement = submodel.modifyValueOfSubmodelElement(
      modificationRequest.toDomain(),
      idShortPath,
      {
        ability,
      },
    );
    const activity = SubmodelElementValueModifiedActivity.create({
      digitalProductDocumentId,
      userId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementResponse.create({
        submodelElement,
        version: modificationRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async moveSubmodelElement(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    moveRequest: MoveSubmodelElementRequest,
    userContext: UserContext,
    moveObservers: MoveSubmodelBaseObserver[],
  ): Promise<SubmodelElementResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);
    const eventBus = EnvironmentServiceEventBus.create({
      moveObservers: [...moveObservers, SecurityMoveObserver.create({ aas })],
    });
    const { targetParentPath, position } = moveRequest.toDomain();
    const submodelElement = submodel
      .withTracking()
      .moveSubmodelElement(
        idShortPath,
        { path: targetParentPath, position },
        { ability, onMove: (oldPath, newPath) => eventBus.publishMoveEvent({ oldPath, newPath }) },
      );

    const activity = SubmodelElementMovedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const dbOptions = { session };
        await eventBus.notify(dbOptions);
        await this.submodelRepository.save(submodel, dbOptions);
        await this.aasRepository.save(aas, dbOptions);
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], dbOptions);
        }
      });
      return SubmodelElementResponse.create({
        submodelElement,
        version: moveRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async addColumn(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    columnRequest: SubmodelElementRequest,
    userContext: UserContext,
    position?: number,
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    const modifiedSubmodelElementList = submodel
      .withTracking()
      .addColumn(idShortPath, columnRequest.toDomain(), {
        position,
        ability,
      });

    const activity = ColumnAddedActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElementList,
        version: columnRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async modifyColumn(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    idShortOfColumn: string,
    modificationRequest: SubmodelElementModificationRequest,
    userContext: UserContext,
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    const modifiedSubmodelElement = submodel
      .withTracking()
      .modifyColumn(idShortPath, idShortOfColumn, modificationRequest.toDomain(), { ability });

    const activity = ColumnModifiedActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElement,
        version: modificationRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async reorderColumn(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    idShortOfColumn: string,
    groupIdShort: string | undefined,
    position: number,
    userContext: UserContext,
    version: ApiVersionsDtoType,
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    const modifiedSubmodelElementList = submodel
      .withTracking()
      .reorderColumn(idShortPath, idShortOfColumn, groupIdShort, position, { ability });

    const activity = SubmodelElementMovedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElementList,
        version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async deleteColumn(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    idShortOfColumn: string,
    userContext: UserContext,
    version: ApiVersionsDtoType,
    deleteObservers: DeleteSubmodelBaseObserver[],
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);
    const eventBus = EnvironmentServiceEventBus.create({
      deleteObservers: [...deleteObservers, SecurityDeletionObserver.create({ aas })],
    });
    const modifiedSubmodelElementList = submodel
      .withTracking()
      .deleteColumn(idShortPath, idShortOfColumn, {
        ability,
        onDelete: (s) => eventBus.publishDeleteEvent({ pathToDelete: s.getIdShortPath() }),
      });

    const activity = ColumnDeletedActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
      aas,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const dbOptions = { session };
        await eventBus.notify(dbOptions);
        await this.submodelRepository.save(submodel, dbOptions);
        await this.aasRepository.save(aas, dbOptions);
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], dbOptions);
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElementList,
        version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async addColumnToGroup(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    groupIdShort: string,
    columnRequest: SubmodelElementRequest,
    userContext: UserContext,
    position?: number,
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    const modifiedSubmodelElementList = submodel
      .withTracking()
      .addColumnToGroup(idShortPath, groupIdShort, columnRequest.toDomain(), { position, ability });

    const activity = ColumnAddedToGroupActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElementList,
        version: columnRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async modifyColumnInGroup(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    groupIdShort: string,
    idShortOfColumn: string,
    modificationRequest: SubmodelElementModificationRequest,
    userContext: UserContext,
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    const modifiedSubmodelElement = submodel
      .withTracking()
      .modifyColumnInGroup(
        idShortPath,
        groupIdShort,
        idShortOfColumn,
        modificationRequest.toDomain(),
        { ability },
      );

    const activity = ColumnModifiedInGroupActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElement,
        version: modificationRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async deleteColumnFromGroup(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    groupIdShort: string,
    idShortOfColumn: string,
    userContext: UserContext,
    version: ApiVersionsDtoType,
    moveObservers: MoveSubmodelBaseObserver[],
    deleteObservers: DeleteSubmodelBaseObserver[],
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);
    const eventBus = EnvironmentServiceEventBus.create({
      moveObservers: [...moveObservers, SecurityMoveObserver.create({ aas })],
      deleteObservers: [...deleteObservers, SecurityDeletionObserver.create({ aas })],
    });
    const modifiedSubmodelElementList = submodel
      .withTracking()
      .deleteColumnFromGroup(idShortPath, groupIdShort, idShortOfColumn, {
        ability,
        onMove: (oldPath, newPath) => eventBus.publishMoveEvent({ oldPath, newPath }),
        onDelete: (s) => eventBus.publishDeleteEvent({ pathToDelete: s.getIdShortPath() }),
      });

    const activity = ColumnDeletedFromGroupActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
      aas,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const dbOptions = { session };
        await eventBus.notify(dbOptions);
        await this.submodelRepository.save(submodel, dbOptions);
        await this.aasRepository.save(aas, dbOptions);
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], dbOptions);
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElementList,
        version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async moveColumnToGroup(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    groupIdShort: string,
    columnIdShort: string,
    userContext: UserContext,
    version: ApiVersionsDtoType,
    moveObservers: MoveSubmodelBaseObserver[],
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);
    const eventBus = EnvironmentServiceEventBus.create({
      moveObservers: [...moveObservers, SecurityMoveObserver.create({ aas })],
    });
    const modifiedSubmodelElementList = submodel
      .withTracking()
      .moveColumnToGroup(idShortPath, columnIdShort, groupIdShort, {
        ability,
        onMove: (oldPath, newPath) => eventBus.publishMoveEvent({ oldPath, newPath }),
      });

    const activity = ColumnMovedToGroupActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const dbOptions = { session };
        await eventBus.notify(dbOptions);
        await this.submodelRepository.save(submodel, dbOptions);
        await this.aasRepository.save(aas, dbOptions);
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], dbOptions);
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElementList,
        version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async createGroupFromColumn(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    columnIdShort: string,
    groupRequest: SubmodelElementRequest,
    userContext: UserContext,
    moveObservers: MoveSubmodelBaseObserver[],
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);
    const eventBus = EnvironmentServiceEventBus.create({
      moveObservers: [...moveObservers, SecurityMoveObserver.create({ aas })],
    });
    const modifiedSubmodelElementList = submodel
      .withTracking()
      .createGroupFromColumn(idShortPath, columnIdShort, groupRequest.toDomain(), {
        ability,
        onMove: (oldPath, newPath) => eventBus.publishMoveEvent({ oldPath, newPath }),
      });

    const activity = ColumnGroupCreatedActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
    });

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const dbOptions = { session };
        await eventBus.notify(dbOptions);
        await this.submodelRepository.save(submodel, { session });
        await this.aasRepository.save(aas, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElementList,
        version: groupRequest.version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async addRow(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    userContext: UserContext,
    position: number | undefined,
    version: ApiVersionsDtoType,
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, userContext.subject, userContext.userId);
    const modifiedSubmodelElement = submodel.withTracking().addRow(idShortPath, {
      position,
      ability,
    });
    const activity = RowAddedActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
    });
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.submodelRepository.save(submodel, { session });
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], { session });
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElement,
        version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async deleteRow(
    correlationId: string,
    digitalProductDocumentId: string,
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    idShortOfRow: string,
    userContext: UserContext,
    version: ApiVersionsDtoType,
    deleteObservers: DeleteSubmodelBaseObserver[],
  ): Promise<SubmodelElementListResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const aas = await this.getFirstAssetAdministrationShell(environment);
    const ability = aas.security.defineAbilityForSubject(userContext.subject, userContext.userId);
    const eventBus = EnvironmentServiceEventBus.create({
      deleteObservers: [...deleteObservers, SecurityDeletionObserver.create({ aas })],
    });
    const modifiedSubmodelElementList = submodel
      .withTracking()
      .deleteRow(idShortPath, idShortOfRow, {
        ability,
        onDelete: (s) => eventBus.publishDeleteEvent({ pathToDelete: s.getIdShortPath() }),
      });
    const session = await this.connection.startSession();

    const activity = RowDeletedActivity.create({
      userId: userContext.userId,
      digitalProductDocumentId,
      correlationId,
      submodel,
      aas,
    });

    try {
      await session.withTransaction(async () => {
        const dbOptions = { session };
        await eventBus.notify(dbOptions);
        await this.submodelRepository.save(submodel, dbOptions);
        await this.aasRepository.save(aas, dbOptions);
        if (!activity.isNoop()) {
          await this.activityRepository.createMany([activity], dbOptions);
        }
      });
      return SubmodelElementListResponse.create({
        submodelElement: modifiedSubmodelElementList,
        version,
        ability,
      }).toJSON();
    } finally {
      await session.endSession();
    }
  }

  async getSubmodelElementById(
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    subject: SubjectAttributes,
    version: ApiVersionsDtoType,
  ): Promise<SubmodelElementResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const submodelElement = submodel.findSubmodelElementOrFail(idShortPath);
    const ability = await this.loadAbility(environment, subject);
    return SubmodelElementResponse.create({ submodelElement, version, ability }).toJSON();
  }

  async getSubmodelElementValue(
    environment: Environment,
    submodelId: string,
    idShortPath: IdShortPath,
    subject: SubjectAttributes,
    version: ApiVersionsDtoType,
  ): Promise<ValueResponseDto> {
    const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
    const ability = await this.loadAbility(environment, subject);
    return ValueResponse.create({
      submodel,
      idShortPath,
      version,
      ability,
    }).toJSON();
  }

  async loadExpandedEnvironment(environment: Environment): Promise<ExpandedEnvironment> {
    const [shellMap, submodelMap, conceptDescriptionMap] = await Promise.all([
      this.aasRepository.findByIds(environment.assetAdministrationShells),
      this.submodelRepository.findByIds(environment.submodels),
      this.conceptDescriptionRepository.findByIds(environment.conceptDescriptions),
    ]);

    try {
      return ExpandedEnvironment.fromEnvironment(
        environment,
        shellMap,
        submodelMap,
        conceptDescriptionMap,
      );
    } catch (e) {
      this.logger.error(e instanceof Error ? e.message : e);
      throw e;
    }
  }

  async persistImportedEnvironment(
    shells: AssetAdministrationShell[],
    submodels: Submodel[],
    conceptDescriptions: ConceptDescription[],
    saveEntity: (options: DbSessionOptions) => Promise<void>,
  ): Promise<void> {
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const options = { session };
        for (const conceptDescription of conceptDescriptions) {
          await this.conceptDescriptionRepository.save(conceptDescription, options);
        }
        for (const submodel of submodels) {
          await this.submodelRepository.save(submodel, options);
        }
        for (const shell of shells) {
          await this.aasRepository.save(shell, options);
        }
        await saveEntity(options);
      });
    } finally {
      await session.endSession();
    }
  }

  async populateEnvironmentForPagingResult(
    pagingResult: PagingResult<Passport | Template>,
    populateOptions: PopulateOptions,
    subject: SubjectAttributes,
  ) {
    const ability = await this.loadAbility(pagingResult.items[0].environment, subject);
    const populatedItems = await Promise.all(
      pagingResult.items.map(
        async (i) =>
          await new DigitalProductPassportIdentifiableEnvironmentPopulateDecorator(
            i,
            this.aasRepository,
            this.submodelRepository,
            ability,
          ).populate(populateOptions),
      ),
    );
    return PagingResult.create({
      pagination: pagingResult.pagination,
      items: populatedItems,
      totalCount: pagingResult.totalCount,
    });
  }

  async copyEnvironment(
    environment: Environment,
    options?: { displayNameSuffix?: string },
  ): Promise<Environment> {
    const submodelsCopy: Submodel[] = [];
    for (const submodelId of environment.submodels) {
      const submodel = await this.findSubmodelByIdOrFail(environment, submodelId);
      const copy = submodel.copy();
      if (copy.isAllowed) {
        submodelsCopy.push(copy.value);
      }
    }
    const aasCopy = (await this.getFirstAssetAdministrationShell(environment)).copy(
      submodelsCopy,
      options?.displayNameSuffix,
    );
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.aasRepository.save(aasCopy, { session });
        await Promise.all(
          submodelsCopy.map((model) => this.submodelRepository.save(model, { session })),
        );
      });
    } finally {
      await session.endSession();
    }
    return Environment.create({
      assetAdministrationShells: [aasCopy.id],
      submodels: submodelsCopy.map((model) => model.id),
      conceptDescriptions: environment.conceptDescriptions,
    });
  }

  async deleteEnvironment(environment: Environment, options: DbSessionOptions): Promise<void> {
    for (const aasId of environment.assetAdministrationShells) {
      await this.aasRepository.deleteById(aasId, options);
    }
    for (const submodelId of environment.submodels) {
      await this.submodelRepository.deleteById(submodelId, options);
    }
    for (const conceptDescriptionId of environment.conceptDescriptions) {
      await this.conceptDescriptionRepository.deleteById(conceptDescriptionId, options);
    }
  }

  private async getFirstAssetAdministrationShell(
    environment: Environment,
  ): Promise<AssetAdministrationShell> {
    if (environment.assetAdministrationShells.length === 0) {
      throw new ValueError("No asset administration shell for environment.");
    }
    return await this.aasRepository.findOneOrFail(environment.assetAdministrationShells[0]);
  }

  private async modifyValueOfSubmodelHelper(
    correlationId: string,
    digitalProductDocumentId: string,
    submodel: Submodel,
    ability: AasAbility,
    modificationRequest: ValueModificationRequest,
    userContext: UserContext,
  ) {
    submodel.modifyValue(modificationRequest.toDomain(), { ability });

    const activity = SubmodelValueModifiedActivity.create({
      digitalProductDocumentId,
      userId: userContext.userId,
      correlationId,
      submodel,
    });

    return await this.transactionService.withTransaction(async (options) => {
      await this.submodelRepository.save(submodel, options);
      if (!activity.isNoop()) {
        await this.activityRepository.createMany([activity], options);
      }
      return SubmodelResponse.create({
        submodel,
        version: modificationRequest.version,
        ability,
      }).toJSON();
    });
  }
}
