import { randomUUID } from "node:crypto";
import { DisplayLanguageEnum, type DisplayLanguageType } from "@open-dpp/dto";
import { ConflictError, NotFoundError, ValueError } from "@open-dpp/exception";
import { z } from "zod";
import type { Challenge, Task, TaskCompletion } from "./challenge";
import {
  type ChallengeProgress,
  type TaskProgress,
  type WalkedTaskProgress,
  walkProgress,
} from "./challenge-progress";
import {
  type ChallengeSessionEntry,
  ChallengeSessionEntrySchema,
  type ClockMovedEntry,
  type DataCarrierDownloadedEntry,
  type RatingSentEntry,
  type TaskCompletedEntry,
} from "./challenge-session-entry";
import {
  type MeasuredReplayBatch,
  MeasuredReplayBatchSchema,
  type ReplaySummary,
  ReplaySummarySchema,
  withBatchCounted,
  wouldPassCap,
} from "./replay-summary";
import { type TaskOnTimeline, taskTimelineOf } from "./task-timeline";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * The steps the Participant moves the Simulated Clock forward by. Fixed milliseconds, so across a
 * daylight-saving change the hour shown is off by one.
 */
const ClockStepEnum = z.enum(["hour", "day", "week"]);
export type ClockStep = z.infer<typeof ClockStepEnum>;
const CLOCK_STEP_MS: Record<ClockStep, number> = { hour: HOUR_MS, day: DAY_MS, week: 7 * DAY_MS };

const PARTICIPANT_NAME_MAX_LENGTH = 60;

/** What a throwaway User is called once the Participant's name is deleted. */
const NEUTRAL_PARTICIPANT_NAME: Record<DisplayLanguageType, string> = {
  de: "Teilnehmer*in",
  en: "Participant",
};

/** Every Challenge Session ends 3 hours after its start at the latest, in real time. */
export const CHALLENGE_SESSION_TIME_LIMIT_MS = 3 * HOUR_MS;

/**
 * How long after an ordinary end a batch of the Replay still counts: the batch holding the last
 * click usually arrives after the end.
 */
export const REPLAY_GRACE_PERIOD_MS = 30_000;

/**
 * Why a Challenge Session ended before its time limit: its last Task ended, the Participant
 * withdrew or signed out, a new start in the same browser replaced it, Challenge Mode was
 * switched off, or its preparation failed before the Participant ever saw it. Reaching the time
 * limit writes no end; it follows from the start.
 */
export const ChallengeSessionEndReasonEnum = z.enum([
  "finished",
  "withdrawn",
  "signed-out",
  "replaced",
  "switched-off",
  "failed",
]);
export type ChallengeSessionEndReason = z.infer<typeof ChallengeSessionEndReasonEnum>;

/**
 * The ends after which the Replay still takes batches for a while. After a withdrawal the Replay is
 * gone; a switched-off mode or a failed start records nothing more.
 */
const ORDINARY_ENDS: ReadonlySet<ChallengeSessionEndSeenReason> = new Set([
  "finished",
  "signed-out",
  "replaced",
  "time-limit",
]);

/** The Challenge Session takes no more batches of its Replay. */
export class ReplayClosedError extends ConflictError {
  constructor(challengeSessionId: string) {
    super(`Challenge Session ${challengeSessionId} takes no more recording`);
  }
}

/**
 * The segment is held by another Challenge Session: after a new start in the same browser, a tab
 * of the old one sends on under the new cookie. A segment belongs to the session of its first
 * batch, so two Participants' recordings never mix.
 */
export class ReplaySegmentElsewhereError extends ConflictError {
  constructor(segmentId: string) {
    super(`Segment ${segmentId} belongs to another Challenge Session`);
  }
}

/** The Replay reached its cap; the Challenge Session runs on unrecorded. */
export class ReplayCutOffError extends ConflictError {
  constructor(challengeSessionId: string) {
    super(`The Replay of Challenge Session ${challengeSessionId} is cut off`);
  }
}

/** The Replay was withdrawn or deleted already: there is nothing left to delete. */
export class ReplayAlreadyDeletedError extends ConflictError {
  constructor(challengeSessionId: string) {
    super(`The Replay of Challenge Session ${challengeSessionId} is deleted already`);
  }
}

/** Only the outcome that ends the last Task writes "finished". */
const ExplicitEndReasonEnum = ChallengeSessionEndReasonEnum.exclude(["finished"]);
export type ExplicitEndReason = z.infer<typeof ExplicitEndReasonEnum>;

