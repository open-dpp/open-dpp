import { type AccessCodeDto, AccessCodeStateDto } from "@open-dpp/dto";

/** An Access Code as the Challenge Mode admin page lists it. The code itself is never known. */
export interface AccessCode {
  /** Its first four characters, the rest masked: `K7MQ-····`. */
  maskedCode: () => string;
  /** Only an unused code can be deleted; cleanup removes an expired one. */
  isDeletable: () => boolean;
}

export function makeAccessCode(dto: AccessCodeDto): AccessCode {
  return {
    maskedCode: () => `${dto.hint}-····`,
    isDeletable: () => dto.state === AccessCodeStateDto.UNUSED,
  };
}
