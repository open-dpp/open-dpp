import {
  type ChallengeProgressDto,
  ChallengeProgressDtoSchema,
  type TaskRatingDto,
  type VisibleTaskDto,
} from "@open-dpp/dto";
import type { ParticipantView } from "../application/services/challenge-participant.service";
import type { Task } from "../domain/challenge";
import type { TaskProgress } from "../domain/challenge-progress";
import type { TaskRatingEntry } from "../domain/challenge-session-entry";

type VisibleTaskProgress = Exclude<TaskProgress, { state: "hidden" }>;

function ratingDtoOf(rating: TaskRatingEntry | null): TaskRatingDto | null {
  if (rating?.kind !== "rating-sent") {
    return null;
  }
  return { score: rating.score ?? null, comment: rating.comment ?? null };
}

function visibleTaskDtoOf(task: Task, progress: VisibleTaskProgress): VisibleTaskDto {
  const base = { id: task.id, goal: task.goal, completesBy: task.completion.by };
  switch (progress.state) {
    case "done":
      return {
        ...base,
        state: "done",
        alreadyMet: progress.completion.kind === "task-completed" && progress.completion.alreadyMet,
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
    const end = challengeSession.endSeenAt(now);
    return ChallengeProgressDtoSchema.parse({
      challengeId: challenge.id,
      title: challenge.title,
      brief: challenge.brief,
      startedAt: challengeSession.startedAt.toISOString(),
      timeLimitAt: challengeSession.timeLimitAt.toISOString(),
      end: end ? { at: end.at.toISOString(), reason: end.reason } : null,
      replayDeletedAt: challengeSession.replayDeletion?.at.toISOString() ?? null,
      deletionDate: challengeSession.deletionDate.toISOString(),
      taskCount: challenge.tasks.length,
      tasks: visibleTasks,
      finished,
      clockOffsetMs: challengeSession.clockOffsetAt(now),
    });
  }
}
