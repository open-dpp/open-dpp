import { ConflictError, NotFoundError } from "@open-dpp/exception";
import type { Challenge } from "./challenge";
import type { ConsentFacts } from "./consent-text";

/** Why a Challenge cannot start on this instance, in the order the start page names them. */
export type ChallengeUnavailableReason =
  | "challenge-mode-off"
  | "unknown-challenge"
  | "recording-not-set-up";

export type ChallengeAvailability =
  | { available: true }
  | { available: false; reason: ChallengeUnavailableReason };

/** The instance settings a start depends on. */
export interface AvailabilitySettings {
  challengeModeEnabled: boolean;
  recordingController: string | null;
  privacyNoticeUrl: string | null;
}

/**
 * Whether the Challenge can start, or the first reason why not. A Challenge cannot start until the
 * consent can name who records and link their privacy notice.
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
  return { available: true };
}

/**
 * Refuses a start the availability rules out: while Challenge Mode is off and for an unknown
 * Challenge as if nothing were there (`NotFoundError`), while recording isn't set up with a
 * `ConflictError`.
 */
export function assertChallengeCanStart(
  challenge: Challenge | undefined,
  settings: AvailabilitySettings,
): asserts challenge is Challenge {
  const availability = availabilityOf(challenge, settings);
  if (availability.available) {
    return;
  }
  if (availability.reason === "recording-not-set-up") {
    throw new ConflictError("Recording is not set up on this instance");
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
    throw new ConflictError("Recording is not set up on this instance");
  }
  return {
    controller: recordingController,
    retentionDays: settings.retentionDays,
    withdrawUrl: settings.withdrawUrl,
    privacyNoticeUrl,
  };
}
