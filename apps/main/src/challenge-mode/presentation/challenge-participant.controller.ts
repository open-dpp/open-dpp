import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  type ChallengeProgressDto,
  type ClockMoveRequestDto,
  ClockMoveRequestDtoSchema,
  type ChallengeReportDto,
  ChallengeReportDtoSchema,
  type ReplayBatchUploadDto,
  ReplayBatchUploadDtoSchema,
  type TaskRatingRequestDto,
  TaskRatingRequestDtoSchema,
} from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import type { Response } from "express";
import { z } from "zod";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { AllowAnonymous } from "../../identity/auth/presentation/decorators/allow-anonymous.decorator";
import { ChallengeParticipantService } from "../application/services/challenge-participant.service";
import { ChallengeReplayService } from "../application/services/challenge-replay.service";
import { ReplayDeletionService } from "../application/services/replay-deletion.service";
import {
  challengeCookieIsSecure,
  challengeCookieTokenOf,
  challengeDroppedCookie,
} from "./challenge-cookie";
import { ChallengeProgressDtoMapper } from "./challenge-progress-dto.mapper";

/** A Task id as the dock got it; an unknown one is refused by the domain. */
const TaskIdParamSchema = z.string().min(1).max(100);

/**
 * Every report and every clock move is its own entry; the limit keeps the Challenge Session document
 * bounded.
 */
const ENTRY_RATE_LIMIT = { limit: 30, ttl: 60_000 } as const;

/** Every tab uploads about 12 batches a minute, so this allows 10 tabs. */
const REPLAY_UPLOAD_RATE_LIMIT = { limit: 120, ttl: 60_000 } as const;

/**
 * The Participant's Challenge Session in this browser. Anonymous to the sign-in, because Onboarding
 * runs before any User exists: the Challenge cookie is the only credential.
 */
@Controller("challenge-mode/sessions/current")
export class ChallengeParticipantController {
  constructor(
    private readonly participantService: ChallengeParticipantService,
    private readonly replayService: ChallengeReplayService,
    private readonly replayDeletionService: ReplayDeletionService,
    private readonly envService: EnvService,
  ) {}

  /** Polled every 2 seconds by every tab that shows the dock. */
  @Get()
  @AllowAnonymous()
  async progress(
    @Headers("cookie") cookieHeader: string | undefined,
  ): Promise<ChallengeProgressDto> {
    const view = await this.participantService.progress(challengeCookieTokenOf(cookieHeader));
    return ChallengeProgressDtoMapper.toDto(view);
  }

  /**
   * Close, once the Challenge Session has ended: drops the Challenge cookie, so the dock goes from
   * every tab of the browser. 409 while the session runs.
   */
  @Delete()
  @AllowAnonymous()
  @HttpCode(HttpStatus.NO_CONTENT)
  async close(
    @Headers("cookie") cookieHeader: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.participantService.close(challengeCookieTokenOf(cookieHeader));
    response.setHeader(
      "Set-Cookie",
      challengeDroppedCookie(challengeCookieIsSecure(this.envService.get("OPEN_DPP_URL"))),
    );
  }

  /** "I've done this": only on the active Task, and only if the Participant marks it done. */
  @Post("tasks/:taskId/done")
  @AllowAnonymous()
  @HttpCode(HttpStatus.OK)
  async markDone(
    @Headers("cookie") cookieHeader: string | undefined,
    @Param("taskId", { schema: TaskIdParamSchema }) taskId: string,
  ): Promise<ChallengeProgressDto> {
    const view = await this.participantService.markDone(
      challengeCookieTokenOf(cookieHeader),
      taskId,
    );
    return ChallengeProgressDtoMapper.toDto(view);
  }

  /** Only on the active Task; there is no way back to it. */
  @Post("tasks/:taskId/give-up")
  @AllowAnonymous()
  @HttpCode(HttpStatus.OK)
  async giveUp(
    @Headers("cookie") cookieHeader: string | undefined,
    @Param("taskId", { schema: TaskIdParamSchema }) taskId: string,
  ): Promise<ChallengeProgressDto> {
    const view = await this.participantService.giveUp(challengeCookieTokenOf(cookieHeader), taskId);
    return ChallengeProgressDtoMapper.toDto(view);
  }

