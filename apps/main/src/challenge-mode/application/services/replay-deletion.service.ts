import { Injectable } from "@nestjs/common";
import { TransactionService } from "../../../database/transaction.service";
import { DateTime } from "../../../lib/date-time";
import type { ChallengeSession, ReplayDeletion } from "../../domain/challenge-session";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";
import { ReplayBatchRepository } from "../../infrastructure/adapters/replay-batch.repository";
import type { ParticipantView } from "./challenge-participant.service";
import { ParticipantSessionFinder } from "./participant-session.finder";
import { retryOnStaleSave } from "./retry";
import { TypedAccessCodeFinder } from "./typed-access-code.finder";

/**
 * The one deletion of a Challenge Session's Replay, Participant name and Task outcomes, whether
 * the Participant withdraws or an instance admin deletes the Replay.
 */
@Injectable()
export class ReplayDeletionService {
  constructor(
    private readonly sessionFinder: ParticipantSessionFinder,
    private readonly typedAccessCodeFinder: TypedAccessCodeFinder,
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly replayBatchRepository: ReplayBatchRepository,
    private readonly transactionService: TransactionService,
  ) {}

  /**
   * Withdrawal in the browser of the Challenge Session ("Stop and delete recording" in the dock):
   * ends it as withdrawn if it still runs. Like every call through the Challenge cookie, nothing
   * works while Challenge Mode is off.
   */
  async withdrawCurrentSession(cookieToken: string | undefined): Promise<ParticipantView> {
    const { challengeSession, challenge } = await this.sessionFinder.findInBrowser(cookieToken);
    const now = DateTime.now();
    const withdrawn = await this.deleteReplayOf(challengeSession.id, {
      at: now,
      by: "participant",
    });
    return { challengeSession: withdrawn, challenge, now };
  }

  /**
   * Withdrawal from any browser with the Access Code the Challenge Session started with: ends it as
   * withdrawn if it still runs. Works while Challenge Mode is off, so switching off never blocks
   * withdrawal. Every code that started no Challenge Session gets the one `AccessCodeNotValidError`.
   */
  async withdrawWithAccessCode(typedCode: string): Promise<void> {
    const accessCode = await this.typedAccessCodeFinder.find(typedCode);
    await this.deleteReplayOf(accessCode.challengeSessionIdToWithdraw(), {
      at: DateTime.now(),
      by: "participant",
    });
  }

  /**
   * An instance admin's delete: the same as a withdrawal, but only once the Challenge Session has
   * ended. Works while Challenge Mode is off, until the deletion date.
   */
  async deleteAsAdmin(challengeSessionId: string): Promise<void> {
    await this.deleteReplayOf(challengeSessionId, { at: DateTime.now(), by: "admin" });
  }

  /**
   * Deletes the batches and changes the Challenge Session in one transaction. An upload writes the
   * Challenge Session as well, so a racing one either comes first and its batch is deleted here,
   * or comes after and finds the Replay deleted.
   */
  private async deleteReplayOf(
    challengeSessionId: string,
    deletion: ReplayDeletion,
  ): Promise<ChallengeSession> {
    return retryOnStaleSave(() =>
      this.transactionService.withTransaction(async (options) => {
        const latest = await this.challengeSessionRepository.findOneByIdOrFail(
          challengeSessionId,
          options,
        );
        const deleted = latest.withReplayDeleted(deletion);
        await this.replayBatchRepository.deleteAllOf(challengeSessionId, options);
        return this.challengeSessionRepository.save(deleted, options);
      }),
    );
  }
}
