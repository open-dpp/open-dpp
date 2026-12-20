import type { DigitalProductDocumentStatusType } from "../../digital-product-document/domain/digital-product-document-status";
import type { TaskCondition } from "./challenge";
import type { ChallengeSession } from "./challenge-session";
import { meetsExpectedValue, type ReadStoredValue } from "./expected-value";

/** What a condition decides on about one Passport, as its owning modules store it. */
export interface PassportFacts {
  id: string;
  organizationId: string;
  templateId: string | null;
  createdAt: Date;
  /** The `globalAssetId` of each of the Passport's shells that carries one. */
  shellAssetIds: readonly string[];
  status: DigitalProductDocumentStatusType;
  /** Its stored values; read only where a condition asks for values. */
  read: ReadStoredValue;
}

/**
 * What a condition decides on beyond the Challenge Session itself, loaded by the application from
 * the owning modules. A condition needs only some of it; the rest stays as in `NO_FACTS`.
 */
export interface ConditionFacts {
  /** Whether the bound User's email address is verified. */
  emailVerified: boolean;
  /** The Passports that may count. */
  passports: readonly PassportFacts[];
  /** The Passports whose Permalinks the Participant reported as downloaded. */
  downloadedPassportIds: readonly string[];
}

export const NO_FACTS: ConditionFacts = {
  emailVerified: false,
  passports: [],
  downloadedPassportIds: [],
};

/**
 * A Passport counts when it belongs to the Challenge Session's Organization, was made from a
 * Template no earlier than the start finished preparing, and has a shell that carries one of the
 * asset ids. A Passport made from a duplicate of that Template counts too: the duplicate keeps the
 * id. Passports made before, such as sample Passports, never count.
 */
function countingPassports(
  challengeSession: ChallengeSession,
  passports: readonly PassportFacts[],
  templateGlobalAssetIds: readonly string[],
): PassportFacts[] {
  const { organizationId, preparedAt } = challengeSession;
  if (organizationId === undefined || preparedAt === undefined) {
    return [];
  }
  return passports.filter(
    (passport) =>
      passport.organizationId === organizationId &&
      passport.templateId !== null &&
      passport.createdAt >= preparedAt &&
      passport.shellAssetIds.some((assetId) => templateGlobalAssetIds.includes(assetId)),
  );
}

/**
 * Whether a Task's condition is met in the Challenge Session's own User and Organization. "The
 * passport" of a Task means any counting Passport, not one carried from Task to Task.
 */
export function isConditionMet(
  condition: TaskCondition,
  challengeSession: ChallengeSession,
  facts: ConditionFacts,
): boolean {
  switch (condition.kind) {
    case "user-bound":
      return challengeSession.userId !== undefined;
    case "user-email-verified":
      // Without a bound User, for example after the first Task was given up, it is never met
      return challengeSession.userId !== undefined && facts.emailVerified;
    case "organization-bound":
      return challengeSession.organizationId !== undefined;
    case "passport-created":
      return (
        countingPassports(challengeSession, facts.passports, condition.templateGlobalAssetIds)
          .length > 0
      );
    case "passport-values":
      // One Passport holds every value, not each value some Passport
      return countingPassports(
        challengeSession,
        facts.passports,
        condition.templateGlobalAssetIds,
      ).some((passport) =>
        condition.values.every((value) => meetsExpectedValue(value, passport.read)),
      );
    case "passport-published":
      // Archiving is only possible after publishing, and restoring goes back to Published
      return countingPassports(
        challengeSession,
        facts.passports,
        condition.templateGlobalAssetIds,
      ).some((passport) => passport.status === "Published" || passport.status === "Archived");
    case "data-carrier-downloaded":
      // In either format, whichever Task was active when it was reported
      return countingPassports(
        challengeSession,
        facts.passports,
        condition.templateGlobalAssetIds,
      ).some((passport) => facts.downloadedPassportIds.includes(passport.id));
  }
}
