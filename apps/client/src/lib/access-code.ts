import {
  type AccessCodeChallengeSessionDto,
  type AccessCodeDto,
  AccessCodeStateDto,
  type AccessCodeStateDtoType,
  ReplayDeleterDto,
} from "@open-dpp/dto";

/**
 * What the list says about a code: its own state, and for a used one whether the Challenge Session
 * it started still runs, or whether the Participant withdrew or an instance admin deleted its Replay.
 */
export type AccessCodeListState =
  | AccessCodeStateDtoType
  | "running"
  | "used-withdrawn"
  | "used-deleted";

/** An Access Code as the Challenge Mode admin page lists it. The code itself is never known. */
export interface AccessCode {
  /** Its first four characters, the rest masked: `K7MQ-····`. */
  maskedCode: () => string;
  /** Only an unused code can be deleted; cleanup removes an expired one. */
  isDeletable: () => boolean;
  listState: () => AccessCodeListState;
  /** The Challenge Session it started, while anything about the Participant is left to show. */
  shownSession: () => AccessCodeChallengeSessionDto | null;
}

export function makeAccessCode(dto: AccessCodeDto): AccessCode {
  return {
    maskedCode: () => `${dto.hint}-····`,
    isDeletable: () => dto.state === AccessCodeStateDto.UNUSED,
    listState: () => {
      const session = dto.challengeSession;
      if (dto.state !== AccessCodeStateDto.USED || !session) {
        return dto.state;
      }
      if (session.replayDeletion) {
        return session.replayDeletion.by === ReplayDeleterDto.PARTICIPANT
          ? "used-withdrawn"
          : "used-deleted";
      }
      return session.end === null ? "running" : dto.state;
    },
    shownSession: () =>
      dto.challengeSession && !dto.challengeSession.replayDeletion ? dto.challengeSession : null,
  };
}

/** An Access Code has eight characters, written `K7MQ-4XRT`. */
const ACCESS_CODE_LENGTH = 8;
const ACCESS_CODE_GROUP_LENGTH = 4;

/**
 * An Access Code as the Participant types it on the start page. Case, spaces and the hyphen don't
 * matter; the backend reads the rest leniently too.
 */
export interface TypedAccessCode {
  /** In upper case, letters and digits only, a hyphen after the fourth character: `K7MQ-4XRT`. */
  shown: () => string;
  /** Has all eight characters, so it can be sent. */
  isComplete: () => boolean;
}

export function makeTypedAccessCode(typed: string): TypedAccessCode {
  const characters = typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, ACCESS_CODE_LENGTH);
  return {
    shown: () =>
      characters.length > ACCESS_CODE_GROUP_LENGTH
        ? `${characters.slice(0, ACCESS_CODE_GROUP_LENGTH)}-${characters.slice(ACCESS_CODE_GROUP_LENGTH)}`
        : characters,
    isComplete: () => characters.length === ACCESS_CODE_LENGTH,
  };
}
