import type { Challenge, Task } from "./challenge";
import {
  type ChallengeSessionEntry,
  isAlreadyMet,
  TASK_COMPLETION_KINDS,
  TASK_GIVEN_UP_KINDS,
  TASK_RATING_KINDS,
  type TaskCompletionEntry,
  type TaskEntry,
  type TaskGivenUpEntry,
  type TaskRatingEntry,
} from "./challenge-session-entry";

export type TaskProgress =
  | { taskId: string; state: "hidden" }
  | { taskId: string; state: "active"; since: Date }
  | { taskId: string; state: "awaiting-rating"; completion: TaskCompletionEntry }
  | {
      taskId: string;
      state: "done";
      completion: TaskCompletionEntry;
      rating: TaskRatingEntry | null;
    }
  | { taskId: string; state: "given-up"; givenUp: TaskGivenUpEntry };

/** The state of a Challenge Session's Tasks, computed from its entries. */
export interface ChallengeProgress {
  tasks: TaskProgress[];
  /** Every Task has ended, and no rating is pending. */
  finished: boolean;
}

/**
 * One Task's progress, and when the next Task becomes active: `undefined` while this Task still
 * holds the Participant (active or waiting for its rating), so every later Task stays hidden.
 */
interface WalkedTask {
  progress: TaskProgress;
  nextActiveSince: Date | undefined;
}

/** The first entry of one of these kinds about the Task. Entries are only appended, never undone. */
function entryOf<Kind extends TaskEntry["kind"]>(
  task: Task,
  entries: readonly ChallengeSessionEntry[],
  kinds: readonly Kind[],
): Extract<TaskEntry, { kind: Kind }> | undefined {
  const wanted: readonly string[] = kinds;
  return entries.find(
    (entry): entry is Extract<TaskEntry, { kind: Kind }> =>
      wanted.includes(entry.kind) && "taskId" in entry && entry.taskId === task.id,
  );
}

/** The Participant never saw the goal of a Task already met, so it asks for no rating. */
function asksForRating(task: Task, completion: TaskCompletionEntry): boolean {
  return task.asksForRating && !isAlreadyMet(completion);
}

function walkTask(
  task: Task,
  activeSince: Date | undefined,
  entries: readonly ChallengeSessionEntry[],
): WalkedTask {
  const taskId = task.id;
  if (activeSince === undefined) {
    return { progress: { taskId, state: "hidden" }, nextActiveSince: undefined };
  }
  const givenUp = entryOf(task, entries, TASK_GIVEN_UP_KINDS);
  if (givenUp) {
    return { progress: { taskId, state: "given-up", givenUp }, nextActiveSince: givenUp.at };
  }
  const completion = entryOf(task, entries, TASK_COMPLETION_KINDS);
  if (!completion) {
    return {
      progress: { taskId, state: "active", since: activeSince },
      nextActiveSince: undefined,
    };
  }
  if (!asksForRating(task, completion)) {
    return {
      progress: { taskId, state: "done", completion, rating: null },
      nextActiveSince: completion.at,
    };
  }
  const rating = entryOf(task, entries, TASK_RATING_KINDS);
  if (!rating) {
    return {
      progress: { taskId, state: "awaiting-rating", completion },
      nextActiveSince: undefined,
    };
  }
  return { progress: { taskId, state: "done", completion, rating }, nextActiveSince: rating.at };
}

/** A Task's progress and when it came up: undefined for a Task still hidden. */
export interface WalkedTaskProgress {
  progress: TaskProgress;
  cameUpAt: Date | undefined;
}

/**
 * Tasks run in order: one is active at a time, and a completed Task's rating comes before the next
 * goal. Giving up and a goal already met ask for no rating. Task 1 comes up at the start, each later
 * Task once the one before has ended and its rating, if one was asked, has been answered.
 */
export function walkProgress(
  challenge: Challenge,
  startedAt: Date,
  entries: readonly ChallengeSessionEntry[],
): { tasks: WalkedTaskProgress[]; finished: boolean } {
  const { tasks, nextActiveSince } = challenge.tasks.reduce<{
    tasks: WalkedTaskProgress[];
    nextActiveSince: Date | undefined;
  }>(
    (walked, task) => {
      const { progress, nextActiveSince } = walkTask(task, walked.nextActiveSince, entries);
      return {
        tasks: [...walked.tasks, { progress, cameUpAt: walked.nextActiveSince }],
        nextActiveSince,
      };
    },
    { tasks: [], nextActiveSince: startedAt },
  );
  return { tasks, finished: nextActiveSince !== undefined };
}
