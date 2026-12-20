import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { type WithdrawChallengeSessionDto, WithdrawChallengeSessionDtoSchema } from "@open-dpp/dto";
import { UserOrIpThrottlerGuard } from "../../common/throttler/user-or-ip.throttler-guard";
import { AllowAnonymous } from "../../identity/auth/presentation/decorators/allow-anonymous.decorator";
import { ReplayDeletionService } from "../application/services/replay-deletion.service";
import { ACCESS_CODE_RATE_LIMIT } from "./access-code-rate-limit";

/**
 * Withdrawal after the end, from any browser, with the Access Code the Participant started with.
 * The one Challenge endpoint that answers while Challenge Mode is off.
 */
@Controller("challenge-mode")
export class ChallengeWithdrawalController {
  constructor(private readonly replayDeletionService: ReplayDeletionService) {}

  /**
   * 204 deleted; 409 if there is nothing left to delete (withdrawn or deleted before); 403 for a
   * code that started no Challenge Session.
   */
  @Post("withdrawals")
  @AllowAnonymous()
  @UseGuards(UserOrIpThrottlerGuard)
  @Throttle({ default: ACCESS_CODE_RATE_LIMIT })
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdraw(
    @Body({ schema: WithdrawChallengeSessionDtoSchema }) body: WithdrawChallengeSessionDto,
  ): Promise<void> {
    await this.replayDeletionService.withdrawWithAccessCode(body.accessCode);
  }
}
