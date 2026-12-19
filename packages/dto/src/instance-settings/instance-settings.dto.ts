import { z } from "zod";
import { PermalinkBaseUrlSchema } from "../shared/permalink-base-url.schema";
import {
  ChallengePrivacyNoticeUrlSchema,
  ChallengeRecordingControllerSchema,
  ChallengeReplayRetentionDaysSchema,
} from "./challenge-mode-settings.schema";

export const BooleanSettingsResponseDtoSchema = z.object({
  value: z.boolean(),
  locked: z.boolean().optional(),
});

export type BooleanSettingsResponseDto = z.infer<typeof BooleanSettingsResponseDtoSchema>;

export const StringSettingsResponseDtoSchema = z.object({
  value: z.string().nullable(),
  locked: z.boolean().optional(),
});

export type StringSettingsResponseDto = z.infer<typeof StringSettingsResponseDtoSchema>;

export const NumberSettingsResponseDtoSchema = z.object({
  value: z.number(),
  locked: z.boolean().optional(),
});

export type NumberSettingsResponseDto = z.infer<typeof NumberSettingsResponseDtoSchema>;

export const InstanceSettingsDtoSchema = z.object({
  id: z.string(),
  signupEnabled: BooleanSettingsResponseDtoSchema,
  organizationCreationEnabled: BooleanSettingsResponseDtoSchema,
  organizationCreationRequiresVerifiedEmail: BooleanSettingsResponseDtoSchema,
  permalinkBaseUrl: StringSettingsResponseDtoSchema,
  challengeModeEnabled: BooleanSettingsResponseDtoSchema,
  challengeRecordingController: StringSettingsResponseDtoSchema,
  challengePrivacyNoticeUrl: StringSettingsResponseDtoSchema,
  challengeReplayRetentionDays: NumberSettingsResponseDtoSchema,
  effectiveFallback: z.string(),
});

export type InstanceSettingsDto = z.infer<typeof InstanceSettingsDtoSchema>;

export const InstanceSettingsUpdateDtoSchema = z.object({
  signupEnabled: z.boolean().optional(),
  organizationCreationEnabled: z.boolean().optional(),
  organizationCreationRequiresVerifiedEmail: z.boolean().optional(),
  permalinkBaseUrl: PermalinkBaseUrlSchema.nullable().optional(),
  challengeModeEnabled: z.boolean().optional(),
  challengeRecordingController: ChallengeRecordingControllerSchema.nullable().optional(),
  challengePrivacyNoticeUrl: ChallengePrivacyNoticeUrlSchema.nullable().optional(),
  challengeReplayRetentionDays: ChallengeReplayRetentionDaysSchema.optional(),
});

export type InstanceSettingsUpdateDto = z.infer<typeof InstanceSettingsUpdateDtoSchema>;

/** Operator-configured legal documents; a link is absent when its URL is not configured. */
export const LegalLinksDtoSchema = z.object({
  privacyPolicyUrl: z.string().optional(),
  termsOfServiceUrl: z.string().optional(),
  imprintUrl: z.string().optional(),
});

export type LegalLinksDto = z.infer<typeof LegalLinksDtoSchema>;

export const PublicInstanceSettingsDtoSchema = z.object({
  signupEnabled: z.boolean(),
  organizationCreationEnabled: z.boolean().optional(),
  // Sent to signed-in users only: whoever is not an admin needs a verified email address to
  // create an organization.
  organizationCreationRequiresVerifiedEmail: z.boolean().optional(),
  usageManagementUrl: z.string().optional(),
  legalLinks: LegalLinksDtoSchema,
});

export type PublicInstanceSettingsDto = z.infer<typeof PublicInstanceSettingsDtoSchema>;
