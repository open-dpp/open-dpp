import { Injectable, Logger } from "@nestjs/common";
import { TransactionService } from "../../../database/transaction.service";
import type { DbSessionOptions } from "../../../database/query-options";
import { SessionsRepository } from "../../../identity/auth/infrastructure/adapters/sessions.repository";
import { DateTime } from "../../../lib/date-time";
import { hashChallengeCookieToken } from "../../domain/challenge-cookie-token";
import { ChallengeRegistry } from "../../domain/challenge-registry";
import type { ChallengeSession, ExplicitEndReason } from "../../domain/challenge-session";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";
import { retryOnConflict } from "./retry";

type BrowserEndReason = Extract<ExplicitEndReason, "signed-out" | "replaced">;

/** Ends Challenge Sessions for the reasons outside the Participant's Tasks. */
@Injectable()
export class ChallengeSessionEndingService {
  private readonly logger = new Logger(ChallengeSessionEndingService.name);

  constructor(
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly registry: ChallengeRegistry,
    private readonly sessionsRepository: SessionsRepository,
    private readonly transactionService: TransactionService,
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

  /** A start whose preparation failed: the Participant never saw this Challenge Session. */
  async endAsFailed(id: string): Promise<void> {
    await this.end(id, "failed");
  }

  /**
   * Switching Challenge Mode off ends every running Challenge Session, and nobody stays signed in
   * as a throwaway User, not even after a session that had already ended. Each Challenge Session
   * is handled in its own transaction; one that fails is logged and skipped.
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
    await retryOnConflict(() => this.endIfRunning(id, reason));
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
      await this.sessionsRepository.deleteAllByUserId(userId, options);
    }
  }
}
