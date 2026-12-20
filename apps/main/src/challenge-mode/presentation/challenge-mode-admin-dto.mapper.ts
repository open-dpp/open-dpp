import {
  type AccessCodeDto,
  AccessCodeDtoSchema,
  type ChallengeSummaryDto,
  ChallengeSummaryDtoSchema,
  type IssuedAccessCodeDto,
  IssuedAccessCodeDtoSchema,
} from "@open-dpp/dto";
import type {
  AccessCodeListItem,
  IssuedAccessCodeItem,
} from "../application/services/access-codes.service";
import type { Challenge } from "../domain/challenge";
import type { ReplayDeletion } from "../domain/challenge-session";

function replayDeletionDtoOf(deletion: ReplayDeletion | undefined) {
  return deletion ? { at: deletion.at.toISOString(), by: deletion.by } : null;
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
      challengeSession: item.challengeSession && {
        id: item.challengeSession.id,
        replayDeletion: replayDeletionDtoOf(item.challengeSession.replayDeletion),
      },
    });
  }

  static toIssuedAccessCodeDto(item: IssuedAccessCodeItem): IssuedAccessCodeDto {
    return IssuedAccessCodeDtoSchema.parse({
      ...ChallengeModeAdminDtoMapper.toAccessCodeDto(item),
      code: item.code,
    });
  }
}
