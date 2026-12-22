import type {
  AccessCodeChallengeSessionDto,
  AccessCodeDto,
  ChallengeSessionTaskDto,
} from "@open-dpp/dto";
import { getShortLocale } from "../stores/language.ts";
import { textIn } from "./challenge-progress.ts";

/** A used Access Code together with the Challenge Session it started. */
export type AccessCodeWithSession = AccessCodeDto & {
  challengeSession: AccessCodeChallengeSessionDto;
};

/** How a Task of a listed Challenge Session stands, as its icon, its section and its rail say. */
export type ChallengeSessionTaskStatus =
  | "done"
  | "already-met"
  | "marked-done"
  | "given-up"
  | "active"
  | "unfinished"
  | "not-reached";

/** The Challenge Session of a used Access Code, as its row and its Replay view show it. */
export interface ListedChallengeSession {
  /** Ended and its Replay not deleted: a running session opens only once it has ended. */
  canBeWatched: () => boolean;
  /** No admin action ends a running session, so only an ended one can be deleted. */
  canBeDeleted: () => boolean;
  /** Null while it runs. */
  durationMs: () => number | null;
  statusOf: (task: ChallengeSessionTaskDto) => ChallengeSessionTaskStatus;
  /** The goal in the language of a locale such as `de` or `en-US`, English otherwise. */
  goalIn: (task: ChallengeSessionTaskDto, locale: string) => string;
}

export function makeListedChallengeSession(
  dto: AccessCodeChallengeSessionDto,
): ListedChallengeSession {
  const ended = dto.end !== null;
  const endedWithReplay = ended && dto.replayDeletion === null;
  return {
    canBeWatched: () => endedWithReplay,
    canBeDeleted: () => endedWithReplay,
    durationMs: () => (dto.end ? Date.parse(dto.end.at) - Date.parse(dto.startedAt) : null),
    statusOf: (task) => {
      switch (task.outcome) {
        case "done":
          return task.alreadyMet ? "already-met" : "done";
        case "active":
          return ended ? "unfinished" : "active";
        default:
          return task.outcome;
      }
    },
    goalIn: (task, locale) => textIn(task.goal, getShortLocale(locale)),
  };
}