  /** Once per completed Task: a score and/or a comment, or a skip. */
  @Post("tasks/:taskId/rating")
  @AllowAnonymous()
  @HttpCode(HttpStatus.OK)
  async rate(
    @Headers("cookie") cookieHeader: string | undefined,
    @Param("taskId", { schema: TaskIdParamSchema }) taskId: string,
    @Body({ schema: TaskRatingRequestDtoSchema }) body: TaskRatingRequestDto,
  ): Promise<ChallengeProgressDto> {
    const view = await this.participantService.rate(
      challengeCookieTokenOf(cookieHeader),
      taskId,
      body,
    );
    return ChallengeProgressDtoMapper.toDto(view);
  }

  /**
   * Withdrawal ("Stop and delete recording" in the dock): deletes the Replay, the Participant's
   * name and every Task outcome at once, and ends the Challenge Session as withdrawn if it still
   * runs. 409 once there is nothing left to delete.
   */
  @Post("withdrawal")
  @AllowAnonymous()
  @HttpCode(HttpStatus.OK)
  async withdraw(
    @Headers("cookie") cookieHeader: string | undefined,
  ): Promise<ChallengeProgressDto> {
    const view = await this.replayDeletionService.withdrawCurrentSession(
      challengeCookieTokenOf(cookieHeader),
    );
    return ChallengeProgressDtoMapper.toDto(view);
  }

  /**
   * Moves the Simulated Clock forward by one step. The answer carries the new offset; the browser
   * shows it only once the answer is there.
   */
  @Post("clock-moves")
  @AllowAnonymous()
  @UseGuards(UserOrIpThrottlerGuard)
  @Throttle({ default: ENTRY_RATE_LIMIT })
  @HttpCode(HttpStatus.OK)
  async moveClock(
    @Headers("cookie") cookieHeader: string | undefined,
    @Body({ schema: ClockMoveRequestDtoSchema }) body: ClockMoveRequestDto,
  ): Promise<ChallengeProgressDto> {
    const view = await this.participantService.moveClock(
      challengeCookieTokenOf(cookieHeader),
      body.step,
    );
    return ChallengeProgressDtoMapper.toDto(view);
  }

  /** What only the browser can tell. Fire and forget: the client never waits for it. */
  @Post("reports")
  @AllowAnonymous()
  @UseGuards(UserOrIpThrottlerGuard)
  @Throttle({ default: ENTRY_RATE_LIMIT })
  @HttpCode(HttpStatus.NO_CONTENT)
  async report(
    @Headers("cookie") cookieHeader: string | undefined,
    @Body({ schema: ChallengeReportDtoSchema }) body: ChallengeReportDto,
  ): Promise<void> {
    await this.participantService.report(challengeCookieTokenOf(cookieHeader), body);
  }

  /**
   * One numbered batch of the Replay from the recorder of one tab, stored once. 409 once the
   * Challenge Session takes no more batches (30 seconds after an ordinary end, at once after a
   * withdrawal), once the Replay is cut off, and for a segment another Challenge Session holds,
   * as after a new start in the same browser; the recorder stops on any of them.
   */
  @Post("replay-batches")
  @AllowAnonymous()
  @UseGuards(UserOrIpThrottlerGuard)
  @Throttle({ default: REPLAY_UPLOAD_RATE_LIMIT })
  @HttpCode(HttpStatus.NO_CONTENT)
  async uploadReplayBatch(
    @Headers("cookie") cookieHeader: string | undefined,
    @Body({ schema: ReplayBatchUploadDtoSchema }) body: ReplayBatchUploadDto,
  ): Promise<void> {
    await this.replayService.upload(challengeCookieTokenOf(cookieHeader), body);
  }
}
