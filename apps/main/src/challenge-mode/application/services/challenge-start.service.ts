import { Inject, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { DisplayLanguageEnum, type DisplayLanguageType } from "@open-dpp/dto";
import { EnvService } from "@open-dpp/env";
import { ConflictError } from "@open-dpp/exception";
import { TransactionService } from "../../../database/transaction.service";
import { SessionsService } from "../../../identity/auth/application/services/sessions.service";
import type { BetterAuthHeaders } from "../../../identity/auth/domain/better-auth-headers";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { DateTime } from "../../../lib/date-time";
import {
  type AccessCode,
  type AccessCodeHasher,
  AccessCodeNotValidError,
  readTypedAccessCode,
} from "../../domain/access-code";
import type { Challenge } from "../../domain/challenge";
import {
  assertChallengeCanStart,
  availabilityOf,
  type ChallengeAvailability,
  type ConsentSettings,
  consentFactsOf,
} from "../../domain/challenge-availability";
import { newChallengeCookieToken } from "../../domain/challenge-cookie-token";
import { ChallengeRegistry } from "../../domain/challenge-registry";
import { ChallengeSession } from "../../domain/challenge-session";
import { type ConsentText, consentTextIn, storedConsentText } from "../../domain/consent-text";
import { AccessCodeRepository } from "../../infrastructure/adapters/access-code.repository";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";
import { ACCESS_CODE_HASHER } from "./access-codes.service";
import { ChallengeSessionEndingService } from "./challenge-session-ending.service";
import { mergeSetCookies } from "./merge-set-cookies";
import { PreparedOrganizationPreparation } from "./prepared-organization.preparation";

/** How long a start may prepare before the Participant sees an error; tests shorten it. */
export const CHALLENGE_PREPARATION_TIMEOUT_MS = Symbol("CHALLENGE_PREPARATION_TIMEOUT_MS");
export const DEFAULT_CHALLENGE_PREPARATION_TIMEOUT_MS = 60_000;

const WITHDRAW_PATH = "/challenge/withdraw";

export interface ChallengeStartRequest {
  challengeId: string;
  participantName: string;
  /** As typed; read leniently. */
  accessCode: string;
  language: DisplayLanguageType;
}

/** What the browser that starts sends along: its Challenge cookie and its sign-in. */
export interface StartingBrowser {
  challengeCookieToken: string | undefined;
  authHeaders: BetterAuthHeaders;
}

export type ChallengeLanding = { kind: "passports"; organizationId: string } | { kind: "sign-in" };

export interface StartedChallenge {
  challengeSession: ChallengeSession;
  /** For the Challenge cookie; only its hash is stored. */
  cookieToken: string;
  landing: ChallengeLanding;
  /** The cookies that sign whoever was signed in out, and the throwaway User in. */
  setCookies: string[];
}

export interface ChallengeAvailabilityView {
  challengeId: string;
  challenge: Challenge | undefined;
  availability: ChallengeAvailability;
  consent: Record<DisplayLanguageType, ConsentText> | null;
  runningSession: { challengeSession: ChallengeSession; challenge: Challenge } | null;
}

interface Prepared {
  challengeSession: ChallengeSession;
  landing: ChallengeLanding;
  signInCookies: string[];
}

/** The way into a Challenge Session: what the start page learns first, and the start itself. */
@Injectable()
export class ChallengeStartService {
  private readonly logger = new Logger(ChallengeStartService.name);

  constructor(
    private readonly registry: ChallengeRegistry,
    private readonly instanceSettingsService: InstanceSettingsService,
    private readonly accessCodeRepository: AccessCodeRepository,
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly transactionService: TransactionService,
    @Inject(ACCESS_CODE_HASHER) private readonly hasher: AccessCodeHasher,
    private readonly preparation: PreparedOrganizationPreparation,
    private readonly ending: ChallengeSessionEndingService,
    private readonly sessionsService: SessionsService,
    private readonly envService: EnvService,
    @Inject(CHALLENGE_PREPARATION_TIMEOUT_MS) private readonly preparationTimeoutMs: number,
  ) {}

  /** Answers while Challenge Mode is off too, so the start page can say so. */
  async availability(
    challengeId: string,
    challengeCookieToken: string | undefined,
  ): Promise<ChallengeAvailabilityView> {
    const settings = await this.startSettings();
    const challenge = this.registry.find(challengeId);
    const availability = availabilityOf(challenge, settings);
    const running = await this.ending.findRunningInBrowser(challengeCookieToken, DateTime.now());
    const runningChallenge = running && this.registry.find(running.challengeId);
    return {
      challengeId,
      challenge,
      availability,
      consent: availability.available ? consentInEveryLanguage(settings) : null,
      runningSession:
        running && runningChallenge
          ? { challengeSession: running, challenge: runningChallenge }
          : null,
    };
  }

  /**
   * Redeems the Access Code, writes the Challenge Session first, prepares what the Challenge
   * starts in, and only then clears the browser: a failed start changes nothing in it and leaves
   * the code usable.
   */
  async start(request: ChallengeStartRequest, browser: StartingBrowser): Promise<StartedChallenge> {
    const settings = await this.startSettings();
    const challenge = this.registry.find(request.challengeId);
    assertChallengeCanStart(challenge, settings);
    const cookieToken = newChallengeCookieToken();
    const now = DateTime.now();
    const challengeSession = ChallengeSession.start({
      challenge,
      participantName: request.participantName,
      language: request.language,
      consentText: storedConsentText(consentTextIn(request.language, consentFactsOf(settings))),
      startedAt: now,
      retentionDays: settings.retentionDays,
      cookieTokenHash: cookieToken.hash,
    });
    const recorded = await this.recordAndRedeem(challengeSession, request.accessCode, challenge);
    const prepared = await this.prepare(recorded.challengeSession, recorded.accessCode, challenge);
    const setCookies = await this.clearBrowser(browser, prepared.signInCookies);
    return {
      challengeSession: prepared.challengeSession,
      cookieToken: cookieToken.token,
      landing: prepared.landing,
      setCookies,
    };
  }

  /** The Challenge Session and the used code in one transaction: two racing starts get one. */
  private async recordAndRedeem(
    challengeSession: ChallengeSession,
    typedCode: string,
    challenge: Challenge,
  ): Promise<{ challengeSession: ChallengeSession; accessCode: AccessCode }> {
    const characters = readTypedAccessCode(typedCode);
    const accessCode = characters
      ? await this.accessCodeRepository.findOneByCodeHash(this.hasher.hash(characters))
      : null;
    if (!accessCode) {
      throw new AccessCodeNotValidError();
    }
    const redeemed = accessCode.redeemFor(
      challenge.id,
      challengeSession.id,
      challengeSession.startedAt,
    );
    try {
      return await this.transactionService.withTransaction(async (options) => ({
        challengeSession: await this.challengeSessionRepository.save(challengeSession, options),
        accessCode: await this.accessCodeRepository.save(redeemed, options),
      }));
    } catch (error) {
      if (error instanceof ConflictError) {
        // another start used the code first
        throw new AccessCodeNotValidError();
      }
      throw error;
    }
  }

  /** On failure the code is given back and the Challenge Session ends as failed. */
  private async prepare(
    challengeSession: ChallengeSession,
    accessCode: AccessCode,
    challenge: Challenge,
  ): Promise<Prepared> {
    const giveUp = new AbortController();
    const preparing = this.prepareStart(challengeSession, challenge, giveUp.signal);
    try {
      return await this.withinTimeLimit(preparing, giveUp);
    } catch (error) {
      this.logger.warn(
        `Preparation of Challenge Session ${challengeSession.id} failed; its Access Code stays usable`,
        error,
      );
      await this.release(accessCode, challengeSession.id);
      if (giveUp.signal.aborted) {
        // still making something: end it once it stops, so it names everything made
        void preparing.then(
          () => this.endAsFailed(challengeSession.id),
          () => this.endAsFailed(challengeSession.id),
        );
      } else {
        await this.endAsFailed(challengeSession.id);
      }
      throw new ServiceUnavailableException("The session could not be prepared");
    }
  }

  /** What the Participant starts in; a Challenge that starts before sign-up makes nothing. */
  private async prepareStart(
    challengeSession: ChallengeSession,
    challenge: Challenge,
    signal: AbortSignal,
  ): Promise<Prepared> {
    const { start } = challenge;
    if (start.kind === "before-sign-up") {
      await this.ending.assertMayHandOver(challengeSession.id);
      return { challengeSession, landing: { kind: "sign-in" }, signInCookies: [] };
    }
    const prepared = await this.preparation.prepare(challengeSession, start, signal);
    return {
      challengeSession: prepared.challengeSession,
      landing: { kind: "passports", organizationId: prepared.organizationId },
      signInCookies: prepared.signInCookies,
    };
  }

  /** Gives up after the time limit; `giveUp` then stops the preparation before its next step. */
  private async withinTimeLimit<T>(preparing: Promise<T>, giveUp: AbortController): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        giveUp.abort();
        reject(new Error(`Preparation took longer than ${this.preparationTimeoutMs} ms`));
      }, this.preparationTimeoutMs);
    });
    try {
      return await Promise.race([preparing, timedOut]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async release(accessCode: AccessCode, challengeSessionId: string): Promise<void> {
    try {
      await this.accessCodeRepository.save(accessCode.releasedFrom(challengeSessionId));
    } catch (error) {
      this.logger.error(
        `Access Code ${accessCode.id} stays used by the failed Challenge Session ${challengeSessionId}`,
        error,
      );
    }
  }

  /** Never throws: the record then only computes as running until its time limit. */
  private async endAsFailed(challengeSessionId: string): Promise<void> {
    try {
      await this.ending.endAsFailed(challengeSessionId);
    } catch (error) {
      this.logger.error(`Could not end the failed Challenge Session ${challengeSessionId}`, error);
    }
  }

  /**
   * Ends a Challenge Session running in this browser and signs out whoever is signed in. The new
   * Challenge Session has started by now, so a failure here is logged and the start goes on: the
   * fresh cookies replace the old ones in the browser anyway.
   */
  private async clearBrowser(browser: StartingBrowser, signInCookies: string[]): Promise<string[]> {
    try {
      await this.ending.endInBrowser(browser.challengeCookieToken, "replaced");
    } catch (error) {
      this.logger.error("Could not end the Challenge Session this start replaces", error);
    }
    try {
      const signedIn = await this.sessionsService.getSession(
        new Headers({ ...browser.authHeaders }),
      );
      const signOutCookies = signedIn
        ? await this.sessionsService.expiredSessionCookies(browser.authHeaders)
        : [];
      return mergeSetCookies(signOutCookies, signInCookies);
    } catch (error) {
      this.logger.error("Could not sign out whoever was signed in before the start", error);
      return signInCookies;
    }
  }

  /** What the availability and the consent depend on. */
  private async startSettings(): Promise<ConsentSettings> {
    const settings = await this.instanceSettingsService.getSettings();
    const origin = this.envService.get("OPEN_DPP_URL").replace(/\/+$/, "");
    return {
      challengeModeEnabled: settings.challengeModeEnabled.value,
      recordingController: settings.challengeRecordingController.value,
      privacyNoticeUrl: settings.challengePrivacyNoticeUrl.value,
      retentionDays: settings.challengeReplayRetentionDays.value,
      withdrawUrl: `${origin}${WITHDRAW_PATH}`,
      signupEnabled: settings.signupEnabled.value,
      organizationCreationEnabled: settings.organizationCreationEnabled.value,
    };
  }
}

function consentInEveryLanguage(
  settings: ConsentSettings,
): Record<DisplayLanguageType, ConsentText> {
  const facts = consentFactsOf(settings);
  return Object.fromEntries(
    DisplayLanguageEnum.options.map((language) => [language, consentTextIn(language, facts)]),
  ) as Record<DisplayLanguageType, ConsentText>;
}
