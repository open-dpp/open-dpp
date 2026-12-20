import { Injectable } from "@nestjs/common";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { DateTime } from "../../../lib/date-time";
import { hashChallengeCookieToken } from "../../domain/challenge-cookie-token";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";

/** Reads how far ahead of real time a browser's requests run. */
@Injectable()
export class SimulatedClockReader {
  constructor(
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly instanceSettingsService: InstanceSettingsService,
  ) {}

  /**
   * How far ahead of real time the Simulated Clock of the Challenge Session this Challenge cookie
   * names runs. 0, for real time, without a cookie (which looks nothing up), while Challenge Mode
   * is off, for an unknown token, and once the Challenge Session has ended.
   */
  async offsetInBrowser(cookieToken: string | undefined): Promise<number> {
    if (!cookieToken) {
      return 0;
    }
    const settings = await this.instanceSettingsService.getSettings();
    if (!settings.challengeModeEnabled.value) {
      return 0;
    }
    const challengeSession = await this.challengeSessionRepository.findOneByCookieTokenHash(
      hashChallengeCookieToken(cookieToken),
    );
    return challengeSession?.clockOffsetAt(DateTime.now()) ?? 0;
  }
}