const ChallengeSessionEndSchema = z.strictObject({
  at: z.date(),
  reason: ChallengeSessionEndReasonEnum,
});

export type ChallengeSessionEndSeenReason = ChallengeSessionEndReason | "time-limit";

/** An end as the Participant sees it: a stored one, or reaching the time limit. */
export interface ChallengeSessionEndSeen {
  at: Date;
  reason: ChallengeSessionEndSeenReason;
}

/** Who deleted the Replay: the Participant, by withdrawing, or an instance admin. */
export const ReplayDeleterEnum = z.enum(["participant", "admin"]);
export type ReplayDeleter = z.infer<typeof ReplayDeleterEnum>;

/**
 * The Replay, the Participant's name and every outcome were deleted at `at`. Only the consent
 * record and the ids cleanup needs remain.
 */
const ReplayDeletionSchema = z.strictObject({
  at: z.date(),
  by: ReplayDeleterEnum,
});
export type ReplayDeletion = z.infer<typeof ReplayDeletionSchema>;

const ConsentSchema = z.strictObject({
  /** The consent text exactly as shown, with the operator and the number of days filled in. */
  text: z.string().trim().min(1),
  givenAt: z.date(),
});

const ChallengeSessionPropsSchema = z.strictObject({
  id: z.string().min(1),
  challengeId: z.string().min(1),
  /** Any name or alias the Participant gave; deleted with the Replay. */
  participantName: z.string().trim().min(1).max(PARTICIPANT_NAME_MAX_LENGTH).optional(),
  language: DisplayLanguageEnum,
  consent: ConsentSchema,
  startedAt: z.date(),
  /** Real time: the simulated clock never moves it. */
  deletionDate: z.date(),
  /** The hash of the token in the Challenge cookie, the Participant's only credential. */
  cookieTokenHash: z.string().min(1),
  /**
   * When the start finished preparing what the Participant starts in. Passports made before it
   * never complete a Task.
   */
  preparedAt: z.date().optional(),
  userId: z.string().min(1).optional(),
  organizationId: z.string().min(1).optional(),
  end: ChallengeSessionEndSchema.optional(),
  entries: z.array(ChallengeSessionEntrySchema).readonly(),
  /** Absent until the first batch of the Replay is stored, and again once it is deleted. */
  replay: ReplaySummarySchema.optional(),
  replayDeletion: ReplayDeletionSchema.optional(),
  /** The save the Challenge Session was read with; undefined until it is first saved. */
  revision: z.number().int().min(0).optional(),
});
type ChallengeSessionProps = z.infer<typeof ChallengeSessionPropsSchema>;
export type ChallengeSessionPlain = ChallengeSessionProps;

const RetentionDaysSchema = z.number().int().min(1);

