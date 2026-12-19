import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import {
  type AccessCodeDto,
  type ChallengeSummaryDto,
  type IssueAccessCodeDto,
  IssueAccessCodeDtoSchema,
  type IssuedAccessCodeDto,
} from "@open-dpp/dto";
import { Session as SessionDomainEntity } from "../../identity/auth/domain/session";
import { AuthSession } from "../../identity/auth/presentation/decorators/auth-session.decorator";
import { UserHasRole } from "../../identity/auth/presentation/decorators/user-has-role.decorator";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { AccessCodesService } from "../application/services/access-codes.service";
import { ChallengeRegistry } from "../domain/challenge-registry";
import { ChallengeModeAdminDtoMapper } from "./challenge-mode-admin-dto.mapper";

/**
 * The Challenge Mode admin page: the Challenges and their Access Codes. Every endpoint is for
 * instance admins only and answers while Challenge Mode is off, so Replays stay reachable.
 */
@Controller("challenge-mode")
export class ChallengeModeAdminController {
  constructor(
    private readonly registry: ChallengeRegistry,
    private readonly accessCodesService: AccessCodesService,
  ) {}

  @Get("challenges")
  @UserHasRole([UserRole.ADMIN])
  listChallenges(): ChallengeSummaryDto[] {
    return this.registry
      .all()
      .map((challenge) => ChallengeModeAdminDtoMapper.toChallengeSummaryDto(challenge));
  }

  @Get("access-codes")
  @UserHasRole([UserRole.ADMIN])
  async listAccessCodes(): Promise<AccessCodeDto[]> {
    const items = await this.accessCodesService.list();
    return items.map((item) => ChallengeModeAdminDtoMapper.toAccessCodeDto(item));
  }

  @Post("access-codes")
  @UserHasRole([UserRole.ADMIN])
  async issueAccessCode(
    @AuthSession() session: SessionDomainEntity,
    @Body({ schema: IssueAccessCodeDtoSchema }) body: IssueAccessCodeDto,
  ): Promise<IssuedAccessCodeDto> {
    const issued = await this.accessCodesService.issue(body.challengeId, session.userId);
    return ChallengeModeAdminDtoMapper.toIssuedAccessCodeDto(issued);
  }

  @Delete("access-codes/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UserHasRole([UserRole.ADMIN])
  async deleteAccessCode(@Param("id") id: string): Promise<void> {
    await this.accessCodesService.delete(id);
  }
}
