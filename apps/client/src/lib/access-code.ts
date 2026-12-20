import {
  type AccessCodeDto,
  AccessCodeStateDto,
  type AccessCodeStateDtoType,
  ReplayDeleterDto,
} from "@open-dpp/dto";

/**
 * What the list says about a code: its own state, and for a used one whether the Participant
 * withdrew or an instance admin deleted the Replay of the Challenge Session it started.
 */
export type AccessCodeListState = AccessCodeStateDtoType | "used-withdrawn" | "used-deleted";

/** An Access Code as the Challenge Mode admin page lists it. The code itself is never known. */
export interface AccessCode {
  /** Its first four characters, the rest masked: `K7MQ-····`. */
  maskedCode: () => string;
  /** Only an unused code can be deleted; cleanup removes an expired one. */
  isDeletable: () => boolean;
  listState: () => AccessCodeListState;
}

export function makeAccessCode(dto: AccessCodeDto): AccessCode {
  return {
    maskedCode: () => `${dto.hint}-····`,
    isDeletable: () => dto.state === AccessCodeStateDto.UNUSED,
    listState: () => {
      const deletedBy = dto.challengeSession?.replayDeletion?.by;
      if (dto.state !== AccessCodeStateDto.USED || !deletedBy) {
        return dto.state;
      }
      return deletedBy === ReplayDeleterDto.PARTICIPANT ? "used-withdrawn" : "used-deleted";
    },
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
