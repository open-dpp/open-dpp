import { Injectable } from "@nestjs/common";
import { IdShortPath } from "../../../aas/domain/common/id-short-path";
import { Property } from "../../../aas/domain/submodel-base/property";
import type { Submodel } from "../../../aas/domain/submodel-base/submodel";
import { AasRepository } from "../../../aas/infrastructure/aas.repository";
import { SubmodelRepository } from "../../../aas/infrastructure/submodel.repository";
import { UsersRepository } from "../../../identity/users/infrastructure/adapters/users.repository";
import type { Passport } from "../../../passports/domain/passport";
import { PassportRepository } from "../../../passports/infrastructure/passport.repository";
import { PermalinkRepository } from "../../../permalink/infrastructure/permalink.repository";
import type { TaskCondition } from "../../domain/challenge";
import type { ChallengeSession } from "../../domain/challenge-session";
import type { ReadStoredValue } from "../../domain/expected-value";
import { type ConditionFacts, NO_FACTS, type PassportFacts } from "../../domain/task-condition";

/** A Property's stored value at a path from the submodel's idShort down; null for anything else. */
function storedValueIn(submodels: readonly Submodel[]): ReadStoredValue {
  return ([submodelIdShort, ...elementPath]) => {
    const element = submodels
      .find((submodel) => submodel.idShort === submodelIdShort)
      ?.findSubmodelElement(IdShortPath.fromSegments(elementPath));
    return element instanceof Property ? element.value : null;
  };
}

const NO_VALUES: ReadStoredValue = () => null;

/**
 * Loads what the domain decides on about the Challenge Session's own User and Organization, through
 * the owning modules' repositories. It decides nothing and writes nothing.
 */
@Injectable()
export class ChallengeFactsReader {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passportRepository: PassportRepository,
    private readonly aasRepository: AasRepository,
    private readonly submodelRepository: SubmodelRepository,
    private readonly permalinkRepository: PermalinkRepository,
  ) {}

  /** The facts a condition decides on, loaded only as far as that condition needs them. */
  async conditionFactsFor(
    condition: TaskCondition,
    challengeSession: ChallengeSession,
  ): Promise<ConditionFacts> {
    switch (condition.kind) {
      case "user-bound":
      case "organization-bound":
        return NO_FACTS;
      case "user-email-verified":
        return { ...NO_FACTS, emailVerified: await this.isEmailVerified(challengeSession) };
      case "passport-created":
      case "passport-published":
        return { ...NO_FACTS, passports: await this.passportFactsOf(challengeSession, false) };
      case "passport-values":
        return { ...NO_FACTS, passports: await this.passportFactsOf(challengeSession, true) };
      case "data-carrier-downloaded":
        return {
          ...NO_FACTS,
          passports: await this.passportFactsOf(challengeSession, false),
          downloadedPassportIds: await this.passportIdsOf(challengeSession.downloadedPermalinkIds),
        };
    }
  }

  /** The Organization of the Passport behind a Permalink, if both exist. */
  async organizationOfPermalink(permalinkId: string): Promise<string | undefined> {
    const [passportId] = await this.passportIdsOf([permalinkId]);
    const passport = passportId ? await this.passportRepository.findOne(passportId) : undefined;
    return passport?.organizationId;
  }

  private async isEmailVerified({ userId }: ChallengeSession): Promise<boolean> {
    return userId !== undefined && (await this.usersRepository.isEmailVerified(userId)) === true;
  }

  /**
   * The Passports that may count: the query only narrows to the Organization's Passports made from
   * a Template since preparation; the domain decides which count.
   */
  private async passportFactsOf(
    { organizationId, preparedAt }: ChallengeSession,
    withValues: boolean,
  ): Promise<PassportFacts[]> {
    if (organizationId === undefined || preparedAt === undefined) {
      return [];
    }
    const passports = await this.passportRepository.findAllFromTemplateCreatedSince(
      organizationId,
      preparedAt,
    );
    const shells = await this.aasRepository.findByIds(
      passports.flatMap((passport) => passport.environment.assetAdministrationShells),
    );
    const submodels = withValues
      ? await this.submodelRepository.findByIds(
          passports.flatMap((passport) => passport.environment.submodels),
        )
      : new Map<string, Submodel>();
    return passports.map((passport) => ({
      id: passport.id,
      organizationId: passport.organizationId,
      templateId: passport.templateId,
      createdAt: passport.createdAt,
      shellAssetIds: passport.environment.assetAdministrationShells.flatMap(
        (shellId) => shells.get(shellId)?.assetInformation.globalAssetId ?? [],
      ),
      status: passport.getLastStatusChange().currentStatus,
      read: withValues ? storedValueIn(submodelsOf(passport, submodels)) : NO_VALUES,
    }));
  }

  /** The Passport behind each Permalink that still exists. */
  private async passportIdsOf(permalinkIds: readonly string[]): Promise<string[]> {
    const permalinks = await Promise.all(
      permalinkIds.map((permalinkId) => this.permalinkRepository.findOne(permalinkId)),
    );
    return permalinks.flatMap((permalink) => (permalink ? [permalink.passportId] : []));
  }
}

function submodelsOf(passport: Passport, submodels: ReadonlyMap<string, Submodel>): Submodel[] {
  return passport.environment.submodels.flatMap((id) => submodels.get(id) ?? []);
}
