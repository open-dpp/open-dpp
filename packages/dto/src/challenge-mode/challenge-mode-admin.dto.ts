import { z } from "zod";
import { DisplayLanguageEnum } from "../users/display-language.dto";
import { ChallengeSessionEndDtoSchema, TaskRatingDtoSchema } from "./challenge-progress.dto";
import { LocalizedTextDtoSchema } from "./localized-text.dto";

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

export const ReplayDeleterDto = {
  /** The Participant withdrew. */
  PARTICIPANT: "participant",
  /** An instance admin deleted the Replay. */
  ADMIN: "admin",
} as const;
export const ReplayDeleterDtoEnum = z.enum(ReplayDeleterDto);
export type ReplayDeleterDtoType = z.infer<typeof ReplayDeleterDtoEnum>;

/** When and by whom a Challenge Session's Replay, Participant name and Task outcomes were deleted. */
export const ReplayDeletionDtoSchema = z.object({
  at: z.iso.datetime(),
  by: ReplayDeleterDtoEnum,
});
export type ReplayDeletionDto = z.infer<typeof ReplayDeletionDtoSchema>;

export const ChallengeSessionTaskOutcomeDto = {
  /** Completed by a check of its goal. */
  DONE: "done",
  /** The Participant said "I've done this". */
  MARKED_DONE: "marked-done",
  GIVEN_UP: "given-up",
  /** The Task the Participant was on when the session ended, or is on while it runs. */
  ACTIVE: "active",
  NOT_REACHED: "not-reached",
} as const;
export const ChallengeSessionTaskOutcomeDtoEnum = z.enum(ChallengeSessionTaskOutcomeDto);
export type ChallengeSessionTaskOutcomeDtoType = z.infer<typeof ChallengeSessionTaskOutcomeDtoEnum>;

/** The ease rating the Participant sent: a score from 1 to 5, a comment, or both. */
export const SentChallengeSessionTaskRatingDtoSchema = TaskRatingDtoSchema.extend({
  outcome: z.literal("sent"),
});

/** The Participant skipped the rating question. */
export const SkippedChallengeSessionTaskRatingDtoSchema = z.object({
  outcome: z.literal("skipped"),
});

export const ChallengeSessionTaskRatingDtoSchema = z.discriminatedUnion("outcome", [
  SentChallengeSessionTaskRatingDtoSchema,
  SkippedChallengeSessionTaskRatingDtoSchema,
]);
export type ChallengeSessionTaskRatingDto = z.infer<typeof ChallengeSessionTaskRatingDtoSchema>;

/** One Task of a Challenge Session: a section of the Replay's timeline, in server time. */
export const ChallengeSessionTaskDtoSchema = z.object({
  id: z.string(),
  goal: LocalizedTextDtoSchema,
  outcome: ChallengeSessionTaskOutcomeDtoEnum,
  /** Null for a Task never reached. */
  cameUpAt: z.iso.datetime().nullable(),
  /** When it was completed or given up; null while active or never reached. */
  endedAt: z.iso.datetime().nullable(),
  /** Completed because the goal was met when it came up, so no rating was asked. */
  alreadyMet: z.boolean(),
  /** The answer to the rating question; null when none was asked or given. */
  rating: ChallengeSessionTaskRatingDtoSchema.nullable(),
});
export type ChallengeSessionTaskDto = z.infer<typeof ChallengeSessionTaskDtoSchema>;

/** A move of the Simulated Clock: at real time `at`, ahead of real time by `offsetMs` from then. */
export const ClockMoveDtoSchema = z.object({
  at: z.iso.datetime(),
  offsetMs: z.number().int().min(1),
});
export type ClockMoveDto = z.infer<typeof ClockMoveDtoSchema>;

/** The Challenge Session a used Access Code started: what its row and its Replay view show. */
export const AccessCodeChallengeSessionDtoSchema = z.object({
  id: z.string(),
  /** The name given at the start; null once the Replay is deleted. */
  participantName: z.string().nullable(),
  startedAt: z.iso.datetime(),
  /** Null while the session runs; once its 3-hour limit has passed, that is its end. */
  end: ChallengeSessionEndDtoSchema.nullable(),
  /** By then everything about the Participant is deleted. */
  deletionDate: z.iso.datetime(),
  /** Whether any part of the Replay arrived. */
  recorded: z.boolean(),
  /** Null until the Replay is deleted. */
  replayDeletion: ReplayDeletionDtoSchema.nullable(),
  /** Every Task of the Challenge, in order. None once the Replay is deleted. */
  tasks: z.array(ChallengeSessionTaskDtoSchema),
  /** The Participant's moves of the Simulated Clock, in order. None once the Replay is deleted. */
  clockMoves: z.array(ClockMoveDtoSchema),
});
export type AccessCodeChallengeSessionDto = z.infer<typeof AccessCodeChallengeSessionDtoSchema>;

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
  /** The Challenge Session the code started; null while it is unused or expired. */
  challengeSession: AccessCodeChallengeSessionDtoSchema.nullable(),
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
