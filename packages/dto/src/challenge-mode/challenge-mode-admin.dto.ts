import { z } from "zod";
import { DisplayLanguageEnum } from "../users/display-language.dto";

/** A Challenge as the Challenge Mode admin page lists it. */
export const ChallengeSummaryDtoSchema = z.object({
  id: z.string().meta({
    description: "The slug of the Challenge link `/challenge/<id>`",
    example: "first-passport",
  }),
  title: z.record(DisplayLanguageEnum, z.string()),
});
export type ChallengeSummaryDto = z.infer<typeof ChallengeSummaryDtoSchema>;

export const AccessCodeStateDto = {
  UNUSED: "unused",
  USED: "used",
  EXPIRED: "expired",
} as const;

export const AccessCodeStateDtoEnum = z.enum(AccessCodeStateDto).meta({
  description: "Unused until it starts a Challenge Session or expires 7 days after it was issued",
  example: AccessCodeStateDto.UNUSED,
});
export type AccessCodeStateDtoType = z.infer<typeof AccessCodeStateDtoEnum>;

/** An Access Code as the list shows it: never the code itself, only its first four characters. */
export const AccessCodeDtoSchema = z.object({
  id: z.string(),
  challengeId: z.string(),
  hint: z.string().meta({
    description: "The first four characters of the code",
    example: "K7MQ",
  }),
  issuedAt: z.iso.datetime(),
  /** Null once the issuing admin's account is deleted. */
  issuedByName: z.string().nullable(),
  expiresAt: z.iso.datetime(),
  state: AccessCodeStateDtoEnum,
  /** When the code started its Challenge Session; null while it is unused or expired. */
  usedAt: z.iso.datetime().nullable(),
});
export type AccessCodeDto = z.infer<typeof AccessCodeDtoSchema>;

/** The answer to issuing: the only time the code itself is shown. */
export const IssuedAccessCodeDtoSchema = AccessCodeDtoSchema.extend({
  code: z.string().meta({
    description: "The code to hand to the Participant, shown only in this answer",
    example: "K7MQ-4XRT",
  }),
});
export type IssuedAccessCodeDto = z.infer<typeof IssuedAccessCodeDtoSchema>;

export const IssueAccessCodeDtoSchema = z.object({
  challengeId: z.string().min(1),
});
export type IssueAccessCodeDto = z.infer<typeof IssueAccessCodeDtoSchema>;
