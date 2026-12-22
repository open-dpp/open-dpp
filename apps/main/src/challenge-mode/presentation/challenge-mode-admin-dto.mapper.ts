import {
  type AccessCodeChallengeSessionDto,
  type AccessCodeDto,
  type ChallengeSessionTaskRatingDto,
  AccessCodeDtoSchema,
  type ChallengeSummaryDto,
  ChallengeSummaryDtoSchema,
  type IssuedAccessCodeDto,
  IssuedAccessCodeDtoSchema,
} from "@open-dpp/dto";
import type {
  AccessCodeListItem,
  IssuedAccessCodeItem,
  ListedChallengeSession,
} from "../application/services/access-codes.service";
import type { Challenge, Task } from "../domain/challenge";
import type { ReplayDeletion } from "../domain/challenge-session";
import type { TaskRatingEntry } from "../domain/challenge-session-entry";
import type { TaskOnTimeline } from "../domain/task-timeline";
import { endDtoOf, ratingDtoOf } from "./challenge-progress-dto.mapper";

function replayDeletionDtoOf(deletion: ReplayDeletion | undefined) {
  return deletion ? { at: deletion.at.toISOString(), by: deletion.by } : null;
}

/** The answer to the rating question: sent with its score and comment, skipped, or none. */
function challengeSessionTaskRatingDtoOf(
  rating: TaskRatingEntry | null,
): ChallengeSessionTaskRatingDto | null {
  const sent = ratingDtoOf(rating);
  if (sent) {
    return { outcome: "sent", ...sent };
  }
  return rating ? { outcome: "skipped" } : null;
}

function challengeSessionTaskDtoOf(task: Task, onTimeline: TaskOnTimeline) {
  return {
    id: task.id,
    goal: task.goal,
    outcome: onTimeline.outcome,
    cameUpAt: onTimeline.cameUpAt?.toISOString() ?? null,
    endedAt: onTimeline.endedAt?.toISOString() ?? null,
    alreadyMet: onTimeline.alreadyMet,
    rating: challengeSessionTaskRatingDtoOf(onTimeline.rating),
  };
}

function challengeSessionDtoOf(listed: ListedChallengeSession): AccessCodeChallengeSessionDto {
  const { challengeSession, end } = listed;
  return {
    id: challengeSession.id,
    participantName: challengeSession.participantName ?? null,
    startedAt: challengeSession.startedAt.toISOString(),
    end: endDtoOf(end),
    deletionDate: challengeSession.deletionDate.toISOString(),
    recorded: challengeSession.replay !== undefined,
    replayDeletion: replayDeletionDtoOf(challengeSession.replayDeletion),
    tasks: listed.tasks.map(({ task, onTimeline }) => challengeSessionTaskDtoOf(task, onTimeline)),
    clockMoves: challengeSession.clockMoves.map((move) => ({
      at: move.at.toISOString(),
      offsetMs: move.offsetMs,
    })),
  };
}

export class ChallengeModeAdminDtoMapper {
  static toChallengeSummaryDto(challenge: Challenge): ChallengeSummaryDto {
    return ChallengeSummaryDtoSchema.parse({ id: challenge.id, title: challenge.title });
  }

  /** Never carries the code: the list shows only its first four characters. */
  static toAccessCodeDto(item: AccessCodeListItem): AccessCodeDto {
    const { accessCode } = item;
    return AccessCodeDtoSchema.parse({
      id: accessCode.id,
      challengeId: accessCode.challengeId,
      hint: accessCode.hint,
      issuedAt: accessCode.issuedAt.toISOString(),
      issuedByName: item.issuedByName,
      expiresAt: accessCode.expiresAt.toISOString(),
      state: item.state,
      usedAt: accessCode.use?.at.toISOString() ?? null,
      challengeSession: item.challengeSession && challengeSessionDtoOf(item.challengeSession),
    });
  }

  static toIssuedAccessCodeDto(item: IssuedAccessCodeItem): IssuedAccessCodeDto {
    return IssuedAccessCodeDtoSchema.parse({
      ...ChallengeModeAdminDtoMapper.toAccessCodeDto(item),
      code: item.code,
    });
  }
}
