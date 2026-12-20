import { Injectable, Logger } from "@nestjs/common";
import { TransactionService } from "../../../database/transaction.service";
import type { DbSessionOptions } from "../../../database/query-options";
import { ApiKeysRepository } from "../../../identity/api-keys/infrastructure/api-keys.repository";
import { SessionsRepository } from "../../../identity/auth/infrastructure/adapters/sessions.repository";
import { TrustedClientGrantsRepository } from "../../../identity/auth/infrastructure/adapters/trusted-client-grants.repository";
import { InstanceSettingsService } from "../../../instance-settings/application/services/instance-settings.service";
import { DateTime } from "../../../lib/date-time";
import { hashChallengeCookieToken } from "../../domain/challenge-cookie-token";
import { ChallengeRegistry } from "../../domain/challenge-registry";
import type { ChallengeSession, ExplicitEndReason } from "../../domain/challenge-session";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";
import { retryOnStaleSave } from "./retry";

type BrowserEndReason = Extract<ExplicitEndReason, "signed-out" | "replaced">;

/**
 * Ends Challenge Sessions for the reasons outside the Participant's Tasks, and makes sure that
 * whoever a switch-off concerns is signed out: also a start the switch-off would have missed.
 */
@Injectable()
export class ChallengeSessionEndingService {
  private readonly logger = new Logger(ChallengeSessionEndingService.name);

  constructor(
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly registry: ChallengeRegistry,
    private readonly sessionsRepository: SessionsRepository,
    private readonly apiKeysRepository: ApiKeysRepository,
    private readonly trustedClientGrantsRepository: TrustedClientGrantsRepository,
    private readonly transactionService: TransactionService,
    private readonly instanceSettingsService: InstanceSettingsService,
  ) {}

  /** The Challenge Session that the browser's Challenge cookie names, if it still runs. */
  async findRunningInBrowser(
    cookieToken: string | undefined,
    now: Date,
  ): Promise<ChallengeSession | null> {
    if (!cookieToken) {
      return null;
    }
    const challengeSession = await this.challengeSessionRepository.findOneByCookieTokenHash(
      hashChallengeCookieToken(cookieToken),
    );
    return challengeSession?.isRunningAt(now) ? challengeSession : null;
  }

  /**
   * Ends the Challenge Session running in this browser, if there is one. While Challenge Mode is
   * off none runs: switching off ended them all.
   */
  async endInBrowser(cookieToken: string | undefined, reason: BrowserEndReason): Promise<void> {
    const running = await this.findRunningInBrowser(cookieToken, DateTime.now());
    if (running) {
      await this.end(running.id, reason);
    }
  }

  /**
   * Refuses a start's hand-over with a `ConflictError` unless its Challenge Session still runs and
   * Challenge Mode is still on. Switching off ends what runs, but misses a Challenge Session written
   * after it looked; that one is ended as switched off here. Asked once the sign-in exists, so a
   * switch-off after this point finds and revokes it.
   */
  async assertMayHandOver(id: string): Promise<void> {
    const settings = await this.instanceSettingsService.getSettings();
    const challengeModeEnabled = settings.challengeModeEnabled.value;
    if (!challengeModeEnabled) {
      await this.end(id, "switched-off");
    }
    const latest = await this.challengeSessionRepository.findOneByIdOrFail(id);
    latest.assertMayBeHandedOverAt(DateTime.now(), challengeModeEnabled);
  }

  /**
   * Revokes every sign-in of a throwaway User, the API keys it made and what it granted the
   * Trusted Client. An access token already issued stays valid until it expires (15 minutes): it
   * is verified without a lookup.
   */
  async signOut(throwawayUserId: string, options?: DbSessionOptions): Promise<void> {
    await this.sessionsRepository.deleteAllByUserId(throwawayUserId, options);
    await this.apiKeysRepository.deleteAllByUserId(throwawayUserId, options);
    await this.trustedClientGrantsRepository.deleteAllByUserId(throwawayUserId, options);
  }

  /** A start whose preparation failed: the Participant never saw this Challenge Session. */
  async endAsFailed(id: string): Promise<void> {
    await this.end(id, "failed");
  }

  /**
   * Switching Challenge Mode off ends every running Challenge Session, and nobody stays signed in
   * as a throwaway User, not even after a session that had already ended, nor through an API key
   * or a Trusted Client grant the throwaway User made. Each Challenge Session is handled in its
   * own transaction; one that fails is logged and skipped.
   */
  async endAllAsSwitchedOff(): Promise<number> {
    const now = DateTime.now();
    const withinLimit = await this.challengeSessionRepository.findAllWithinTimeLimitAt(now);
    let handled = 0;
    for (const challengeSession of withinLimit) {
      try {
        await this.transactionService.withTransaction(async (options) => {
          await this.endIfRunning(challengeSession.id, "switched-off", options);
          await this.signOutThrowawayUser(challengeSession, options);
        });
        handled += 1;
      } catch (error) {
        this.logger.warn(
          `Could not end Challenge Session ${challengeSession.id} as switched off`,
          error,
        );
      }
    }
    return handled;
  }

  /** Reloads and tries again when another request saved the Challenge Session in between. */
  private async end(id: string, reason: ExplicitEndReason): Promise<void> {
    await retryOnStaleSave(() => this.endIfRunning(id, reason));
  }

  private async endIfRunning(
    id: string,
    reason: ExplicitEndReason,
    options?: DbSessionOptions,
  ): Promise<void> {
    const challengeSession = await this.challengeSessionRepository.findOneByIdOrFail(id, options);
    const now = DateTime.now();
    if (challengeSession.isRunningAt(now)) {
      await this.challengeSessionRepository.save(challengeSession.withEnd(reason, now), options);
    }
  }

  private async signOutThrowawayUser(
    challengeSession: ChallengeSession,
    options: DbSessionOptions,
  ): Promise<void> {
    const challenge = this.registry.find(challengeSession.challengeId);
    const userId = challenge && challengeSession.throwawayUserIdFor(challenge);
    if (userId) {
      await this.signOut(userId, options);
    }
  }
}
