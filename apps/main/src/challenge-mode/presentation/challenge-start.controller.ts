import { Body, Controller, Get, Headers, Param, Post, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Throttle } from "@nestjs/throttler";
import {
  type ChallengeAvailabilityDto,
  type StartChallengeSessionDto,
  StartChallengeSessionDtoSchema,
  type StartedChallengeSessionDto,
} from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import type { Response } from "express";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { extractBetterAuthHeaders } from "../../identity/auth/domain/better-auth-headers";
import { AllowAnonymous } from "../../identity/auth/presentation/decorators/allow-anonymous.decorator";
import { ChallengeStartService } from "../application/services/challenge-start.service";
import { challengeCookieTokenOf, challengeSetCookie } from "./challenge-cookie";
import { ChallengeStartDtoMapper } from "./challenge-start-dto.mapper";

/** A Challenge's slug as the link names it; an unknown one is answered, not refused. */
const ChallengeIdParamSchema = z.string().min(1).max(100);

/** Starts per minute and network: single-use codes of 40 bits cannot be guessed at this rate. */
const START_RATE_LIMIT = { limit: 5, ttl: 60_000 } as const;

/** The Participant's way in: anonymous, because nobody is signed in before a Challenge starts. */
@Controller("challenge-mode")
export class ChallengeStartController {
  constructor(
    private readonly startService: ChallengeStartService,
    private readonly envService: EnvService,
  ) {}

  /** What the start page shows before anyone types. Answers while Challenge Mode is off. */
  @Get("challenges/:challengeId/availability")
  @AllowAnonymous()
  async availability(
    @Param("challengeId", { schema: ChallengeIdParamSchema }) challengeId: string,
    @Headers("cookie") cookieHeader: string | undefined,
  ): Promise<ChallengeAvailabilityDto> {
    const view = await this.startService.availability(
      challengeId,
      challengeCookieTokenOf(cookieHeader),
    );
    return ChallengeStartDtoMapper.toAvailabilityDto(view);
  }

  @Post("sessions")
  @AllowAnonymous()
  @UseGuards(UserOrIpThrottlerGuard)
  @Throttle({ default: START_RATE_LIMIT })
  async start(
    @Body({ schema: StartChallengeSessionDtoSchema }) body: StartChallengeSessionDto,
    @Headers() headers: Record<string, string>,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StartedChallengeSessionDto> {
    const started = await this.startService.start(body, {
      challengeCookieToken: challengeCookieTokenOf(headers.cookie),
      authHeaders: extractBetterAuthHeaders(headers),
    });
    const secure = this.envService.get("OPEN_DPP_URL").startsWith("https:");
    response.setHeader("Set-Cookie", [
      ...started.setCookies,
      challengeSetCookie(started.cookieToken, started.challengeSession.deletionDate, secure),
    ]);
    return ChallengeStartDtoMapper.toStartedDto(started);
  }
}
