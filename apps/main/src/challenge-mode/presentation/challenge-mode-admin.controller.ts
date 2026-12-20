import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  type AccessCodeDto,
  type ChallengeSummaryDto,
  type IssueAccessCodeDto,
  IssueAccessCodeDtoSchema,
  type IssuedAccessCodeDto,
  type ReplayDto,
  ReplayIdDtoSchema,
} from "@open-dpp/dto";
import { Session as SessionDomainEntity } from "../../identity/auth/domain/session";
import { AuthSession } from "../../identity/auth/presentation/decorators/auth-session.decorator";
import { UserHasRole } from "../../identity/auth/presentation/decorators/user-has-role.decorator";
import { UserRole } from "../../identity/users/domain/user-role.enum";
import { AccessCodesService } from "../application/services/access-codes.service";
import { ChallengeReplayService } from "../application/services/challenge-replay.service";
import { ReplayDeletionService } from "../application/services/replay-deletion.service";
import { ChallengeRegistry } from "../domain/challenge-registry";
import { ChallengeModeAdminDtoMapper } from "./challenge-mode-admin-dto.mapper";
import { ChallengeReplayDtoMapper } from "./challenge-replay-dto.mapper";
import { streamJson } from "./json-stream";

const ChallengeSessionIdParamSchema = z.string().min(1).max(100);

/**
 * The Challenge Mode admin page: the Challenges and their Access Codes. Every endpoint is for
 * instance admins only and answers while Challenge Mode is off, so Replays stay reachable.
 */
@Controller("challenge-mode")
export class ChallengeModeAdminController {
  private readonly logger = new Logger(ChallengeModeAdminController.name);

  constructor(
    private readonly registry: ChallengeRegistry,
    private readonly accessCodesService: AccessCodesService,
    private readonly replayService: ChallengeReplayService,
    private readonly replayDeletionService: ReplayDeletionService,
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

  /** A Challenge Session's Replay, without events: its segments in the order they started. */
  @Get("sessions/:challengeSessionId/replay")
  @UserHasRole([UserRole.ADMIN])
  async replay(
    @Param("challengeSessionId", { schema: ChallengeSessionIdParamSchema })
    challengeSessionId: string,
  ): Promise<ReplayDto> {
    const replay = await this.replayService.replayOf(challengeSessionId);
    return ChallengeReplayDtoMapper.toReplayDto(replay);
  }

  /**
   * Deletes what a withdrawal deletes: the Replay, the Participant's name and every Task outcome.
   * 409 while the Challenge Session runs, since no admin action ends one, and once there is
   * nothing left to delete.
   */
  @Delete("sessions/:challengeSessionId/replay")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UserHasRole([UserRole.ADMIN])
  async deleteReplay(
    @Param("challengeSessionId", { schema: ChallengeSessionIdParamSchema })
    challengeSessionId: string,
  ): Promise<void> {
    await this.replayDeletionService.deleteAsAdmin(challengeSessionId);
  }

  /**
   * One segment's events, as one JSON array in the order the recorder sent them, gzip-compressed
   * for a client that takes it (about 8 to 1). Untrusted input of the Participant's browser: play
   * it only in rrweb's sandboxed iframe.
   */
  @Get("sessions/:challengeSessionId/replay/segments/:segmentId/events")
  @UserHasRole([UserRole.ADMIN])
  async replaySegmentEvents(
    @Param("challengeSessionId", { schema: ChallengeSessionIdParamSchema })
    challengeSessionId: string,
    @Param("segmentId", { schema: ReplayIdDtoSchema }) segmentId: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const events = await this.replayService.eventsOf(challengeSessionId, segmentId);
    return streamJson(events, request, response, {
      logger: this.logger,
      failure: `Could not send segment ${segmentId} of the Replay of ${challengeSessionId}`,
    });
  }
}
