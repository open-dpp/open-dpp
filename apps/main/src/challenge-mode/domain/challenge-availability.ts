import { ConflictError, NotFoundError } from "@open-dpp/exception";
import type { Challenge } from "./challenge";
import type { ConsentFacts } from "./consent-text";

/** Why a Challenge cannot start on this instance, in the order the start page names them. */
export type ChallengeUnavailableReason =
  | "challenge-mode-off"
  | "unknown-challenge"
  | "recording-not-set-up"
  | "sign-up-closed"
  | "organization-creation-closed";

export type ChallengeAvailability =
  | { available: true }
  | { available: false; reason: ChallengeUnavailableReason };

/** The instance settings a start depends on. */
export interface AvailabilitySettings {
  challengeModeEnabled: boolean;
  recordingController: string | null;
  privacyNoticeUrl: string | null;
  signupEnabled: boolean;
  organizationCreationEnabled: boolean;
}

/**
 * Whether the Challenge can start, or the first reason why not. A Challenge cannot start until the
 * consent can name who records and link their privacy notice. One that starts before sign-up needs
 * the Participant to sign up and create an Organization like anyone else; a prepared Organization
 * is made as a system action, which those settings do not govern.
 */
export function availabilityOf(
  challenge: Challenge | undefined,
  settings: AvailabilitySettings,
): ChallengeAvailability {
  if (!settings.challengeModeEnabled) {
    return { available: false, reason: "challenge-mode-off" };
  }
  if (!challenge) {
    return { available: false, reason: "unknown-challenge" };
  }
  if (!settings.recordingController || !settings.privacyNoticeUrl) {
    return { available: false, reason: "recording-not-set-up" };
  }
  if (challenge.start.kind === "before-sign-up") {
    if (!settings.signupEnabled) {
      return { available: false, reason: "sign-up-closed" };
    }
    if (!settings.organizationCreationEnabled) {
      return { available: false, reason: "organization-creation-closed" };
    }
  }
  return { available: true };
}

const RECORDING_NOT_SET_UP = "Recording is not set up on this instance";

/**
 * How the start refuses each reason: a setting an instance admin can change is a conflict with
 * this message; null answers as if nothing were there.
 */
const CONFLICT_MESSAGES: Record<ChallengeUnavailableReason, string | null> = {
  "challenge-mode-off": null,
  "unknown-challenge": null,
  "recording-not-set-up": RECORDING_NOT_SET_UP,
  "sign-up-closed": "Sign-up is closed on this instance",
  "organization-creation-closed": "Organization creation is closed on this instance",
};

/**
 * Refuses a start the availability rules out: while Challenge Mode is off and for an unknown
 * Challenge as if nothing were there (`NotFoundError`), for a setting that stands in the way with
 * a `ConflictError`.
 */
export function assertChallengeCanStart(
  challenge: Challenge | undefined,
  settings: AvailabilitySettings,
): asserts challenge is Challenge {
  const availability = availabilityOf(challenge, settings);
  if (availability.available) {
    return;
  }
  const conflict = CONFLICT_MESSAGES[availability.reason];
  if (conflict) {
    throw new ConflictError(conflict);
  }
  throw new NotFoundError();
}

/** The settings the consent text fills in, with the instance's withdrawal address. */
export interface ConsentSettings extends AvailabilitySettings {
  retentionDays: number;
  withdrawUrl: string;
}

/** The facts the consent names; without who records and their notice there is no consent. */
export function consentFactsOf(settings: ConsentSettings): ConsentFacts {
  const { recordingController, privacyNoticeUrl } = settings;
  if (!recordingController || !privacyNoticeUrl) {
    throw new ConflictError(RECORDING_NOT_SET_UP);
  }
  return {
    controller: recordingController,
    retentionDays: settings.retentionDays,
    withdrawUrl: settings.withdrawUrl,
    privacyNoticeUrl,
  };
}
