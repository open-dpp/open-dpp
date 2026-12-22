import { z } from "zod";

const IdSchema = z.string().trim().min(1);

/** The throwaway or signed-up User of the Challenge Session, with the time it was bound. */
const UserBoundEntrySchema = z.strictObject({
  kind: z.literal("user-bound"),
  at: z.date(),
  userId: IdSchema,
});

/** The prepared or the Participant's own Organization, with the time it was bound. */
const OrganizationBoundEntrySchema = z.strictObject({
  kind: z.literal("organization-bound"),
  at: z.date(),
  organizationId: IdSchema,
});

/**
 * A check first saw the Task's goal met. `alreadyMet`: the goal was met when the Task came up, so
 * the Participant never saw it and no rating is asked.
 */
const TaskCompletedEntrySchema = z.strictObject({
  kind: z.literal("task-completed"),
  at: z.date(),
  taskId: IdSchema,
  alreadyMet: z.boolean(),
});
export type TaskCompletedEntry = z.infer<typeof TaskCompletedEntrySchema>;

/** The Participant said "I've done this" on a Task they mark done. */
const TaskMarkedDoneEntrySchema = z.strictObject({
  kind: z.literal("task-marked-done"),
  at: z.date(),
  taskId: IdSchema,
});

const TaskGivenUpEntrySchema = z.strictObject({
  kind: z.literal("task-given-up"),
  at: z.date(),
  taskId: IdSchema,
});
export type TaskGivenUpEntry = z.infer<typeof TaskGivenUpEntrySchema>;

const RATING_COMMENT_MAX_LENGTH = 2000;

/** The ease rating of a completed Task: 1 = very difficult, 5 = very easy, and/or a comment. */
const RatingSentEntrySchema = z
  .strictObject({
    kind: z.literal("rating-sent"),
    at: z.date(),
    taskId: IdSchema,
    score: z.number().int().min(1).max(5).optional(),
    comment: z.string().trim().min(1).max(RATING_COMMENT_MAX_LENGTH).optional(),
  })
  .refine((entry) => entry.score !== undefined || entry.comment !== undefined, {
    message: "A rating holds a score, a comment or both",
  });
export type RatingSentEntry = z.infer<typeof RatingSentEntrySchema>;

const RatingSkippedEntrySchema = z.strictObject({
  kind: z.literal("rating-skipped"),
  at: z.date(),
  taskId: IdSchema,
});

const DataCarrierFormatEnum = z.enum(["svg", "png"]);

/** The client reported that a Data Carrier file of this Permalink was downloaded. */
const DataCarrierDownloadedEntrySchema = z.strictObject({
  kind: z.literal("data-carrier-downloaded"),
  at: z.date(),
  permalinkId: IdSchema,
  format: DataCarrierFormatEnum,
});
export type DataCarrierDownloadedEntry = z.infer<typeof DataCarrierDownloadedEntrySchema>;

/**
 * The Participant moved the Simulated Clock forward. `at` is real time; `offsetMs` is how far the
 * clock runs ahead of real time after the move.
 */
const ClockMovedEntrySchema = z.strictObject({
  kind: z.literal("clock-moved"),
  at: z.date(),
  offsetMs: z.number().int().positive(),
});
export type ClockMovedEntry = z.infer<typeof ClockMovedEntrySchema>;

/** What happened in a Challenge Session. Entries are only ever appended, never changed. */
export const ChallengeSessionEntrySchema = z.discriminatedUnion("kind", [
  UserBoundEntrySchema,
  OrganizationBoundEntrySchema,
  TaskCompletedEntrySchema,
  TaskMarkedDoneEntrySchema,
  TaskGivenUpEntrySchema,
  RatingSentEntrySchema,
  RatingSkippedEntrySchema,
  DataCarrierDownloadedEntrySchema,
  ClockMovedEntrySchema,
]);
export type ChallengeSessionEntry = z.infer<typeof ChallengeSessionEntrySchema>;

/** An entry about one Task. */
export type TaskEntry = Extract<ChallengeSessionEntry, { taskId: string }>;

/** The entries that complete a Task: by a check or by the Participant's done mark. */
export const TASK_COMPLETION_KINDS = ["task-completed", "task-marked-done"] as const;
export type TaskCompletionEntry = Extract<
  TaskEntry,
  { kind: (typeof TASK_COMPLETION_KINDS)[number] }
>;

/** The goal was met when the Task came up, so the Participant never saw it and no rating is asked. */
export function isAlreadyMet(completion: TaskCompletionEntry): boolean {
  return completion.kind === "task-completed" && completion.alreadyMet;
}

export const TASK_GIVEN_UP_KINDS = ["task-given-up"] as const;

/** The entries that answer a Task's rating question: sent or skipped. */
export const TASK_RATING_KINDS = ["rating-sent", "rating-skipped"] as const;
export type TaskRatingEntry = Extract<TaskEntry, { kind: (typeof TASK_RATING_KINDS)[number] }>;