function parseProps(props: unknown): ChallengeSessionProps {
  const result = ChallengeSessionPropsSchema.safeParse(props);
  if (!result.success) {
    throw new ValueError(`Invalid Challenge Session: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export interface ChallengeSessionStartProps {
  challenge: Challenge;
  participantName: string;
  language: DisplayLanguageType;
  consentText: string;
  startedAt: Date;
  /** `challengeReplayRetentionDays` at the start: it fixes the deletion date promised. */
  retentionDays: number;
  cookieTokenHash: string;
}

/** What became of a batch of the Replay, and the Challenge Session that results. */
export interface ReplayBatchDecision {
  challengeSession: ChallengeSession;
  /**
   * Set when the batch would have passed the cap: it is not stored, the cut-off is. Save the
   * Challenge Session first, then throw it.
   */
  refusal?: ReplayCutOffError;
}

/** One Participant's run through one Challenge. */
export class ChallengeSession {
  private constructor(private readonly props: ChallengeSessionProps) {}

  static start(props: ChallengeSessionStartProps): ChallengeSession {
    if (!RetentionDaysSchema.safeParse(props.retentionDays).success) {
      throw new ValueError("The retention period must be a whole number of days, at least one");
    }
    return new ChallengeSession(
      parseProps({
        id: randomUUID(),
        challengeId: props.challenge.id,
        participantName: props.participantName,
        language: props.language,
        consent: { text: props.consentText, givenAt: props.startedAt },
        startedAt: props.startedAt,
        deletionDate: new Date(props.startedAt.getTime() + props.retentionDays * DAY_MS),
        cookieTokenHash: props.cookieTokenHash,
        entries: [],
      }),
    );
  }

  /** Throws a `ValueError` if the plain object is no valid Challenge Session. */
  static fromPlain(plain: unknown): ChallengeSession {
    return new ChallengeSession(parseProps(plain));
  }

  /** A deep copy, so nothing a caller changes reaches the Challenge Session. */
  toPlain(): ChallengeSessionPlain {
    return structuredClone(this.props);
  }

  get id() {
    return this.props.id;
  }

  get revision() {
    return this.props.revision;
  }

  get challengeId() {
    return this.props.challengeId;
  }

  get participantName() {
    return this.props.participantName;
  }

  get language() {
    return this.props.language;
  }

  get consent() {
    return this.props.consent;
  }

  get startedAt() {
    return this.props.startedAt;
  }

  get deletionDate() {
    return this.props.deletionDate;
  }

  get cookieTokenHash() {
    return this.props.cookieTokenHash;
  }

  get preparedAt() {
    return this.props.preparedAt;
  }

  get userId() {
    return this.props.userId;
  }

  get organizationId() {
    return this.props.organizationId;
  }

  get end() {
    return this.props.end;
  }

  get timeLimitAt(): Date {
    return new Date(this.props.startedAt.getTime() + CHALLENGE_SESSION_TIME_LIMIT_MS);
  }

  /** Nothing counts once the Challenge Session has ended or reached its time limit. */
  isRunningAt(now: Date): boolean {
    return this.endSeenAt(now) === undefined;
  }

  /** How the Challenge Session ended, as seen at `now`: also by its time limit, which is never stored. */
  endSeenAt(now: Date): ChallengeSessionEndSeen | undefined {
    if (this.props.end) {
      return this.props.end;
    }
    return now < this.timeLimitAt ? undefined : { at: this.timeLimitAt, reason: "time-limit" };
  }

  /**
   * Close drops the Challenge cookie from the Participant's browser. While the Challenge Session
   * runs, that cookie is the only way to its Tasks, so only an ended one can be closed.
   */
  assertMayBeClosedAt(now: Date): void {
    if (this.isRunningAt(now)) {
      throw new ConflictError(
        `Challenge Session ${this.props.id} still runs; only an ended one can be closed`,
      );
    }
  }

  withEnd(reason: ExplicitEndReason, at: Date): ChallengeSession {
    if (!ExplicitEndReasonEnum.safeParse(reason).success) {
      throw new ValueError(`A Challenge Session cannot be ended as ${reason}`);
    }
    this.assertRunningAt(at);
    return this.withProps({ end: { at, reason } });
  }

  get entries() {
    return this.props.entries;
  }

  get replay(): ReplaySummary | undefined {
    return this.props.replay;
  }

  get replayDeletion(): ReplayDeletion | undefined {
    return this.props.replayDeletion;
  }

  /**
   * Deletes the Replay, the Participant's name and every outcome; the consent record and the ids
   * of the User and Organization stay for cleanup. A Participant who withdraws while the Challenge
   * Session runs ends it as withdrawn; an instance admin can delete only once it has ended.
   */
  withReplayDeleted(deletion: ReplayDeletion): ChallengeSession {
    if (this.props.replayDeletion) {
      throw new ReplayAlreadyDeletedError(this.props.id);
    }
    const { at, by } = deletion;
    const running = this.isRunningAt(at);
    if (running && by === "admin") {
      throw new ConflictError(
        `Challenge Session ${this.props.id} still runs; only its Participant can end it`,
      );
    }
    const ended = running ? this.withEnd("withdrawn", at) : this;
    return ended.withProps({
      participantName: undefined,
      entries: [],
      replay: undefined,
      replayDeletion: deletion,
    });
  }

  /**
   * The first name of the throwaway User a start makes: the Participant's name, and a neutral one
   * once a deletion took the name away, so no copy of it outlives the deletion.
   */
  nameForThrowawayUser(): string {
    return this.props.participantName ?? NEUTRAL_PARTICIPANT_NAME[this.props.language];
  }

  /**
   * Whether a batch of the Replay received at `at` still counts: while the Challenge Session runs,
   * and for a short grace period after an ordinary end, but never once the Replay is deleted.
   */
  private takesReplayBatchesAt(at: Date): boolean {
    if (this.props.replayDeletion) {
      return false;
    }
    const end = this.endSeenAt(at);
    return (
      end === undefined ||
      (ORDINARY_ENDS.has(end.reason) && at.getTime() - end.at.getTime() <= REPLAY_GRACE_PERIOD_MS)
    );
  }

  /**
   * Counts a batch of the Replay, received at `at`, in its summary; or, if it would take the
   * Replay past its cap, cuts the Replay off instead and hands back the refusal. `segmentHolderId`
   * is the Challenge Session that already holds a batch of the segment, if any.
   */
  withReplayBatch(
    batch: MeasuredReplayBatch,
    at: Date,
    segmentHolderId: string | undefined,
  ): ReplayBatchDecision {
    const measured = MeasuredReplayBatchSchema.safeParse(batch);
    if (!measured.success) {
      throw new ValueError(`Invalid Replay batch: ${z.prettifyError(measured.error)}`);
    }
    this.assertTakesReplayBatchOf(batch.segmentId, at, segmentHolderId);
    const replay = this.props.replay;
    // A single batch never passes the cap, so only a Replay with batches is cut off
    if (replay && wouldPassCap(replay, measured.data)) {
      const { tabId, segmentId } = measured.data;
      return {
        challengeSession: this.withProps({
          replay: { ...replay, cutOff: { at, tabId, segmentId } },
        }),
        refusal: new ReplayCutOffError(this.props.id),
      };
    }
    return {
      challengeSession: this.withProps({ replay: withBatchCounted(replay, measured.data) }),
    };
  }

  /**
   * Refuses a batch once the Challenge Session takes no more, once the Replay is cut off, and of a
   * segment another Challenge Session holds.
   */
  private assertTakesReplayBatchOf(
    segmentId: string,
    at: Date,
    segmentHolderId: string | undefined,
  ): void {
    if (!this.takesReplayBatchesAt(at)) {
      throw new ReplayClosedError(this.props.id);
    }
    if (this.props.replay?.cutOff) {
      throw new ReplayCutOffError(this.props.id);
    }
    if (segmentHolderId !== undefined && segmentHolderId !== this.props.id) {
      throw new ReplaySegmentElsewhereError(segmentId);
    }
  }

  /**
   * The User the start made for the Participant, whom nobody else signs in as. A Challenge that
   * starts before sign-up binds the Participant's own User, which is no throwaway.
   */
  throwawayUserIdFor(challenge: Challenge): string | undefined {
    return challenge.start.kind === "prepared-organization" ? this.props.userId : undefined;
  }

  /**
   * A start hands its Challenge Session to the Participant only while it still runs and Challenge
   * Mode is still on: switching off may have come during the start.
   */
  assertMayBeHandedOverAt(now: Date, challengeModeEnabled: boolean): void {
    if (!challengeModeEnabled) {
      throw new ConflictError(
        `Challenge Mode was switched off during the start of ${this.props.id}`,
      );
    }
    this.assertRunningAt(now);
  }

  /**
   * A running Challenge that starts before sign-up binds the first User who signs up in the
   * Participant's browser. A Challenge that prepares its own User binds no other.
   */
  awaitsSignedUpUser(challenge: Challenge, now: Date): boolean {
    return this.bindsWhatTheParticipantMakes(challenge, now) && this.props.userId === undefined;
  }

  /** Then the first Organization that User creates, whichever Task is active. */
  awaitsOrganizationOf(challenge: Challenge, ownerId: string, now: Date): boolean {
    return (
      this.bindsWhatTheParticipantMakes(challenge, now) &&
      this.props.userId === ownerId &&
      this.props.organizationId === undefined
    );
  }

  private bindsWhatTheParticipantMakes(challenge: Challenge, now: Date): boolean {
    return (
      challenge.id === this.props.challengeId &&
      challenge.start.kind === "before-sign-up" &&
      this.isRunningAt(now)
    );
  }

  /** The start has prepared everything the Participant starts in. */
  withPrepared(at: Date): ChallengeSession {
    this.assertRunningAt(at);
    if (this.props.preparedAt !== undefined) {
      throw new ConflictError(`Challenge Session ${this.props.id} is already prepared`);
    }
    return this.withProps({ preparedAt: at });
  }

  /**
   * Computed from the outcomes. Once they are deleted no Task shows, and only the stored end tells
   * whether every Task had ended.
   */
  progress(challenge: Challenge): ChallengeProgress {
    const { tasks, finished } = this.walkedProgress(challenge);
    return { tasks: tasks.map(({ progress }) => progress), finished };
  }

  private walkedProgress(challenge: Challenge): {
    tasks: WalkedTaskProgress[];
    finished: boolean;
  } {
    if (this.props.replayDeletion) {
      return { tasks: [], finished: this.props.end?.reason === "finished" };
    }
    return walkProgress(challenge, this.props.startedAt, this.props.entries);
  }

  /**
   * Each Task from when it came up to its outcome, for the Replay view. None once the outcomes
   * are deleted.
   */
  taskTimeline(challenge: Challenge): TaskOnTimeline[] {
    return taskTimelineOf(this.walkedProgress(challenge).tasks);
  }

  /** The Task the Participant works on now, and since when: none while a rating is pending. */
  activeTaskOf(challenge: Challenge): { task: Task; since: Date } | undefined {
    const { tasks } = this.progress(challenge);
    const index = tasks.findIndex((progress) => progress.state === "active");
    const active = tasks[index];
    return active?.state === "active"
      ? { task: challenge.tasks[index], since: active.since }
      : undefined;
  }

  /**
   * The User the start made or the sign-up hook bound. The id stays when the outcomes are deleted,
   * so cleanup still finds the User; the entry keeps the time for the Replay's timeline.
   */
  withUserBound(userId: string, at: Date): ChallengeSession {
    if (this.props.userId !== undefined) {
      throw new ConflictError(`Challenge Session ${this.props.id} already has its User`);
    }
    return this.withEntry({ kind: "user-bound", at, userId }).withProps({ userId });
  }

  /** The Organization the start prepared or the Participant created, kept like the User. */
  withOrganizationBound(organizationId: string, at: Date): ChallengeSession {
    if (this.props.organizationId !== undefined) {
      throw new ConflictError(`Challenge Session ${this.props.id} already has its Organization`);
    }
    return this.withEntry({ kind: "organization-bound", at, organizationId }).withProps({
      organizationId,
    });
  }

  /**
   * The client reported downloading a Carrier Export of a Permalink, which belongs to a Passport of
   * `permalinkOrganizationId`. It is kept, whatever Task is active, only for the Challenge Session's
   * own Organization; whether that Passport counts is decided when a condition is checked.
   */
  withDataCarrierDownloaded(
    report: Omit<DataCarrierDownloadedEntry, "kind">,
    permalinkOrganizationId: string | undefined,
  ): ChallengeSession {
    const { organizationId } = this.props;
    if (organizationId === undefined || permalinkOrganizationId !== organizationId) {
      throw new NotFoundError(`Permalink ${report.permalinkId} is not of this Challenge Session`);
    }
    return this.withEntry({ kind: "data-carrier-downloaded", ...report });
  }

  /**
   * How far the Simulated Clock runs ahead of real time at `now`: what the Participant's moves add
   * up to while the Challenge Session runs, and 0 once it has ended.
   */
  clockOffsetAt(now: Date): number {
    return this.isRunningAt(now) ? this.clockOffsetMs : 0;
  }

  /**
   * The Participant moved the Simulated Clock forward by one step, at real time `at`. There is no
   * way back: a Challenge about expiry must not be undone.
   */
  withClockMoved(step: ClockStep, at: Date): ChallengeSession {
    if (!ClockStepEnum.safeParse(step).success) {
      throw new ValueError(`The Simulated Clock moves by an hour, a day or a week, not by ${step}`);
    }
    return this.withEntry({
      kind: "clock-moved",
      at,
      offsetMs: this.clockOffsetMs + CLOCK_STEP_MS[step],
    });
  }

  /** The Participant's moves of the Simulated Clock, in order. */
  get clockMoves(): ClockMovedEntry[] {
    return this.props.entries.filter(
      (entry): entry is ClockMovedEntry => entry.kind === "clock-moved",
    );
  }

  /** What the moves add up to: the offset after the latest one. */
  private get clockOffsetMs(): number {
    return this.clockMoves.at(-1)?.offsetMs ?? 0;
  }

  /** The Permalinks whose Carrier Exports the Participant reported downloading, each once. */
  get downloadedPermalinkIds(): string[] {
    const permalinkIds = this.props.entries.flatMap((entry) =>
      entry.kind === "data-carrier-downloaded" ? [entry.permalinkId] : [],
    );
    return [...new Set(permalinkIds)];
  }

  /** A check first saw the goal of the active Task met. Only a Task with a condition completes so. */
  withTaskCompleted(
    challenge: Challenge,
    taskId: string,
    completion: Omit<TaskCompletedEntry, "kind" | "taskId">,
  ): ChallengeSession {
    const task = this.taskOf(challenge, taskId);
    assertCompletesBy(task, "condition");
    this.assertTaskState(challenge, task, "active");
    return this.withTaskEntry(challenge, { kind: "task-completed", taskId, ...completion });
  }

  /** The Participant said "I've done this" on the active Task, which they mark done. */
  withTaskMarkedDone(challenge: Challenge, taskId: string, at: Date): ChallengeSession {
    const task = this.taskOf(challenge, taskId);
    assertCompletesBy(task, "participant");
    this.assertTaskState(challenge, task, "active");
    return this.withTaskEntry(challenge, { kind: "task-marked-done", taskId, at });
  }

  /** The Participant gave up the active Task. It asks for no rating. */
  withTaskGivenUp(challenge: Challenge, taskId: string, at: Date): ChallengeSession {
    this.assertTaskState(challenge, this.taskOf(challenge, taskId), "active");
    return this.withTaskEntry(challenge, { kind: "task-given-up", taskId, at });
  }

  /**
   * The Participant rated the Task waiting for its rating: a score from 1 to 5 and/or a comment. A
   * blank comment counts as none.
   */
  withRatingSent(
    challenge: Challenge,
    taskId: string,
    rating: Omit<RatingSentEntry, "kind" | "taskId">,
  ): ChallengeSession {
    this.assertTaskState(challenge, this.taskOf(challenge, taskId), "awaiting-rating");
    const comment = rating.comment?.trim();
    return this.withTaskEntry(challenge, {
      kind: "rating-sent",
      taskId,
      at: rating.at,
      ...(rating.score !== undefined && { score: rating.score }),
      ...(comment && { comment }),
    });
  }

  withRatingSkipped(challenge: Challenge, taskId: string, at: Date): ChallengeSession {
    this.assertTaskState(challenge, this.taskOf(challenge, taskId), "awaiting-rating");
    return this.withTaskEntry(challenge, { kind: "rating-skipped", taskId, at });
  }

  /** The Task of this Challenge Session's Challenge; a `ValueError` for any other. */
  private taskOf(challenge: Challenge, taskId: string): Task {
    if (challenge.id !== this.props.challengeId) {
      throw new ValueError(
        `Challenge Session ${this.props.id} belongs to Challenge ${this.props.challengeId}, not ${challenge.id}`,
      );
    }
    const task = challenge.tasks.find((candidate) => candidate.id === taskId);
    if (!task) {
      throw new ValueError(`Challenge ${challenge.id} has no Task ${taskId}`);
    }
    return task;
  }

  /** A repeated or late call meets a Task in another state: a conflict that changes nothing. */
  private assertTaskState(challenge: Challenge, task: Task, state: TaskProgress["state"]): void {
    const { tasks } = this.progress(challenge);
    const current = tasks.find((progress) => progress.taskId === task.id)?.state;
    if (current !== state) {
      throw new ConflictError(`Task ${task.id} is ${current}, not ${state}`);
    }
  }

  /** Appends a Task outcome; the outcome that ends the last Task ends the Challenge Session. */
  private withTaskEntry(challenge: Challenge, entry: ChallengeSessionEntry): ChallengeSession {
    const appended = this.withEntry(entry);
    return appended.progress(challenge).finished
      ? appended.withProps({ end: { at: entry.at, reason: "finished" } })
      : appended;
  }

  private withEntry(entry: ChallengeSessionEntry): ChallengeSession {
    this.assertRunningAt(entry.at);
    return this.withProps({ entries: [...this.props.entries, entry] });
  }

  private withProps(changes: Partial<ChallengeSessionProps>): ChallengeSession {
    return new ChallengeSession(parseProps({ ...this.props, ...changes }));
  }

  private assertRunningAt(at: Date): void {
    if (!this.isRunningAt(at)) {
      throw new ConflictError(`Challenge Session ${this.props.id} has ended`);
    }
  }
}

function assertCompletesBy(task: Task, by: TaskCompletion["by"]): void {
  if (task.completion.by !== by) {
    throw new ValueError(`Task ${task.id} does not complete by ${by}`);
  }
}
