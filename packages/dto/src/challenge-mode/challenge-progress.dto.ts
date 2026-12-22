import { z } from "zod";
import { CarrierExportFormatSchema } from "../permalinks/carrier-export.dto";
import { LocalizedTextDtoSchema } from "./localized-text.dto";

/** The ease of a Task: 1 = very difficult, 5 = very easy. */
const TaskRatingScoreDtoSchema = z.number().int().min(1).max(5);

export const TaskCompletesByDto = {
  /** The Task is ticked off by itself once the Participant reaches the goal. */
  CONDITION: "condition",
  /** The Participant says "I've done this". */
  PARTICIPANT: "participant",
} as const;
export const TaskCompletesByDtoEnum = z.enum(TaskCompletesByDto);
export type TaskCompletesByDtoType = z.infer<typeof TaskCompletesByDtoEnum>;

const VisibleTaskBaseDtoSchema = z.object({
  id: z.string(),
  goal: LocalizedTextDtoSchema,
  completesBy: TaskCompletesByDtoEnum,
});

/** The Task the Participant works on now. */
export const ActiveTaskDtoSchema = VisibleTaskBaseDtoSchema.extend({
  state: z.literal("active"),
});

/** A completed Task whose rating comes before the next goal. */
export const AwaitingRatingTaskDtoSchema = VisibleTaskBaseDtoSchema.extend({
  state: z.literal("awaiting-rating"),
});

/** The ease rating sent for a Task: a score from 1 (very difficult) to 5 (very easy) and/or a comment. */
export const TaskRatingDtoSchema = z.object({
  score: TaskRatingScoreDtoSchema.nullable(),
  comment: z.string().nullable(),
});
export type TaskRatingDto = z.infer<typeof TaskRatingDtoSchema>;

export const DoneTaskDtoSchema = VisibleTaskBaseDtoSchema.extend({
  state: z.literal("done"),
  /** The goal was met when the Task came up, so no rating was asked. */
  alreadyMet: z.boolean(),
  /** Null when the rating was skipped or never asked. */
  rating: TaskRatingDtoSchema.nullable(),
});

export const GivenUpTaskDtoSchema = VisibleTaskBaseDtoSchema.extend({
  state: z.literal("given-up"),
});

/** A Task the Participant can see; later Tasks stay hidden and are only counted. */
export const VisibleTaskDtoSchema = z.discriminatedUnion("state", [
  ActiveTaskDtoSchema,
  AwaitingRatingTaskDtoSchema,
  DoneTaskDtoSchema,
  GivenUpTaskDtoSchema,
]);
export type VisibleTaskDto = z.infer<typeof VisibleTaskDtoSchema>;

export const ChallengeSessionEndReasonDto = {
  FINISHED: "finished",
  WITHDRAWN: "withdrawn",
  SIGNED_OUT: "signed-out",
  REPLACED: "replaced",
  SWITCHED_OFF: "switched-off",
  FAILED: "failed",
  TIME_LIMIT: "time-limit",
} as const;
export const ChallengeSessionEndReasonDtoEnum = z.enum(ChallengeSessionEndReasonDto);
export type ChallengeSessionEndReasonDtoType = z.infer<typeof ChallengeSessionEndReasonDtoEnum>;

export const ChallengeSessionEndDtoSchema = z.object({
  at: z.iso.datetime(),
  reason: ChallengeSessionEndReasonDtoEnum,
});
export type ChallengeSessionEndDto = z.infer<typeof ChallengeSessionEndDtoSchema>;

/** What the dock shows: the Challenge Session of the browser that asked, computed from its outcomes. */
export const ChallengeProgressDtoSchema = z.object({
  challengeId: z.string(),
  title: LocalizedTextDtoSchema,
  brief: LocalizedTextDtoSchema,
  startedAt: z.iso.datetime(),
  /** The 3-hour limit, in real time. */
  timeLimitAt: z.iso.datetime(),
  /** Null while the Challenge Session runs. */
  end: ChallengeSessionEndDtoSchema.nullable(),
  /**
   * When the Replay, the Participant's name and every outcome were deleted: withdrawn by the
   * Participant or deleted by an instance admin. No Task is shown then. Null until then.
   */
  replayDeletedAt: z.iso.datetime().nullable(),
  /**
   * The deletion date promised at the start: by then the Replay, the Participant's name and every
   * outcome are gone, and the Challenge cookie expires.
   */
  deletionDate: z.iso.datetime(),
  /** Every Task of the Challenge, hidden ones included. */
  taskCount: z.number().int().min(1),
  /** The Tasks the Participant can see, in order: the n-th is Task n. None once deleted. */
  tasks: z.array(VisibleTaskDtoSchema),
  /** Every Task has ended, and no rating is pending. */
  finished: z.boolean(),
  /**
   * How far the Simulated Clock runs ahead of real time, in milliseconds: what the Participant's
   * moves add up to while the Challenge Session runs, and 0 once it has ended.
   */
  clockOffsetMs: z.number().int().min(0),
});
export type ChallengeProgressDto = z.infer<typeof ChallengeProgressDtoSchema>;

export const ClockStepDto = {
  HOUR: "hour",
  DAY: "day",
  WEEK: "week",
} as const;
export const ClockStepDtoEnum = z.enum(ClockStepDto);
export type ClockStepDtoType = z.infer<typeof ClockStepDtoEnum>;

/**
 * Moves the Simulated Clock forward by one step; the server decides how far. Strict, so the browser
 * can never name an offset of its own.
 */
export const ClockMoveRequestDtoSchema = z.strictObject({ step: ClockStepDtoEnum });
export type ClockMoveRequestDto = z.infer<typeof ClockMoveRequestDtoSchema>;

const RATING_COMMENT_MAX_LENGTH = 2000;

export const SentTaskRatingRequestDtoSchema = z
  .object({
    outcome: z.literal("sent"),
    score: TaskRatingScoreDtoSchema.optional(),
    comment: z.string().max(RATING_COMMENT_MAX_LENGTH).optional(),
  })
  .refine((rating) => rating.score !== undefined || Boolean(rating.comment?.trim()), {
    message: "A rating needs a score or a comment",
  });

export const SkippedTaskRatingRequestDtoSchema = z.object({ outcome: z.literal("skipped") });

/** The Participant's answer to the rating question: sent, or skipped. */
export const TaskRatingRequestDtoSchema = z.discriminatedUnion("outcome", [
  SentTaskRatingRequestDtoSchema,
  SkippedTaskRatingRequestDtoSchema,
]);
export type TaskRatingRequestDto = z.infer<typeof TaskRatingRequestDtoSchema>;

/** The client downloaded a Carrier Export; drawing the Data Carrier on screen sends nothing. */
export const CarrierExportDownloadedReportDtoSchema = z.object({
  kind: z.literal("data-carrier-downloaded"),
  permalinkId: z.string().min(1).max(100),
  format: CarrierExportFormatSchema,
});

/** What only the browser can tell the Challenge Session. A closed set of kinds. */
export const ChallengeReportDtoSchema = z.discriminatedUnion("kind", [
  CarrierExportDownloadedReportDtoSchema,
]);
export type ChallengeReportDto = z.infer<typeof ChallengeReportDtoSchema>;
