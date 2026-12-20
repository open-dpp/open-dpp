import { Injectable } from "@nestjs/common";
import { NotFoundError } from "@open-dpp/exception";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import type { Challenge } from "../../domain/challenge";
import {
  hashChallengeCookieToken,
  NoChallengeSessionError,
} from "../../domain/challenge-cookie-token";
import { ChallengeRegistry } from "../../domain/challenge-registry";
import type { ChallengeSession } from "../../domain/challenge-session";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";

/** The Challenge Session a browser's Challenge cookie names, with its Challenge. */
export interface FoundInBrowser {
  challengeSession: ChallengeSession;
  challenge: Challenge;
}

/** Finds the Participant's Challenge Session for every call their browser makes. */
@Injectable()
export class ParticipantSessionFinder {
  constructor(
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly registry: ChallengeRegistry,
    private readonly instanceSettingsService: InstanceSettingsService,
  ) {}

  /**
   * A `NotFoundError` while Challenge Mode is off, as if nothing were there; a
   * `NoChallengeSessionError` (403) if the cookie is missing or names no Challenge Session.
   */
  async findInBrowser(cookieToken: string | undefined): Promise<FoundInBrowser> {
    const settings = await this.instanceSettingsService.getSettings();
    if (!settings.challengeModeEnabled.value) {
      throw new NotFoundError();
    }
    const challengeSession =
      cookieToken &&
      (await this.challengeSessionRepository.findOneByCookieTokenHash(
        hashChallengeCookieToken(cookieToken),
      ));
    const challenge = challengeSession && this.registry.find(challengeSession.challengeId);
    if (!challengeSession || !challenge) {
      throw new NoChallengeSessionError();
    }
    return { challengeSession, challenge };
  }
}
