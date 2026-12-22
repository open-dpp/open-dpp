import type { TaskProgress, WalkedTaskProgress } from "./challenge-progress";
import { isAlreadyMet, type TaskRatingEntry } from "./challenge-session-entry";

/** How a Task ended, or how far the Participant got to it. */
export type TaskOutcome = "done" | "marked-done" | "given-up" | "active" | "not-reached";

/**
 * One Task of a Challenge Session as the Replay view draws it: a section of the timeline from when
 * the Task came up to its outcome. Times are the server's.
 */
export interface TaskOnTimeline {
  taskId: string;
  outcome: TaskOutcome;
  /** Undefined for a Task never reached. */
  cameUpAt: Date | undefined;
  /** When it was completed or given up; undefined while it was still active or never reached. */
  endedAt: Date | undefined;
  /** Completed because the goal was met when it came up, so no rating was asked. */
  alreadyMet: boolean;
  /** The answer to the rating question: sent or skipped; null if none was given. */
  rating: TaskRatingEntry | null;
}

function onTimeline(progress: TaskProgress, cameUpAt: Date | undefined): TaskOnTimeline {
  const base = { taskId: progress.taskId, cameUpAt, alreadyMet: false, rating: null };
  switch (progress.state) {
    case "hidden":
      return { ...base, outcome: "not-reached", endedAt: undefined };
    case "active":
      return { ...base, outcome: "active", endedAt: undefined };
    case "given-up":
      return { ...base, outcome: "given-up", endedAt: progress.givenUp.at };
    case "awaiting-rating":
    case "done": {
      const { completion } = progress;
      return {
        ...base,
        outcome: completion.kind === "task-marked-done" ? "marked-done" : "done",
        endedAt: completion.at,
        alreadyMet: isAlreadyMet(completion),
        rating: progress.state === "done" ? progress.rating : null,
      };
    }
  }
}

/** Each Task from when it came up to its outcome. */
export function taskTimelineOf(walked: readonly WalkedTaskProgress[]): TaskOnTimeline[] {
  return walked.map(({ progress, cameUpAt }) => onTimeline(progress, cameUpAt));
}
