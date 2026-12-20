import { z } from "zod";
import { DisplayLanguageEnum } from "../users/display-language.dto";
import { LocalizedTextDtoSchema } from "./localized-text.dto";

/** One point of the consent, e.g. what is recorded, with its label set in bold. */
export const ConsentItemDtoSchema = z.object({ label: z.string(), text: z.string() });
export type ConsentItemDto = z.infer<typeof ConsentItemDtoSchema>;

/** The link to the operator's own privacy notice. */
export const PrivacyNoticeLinkDtoSchema = z.object({ label: z.string(), url: z.string() });
export type PrivacyNoticeLinkDto = z.infer<typeof PrivacyNoticeLinkDtoSchema>;

/** The consent text with the operator, the retention period and the withdrawal address filled in. */
export const ConsentTextDtoSchema = z.object({
  title: z.string(),
  purpose: z.string(),
  items: z.array(ConsentItemDtoSchema),
  privacyNotice: PrivacyNoticeLinkDtoSchema,
  checkbox: z.string(),
});
export type ConsentTextDto = z.infer<typeof ConsentTextDtoSchema>;

export const ChallengeUnavailableReasonDto = {
  CHALLENGE_MODE_OFF: "challenge-mode-off",
  UNKNOWN_CHALLENGE: "unknown-challenge",
  RECORDING_NOT_SET_UP: "recording-not-set-up",
  SIGN_UP_CLOSED: "sign-up-closed",
  ORGANIZATION_CREATION_CLOSED: "organization-creation-closed",
} as const;
export const ChallengeUnavailableReasonDtoEnum = z.enum(ChallengeUnavailableReasonDto);
export type ChallengeUnavailableReasonDtoType = z.infer<typeof ChallengeUnavailableReasonDtoEnum>;

export const ChallengeAvailableDtoSchema = z.object({ available: z.literal(true) });
export type ChallengeAvailableDto = z.infer<typeof ChallengeAvailableDtoSchema>;

export const ChallengeUnavailableDtoSchema = z.object({
  available: z.literal(false),
  reason: ChallengeUnavailableReasonDtoEnum,
});
export type ChallengeUnavailableDto = z.infer<typeof ChallengeUnavailableDtoSchema>;

export const ChallengeAvailabilityStateDtoSchema = z.discriminatedUnion("available", [
  ChallengeAvailableDtoSchema,
  ChallengeUnavailableDtoSchema,
]);
export type ChallengeAvailabilityStateDto = z.infer<typeof ChallengeAvailabilityStateDtoSchema>;

/** A Challenge Session running in the browser that asked, read from its Challenge cookie. */
export const RunningChallengeSessionDtoSchema = z.object({
  challengeId: z.string(),
  title: LocalizedTextDtoSchema,
  startedAt: z.iso.datetime(),
});
export type RunningChallengeSessionDto = z.infer<typeof RunningChallengeSessionDtoSchema>;

export const ChallengeStartKindDto = {
  /** On the sign-in page: the Participant creates the User and the Organization. */
  BEFORE_SIGN_UP: "before-sign-up",
  /** Signed in, inside an Organization the start prepares. */
  PREPARED_ORGANIZATION: "prepared-organization",
} as const;
export const ChallengeStartKindDtoEnum = z.enum(ChallengeStartKindDto).meta({
  description: "Where the Participant starts",
  example: ChallengeStartKindDto.PREPARED_ORGANIZATION,
});
export type ChallengeStartKindDtoType = z.infer<typeof ChallengeStartKindDtoEnum>;

/** What the start page learns about a Challenge link before anyone types. */
export const ChallengeAvailabilityDtoSchema = z.object({
  challengeId: z.string(),
  /** Null for an unknown Challenge. */
  title: LocalizedTextDtoSchema.nullable(),
  /** Null for an unknown Challenge. */
  startKind: ChallengeStartKindDtoEnum.nullable(),
  availability: ChallengeAvailabilityStateDtoSchema,
  /** The consent text in every language; null while the Challenge can't start. */
  consent: z.record(DisplayLanguageEnum, ConsentTextDtoSchema).nullable(),
  runningSession: RunningChallengeSessionDtoSchema.nullable(),
});
export type ChallengeAvailabilityDto = z.infer<typeof ChallengeAvailabilityDtoSchema>;

const PARTICIPANT_NAME_MAX_LENGTH = 60;
/** Room for a code typed with spaces; the backend reads it leniently. */
const TYPED_ACCESS_CODE_MAX_LENGTH = 32;

/**
 * An Access Code as the Participant typed it. Its format is not checked here: every code that
 * isn't valid gets the same answer.
 */
export const TypedAccessCodeDtoSchema = z.string().max(TYPED_ACCESS_CODE_MAX_LENGTH).meta({
  description: "As typed: case, spaces and the hyphen do not matter",
  example: "K7MQ-4XRT",
});

export const StartChallengeSessionDtoSchema = z.object({
  challengeId: z.string().min(1),
  participantName: z.string().trim().min(1).max(PARTICIPANT_NAME_MAX_LENGTH).meta({
    description: "Any name or alias",
    example: "Mara L.",
  }),
  accessCode: TypedAccessCodeDtoSchema,
  /** There is no Challenge Session without consent to the recording. */
  consent: z.literal(true),
  /** The session's language: the consent stored, and the throwaway User's language. */
  language: DisplayLanguageEnum,
});
export type StartChallengeSessionDto = z.infer<typeof StartChallengeSessionDtoSchema>;

/** Where the Participant goes once the Challenge Session has started. */
/** First Passport: the prepared Organization's Passports list. */
export const PassportsLandingDtoSchema = z.object({
  kind: z.literal("passports"),
  organizationId: z.string(),
});
export type PassportsLandingDto = z.infer<typeof PassportsLandingDtoSchema>;

/** Onboarding: the sign-in page, before any User exists. */
export const SignInLandingDtoSchema = z.object({ kind: z.literal("sign-in") });
export type SignInLandingDto = z.infer<typeof SignInLandingDtoSchema>;

export const ChallengeLandingDtoSchema = z.discriminatedUnion("kind", [
  PassportsLandingDtoSchema,
  SignInLandingDtoSchema,
]);
export type ChallengeLandingDto = z.infer<typeof ChallengeLandingDtoSchema>;

export const StartedChallengeSessionDtoSchema = z.object({
  landing: ChallengeLandingDtoSchema,
});
export type StartedChallengeSessionDto = z.infer<typeof StartedChallengeSessionDtoSchema>;
