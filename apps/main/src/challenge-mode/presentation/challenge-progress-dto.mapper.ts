import {
  type ChallengeProgressDto,
  ChallengeProgressDtoSchema,
  type ChallengeSessionEndDto,
  type TaskRatingDto,
  type VisibleTaskDto,
} from "@open-dpp/dto";
import type { ParticipantView } from "../application/services/challenge-participant.service";
import type { Task } from "../domain/challenge";
import type { TaskProgress } from "../domain/challenge-progress";
import type { ChallengeSessionEndSeen } from "../domain/challenge-session";
import { isAlreadyMet, type TaskRatingEntry } from "../domain/challenge-session-entry";

type VisibleTaskProgress = Exclude<TaskProgress, { state: "hidden" }>;

/** A sent rating's score and comment; null when the rating was skipped or never given. */
export function ratingDtoOf(rating: TaskRatingEntry | null): TaskRatingDto | null {
  if (rating?.kind !== "rating-sent") {
    return null;
  }
  return { score: rating.score ?? null, comment: rating.comment ?? null };
}

/** How a Challenge Session ended, its time limit included; null while it runs. */
export function endDtoOf(end: ChallengeSessionEndSeen | undefined): ChallengeSessionEndDto | null {
  return end ? { at: end.at.toISOString(), reason: end.reason } : null;
}

function visibleTaskDtoOf(task: Task, progress: VisibleTaskProgress): VisibleTaskDto {
  const base = { id: task.id, goal: task.goal, completesBy: task.completion.by };
  switch (progress.state) {
    case "done":
      return {
        ...base,
        state: "done",
        alreadyMet: isAlreadyMet(progress.completion),
        rating: ratingDtoOf(progress.rating),
      };
    default:
      return { ...base, state: progress.state };
  }
}

/**
 * Only the Tasks the Participant can see carry their goals: hidden goals never reach the browser,
 * and hidden Tasks are only counted, because even their ids give the goals away.
 */
export class ChallengeProgressDtoMapper {
  static toDto({ challengeSession, challenge, now }: ParticipantView): ChallengeProgressDto {
    const { tasks, finished } = challengeSession.progress(challenge);
    const visibleTasks = tasks.flatMap((progress, index) =>
      progress.state === "hidden" ? [] : [visibleTaskDtoOf(challenge.tasks[index], progress)],
    );
    return ChallengeProgressDtoSchema.parse({
      challengeId: challenge.id,
      title: challenge.title,
      brief: challenge.brief,
      startedAt: challengeSession.startedAt.toISOString(),
      timeLimitAt: challengeSession.timeLimitAt.toISOString(),
      end: endDtoOf(challengeSession.endSeenAt(now)),
      replayDeletedAt: challengeSession.replayDeletion?.at.toISOString() ?? null,
      deletionDate: challengeSession.deletionDate.toISOString(),
      taskCount: challenge.tasks.length,
      tasks: visibleTasks,
      finished,
      clockOffsetMs: challengeSession.clockOffsetAt(now),
    });
  }
}
