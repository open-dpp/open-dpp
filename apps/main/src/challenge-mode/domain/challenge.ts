import { DisplayLanguageEnum } from "@open-dpp/dto";
import { z } from "zod";

/** Lower-case letters and digits in groups joined by single hyphens, so it can stand in a URL. */
const SlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be URL-safe");

const NonBlankTextSchema = z.string().trim().min(1);

/** Every text a Participant reads exists in every display language. */
const LocalizedTextSchema = z.record(DisplayLanguageEnum, NonBlankTextSchema);

/**
 * Passports made from a Template whose shell carries one of these `globalAssetId`s. The official
 * template files fix the id, and every Passport made from the Template copies it.
 */
const TemplateGlobalAssetIdsSchema = z.array(NonBlankTextSchema).min(1);

/** The idShorts from the submodel down to one element of a Passport. */
const ElementPathSchema = z.array(NonBlankTextSchema).min(1);

/** A text Property equal to `equals`, ignoring surrounding spaces and letter case. */
const ExpectedTextValueSchema = z.strictObject({
  type: z.literal("text"),
  path: ElementPathSchema,
  equals: NonBlankTextSchema,
});

/** A collection of `gramKilogramValue` and `gramKilogramUnit`, compared as a mass. */
const ExpectedMassValueSchema = z.strictObject({
  type: z.literal("mass"),
  path: ElementPathSchema,
  kilograms: z.number().positive(),
});

const ExpectedValueSchema = z.discriminatedUnion("type", [
  ExpectedTextValueSchema,
  ExpectedMassValueSchema,
]);
export type ExpectedValue = z.infer<typeof ExpectedValueSchema>;

const UserBoundConditionSchema = z.strictObject({
  kind: z.literal("user-bound"),
});
const UserEmailVerifiedConditionSchema = z.strictObject({
  kind: z.literal("user-email-verified"),
});
const OrganizationBoundConditionSchema = z.strictObject({
  kind: z.literal("organization-bound"),
});
const PassportCreatedConditionSchema = z.strictObject({
  kind: z.literal("passport-created"),
  templateGlobalAssetIds: TemplateGlobalAssetIdsSchema,
});
const PassportValuesConditionSchema = z.strictObject({
  kind: z.literal("passport-values"),
  templateGlobalAssetIds: TemplateGlobalAssetIdsSchema,
  values: z.array(ExpectedValueSchema).min(1),
});
/** Published or Archived: archiving is only possible after publishing. */
const PassportPublishedConditionSchema = z.strictObject({
  kind: z.literal("passport-published"),
  templateGlobalAssetIds: TemplateGlobalAssetIdsSchema,
});
const DataCarrierDownloadedConditionSchema = z.strictObject({
  kind: z.literal("data-carrier-downloaded"),
  templateGlobalAssetIds: TemplateGlobalAssetIdsSchema,
});

/**
 * What completes a Task by itself: one kind from a closed set, with that kind's parameters. Each
 * kind has exactly one checker in the Challenge Mode module.
 */
const TaskConditionSchema = z.discriminatedUnion("kind", [
  UserBoundConditionSchema,
  UserEmailVerifiedConditionSchema,
  OrganizationBoundConditionSchema,
  PassportCreatedConditionSchema,
  PassportValuesConditionSchema,
  PassportPublishedConditionSchema,
  DataCarrierDownloadedConditionSchema,
]);
export type TaskCondition = z.infer<typeof TaskConditionSchema>;

const CompletionByConditionSchema = z.strictObject({
  by: z.literal("condition"),
  condition: TaskConditionSchema,
});

/** The Participant marks the Task done. */
const CompletionByParticipantSchema = z.strictObject({
  by: z.literal("participant"),
});

const TaskCompletionSchema = z.discriminatedUnion("by", [
  CompletionByConditionSchema,
  CompletionByParticipantSchema,
]);
export type TaskCompletion = z.infer<typeof TaskCompletionSchema>;

const TaskSchema = z.strictObject({
  id: SlugSchema,
  goal: LocalizedTextSchema,
  completion: TaskCompletionSchema,
  /** Whether completing the Task asks for the optional ease rating. */
  asksForRating: z.boolean(),
});
export type Task = z.infer<typeof TaskSchema>;

/** The Participant starts on the sign-in page and creates the User and the Organization. */
const BeforeSignUpStartSchema = z.strictObject({
  kind: z.literal("before-sign-up"),
});

/** The Participant starts signed in, inside an Organization the start prepares. */
const PreparedOrganizationStartSchema = z.strictObject({
  kind: z.literal("prepared-organization"),
  organizationName: NonBlankTextSchema,
  /** Preparation fails unless the Organization holds a Template with one of these ids. */
  requiredTemplateGlobalAssetIds: TemplateGlobalAssetIdsSchema,
});

export type PreparedOrganizationStart = z.infer<typeof PreparedOrganizationStartSchema>;

const ChallengeStartSchema = z.discriminatedUnion("kind", [
  BeforeSignUpStartSchema,
  PreparedOrganizationStartSchema,
]);

const TasksSchema = z
  .array(TaskSchema)
  .min(1)
  .refine((tasks) => new Set(tasks.map((task) => task.id)).size === tasks.length, {
    message: "Task ids must be unique within a Challenge",
  });

/** Slugs of other pages under `/challenge/`, which no Challenge link may take. */
const RESERVED_CHALLENGE_SLUGS: ReadonlySet<string> = new Set(["withdraw"]);

export const ChallengeSchema = z.strictObject({
  /** The slug of the Challenge link, the same in every language. */
  id: SlugSchema.refine((slug) => !RESERVED_CHALLENGE_SLUGS.has(slug), {
    message: "is the path of another page under /challenge/",
  }),
  title: LocalizedTextSchema,
  brief: LocalizedTextSchema,
  start: ChallengeStartSchema,
  tasks: TasksSchema,
});
export type Challenge = z.infer<typeof ChallengeSchema>;
