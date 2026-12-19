import { z } from "zod";

/** The longest name and address of whoever records, as the consent shows it. */
export const CHALLENGE_RECORDING_CONTROLLER_MAX_LENGTH = 200;

/**
 * Whoever records Challenge Sessions: the controller the consent names, on one line and the same
 * in every language, e.g. "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden, privacy@nordwerk.example".
 */
export const ChallengeRecordingControllerSchema = z
  .string()
  .trim()
  .min(1)
  .max(CHALLENGE_RECORDING_CONTROLLER_MAX_LENGTH)
  .refine((value) => !/[\r\n]/.test(value), { message: "must be a single line" });

/** The operator's own privacy notice for Challenge Sessions, linked from the consent. */
export const ChallengePrivacyNoticeUrlSchema = z.url({ protocol: /^https?$/ }).max(2048);

/** The fewest and most days a Replay may be kept. */
export const CHALLENGE_REPLAY_RETENTION_DAYS_MIN = 1;
export const CHALLENGE_REPLAY_RETENTION_DAYS_MAX = 365;

/** How many days a Replay and everything about its Participant are kept: whole days only. */
export const ChallengeReplayRetentionDaysSchema = z
  .number()
  .int()
  .min(CHALLENGE_REPLAY_RETENTION_DAYS_MIN)
  .max(CHALLENGE_REPLAY_RETENTION_DAYS_MAX);
