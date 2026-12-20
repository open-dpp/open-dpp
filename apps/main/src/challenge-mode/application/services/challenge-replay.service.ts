import { Injectable } from "@nestjs/common";
import type { ReplayBatchUploadDto } from "@open-dpp/dto";
import { NotFoundError } from "@open-dpp/exception";
import { TransactionService } from "../../../database/transaction.service";
import { DateTime } from "../../../lib/date-time";
import { isDuplicateKeyError } from "../../../lib/mongo-errors";
import type { ReplayCutOffError } from "../../domain/challenge-session";
import { ReplayBatch } from "../../domain/replay-batch";
import { type ReplaySegments, replaySegmentsOf } from "../../domain/replay-segments";
import { ChallengeSessionRepository } from "../../infrastructure/adapters/challenge-session.repository";
import { ReplayBatchRepository } from "../../infrastructure/adapters/replay-batch.repository";
import { ParticipantSessionFinder } from "./participant-session.finder";
import { retryOnStaleSave } from "./retry";

/**
 * The Replay of a Challenge Session: batches the Participant's browser uploads, and the segments
 * instance admins play.
 */
@Injectable()
export class ChallengeReplayService {
  constructor(
    private readonly sessionFinder: ParticipantSessionFinder,
    private readonly challengeSessionRepository: ChallengeSessionRepository,
    private readonly replayBatchRepository: ReplayBatchRepository,
    private readonly transactionService: TransactionService,
  ) {}

  /**
   * Stores a batch from the Participant's browser once, and counts it in the Challenge Session's
   * Replay summary. A repeat is ignored. The domain refuses it with a `ConflictError` once the
   * Challenge Session takes no more batches, when the Replay reaches its cap, and for a segment
   * another Challenge Session holds.
   */
  async upload(cookieToken: string | undefined, upload: ReplayBatchUploadDto): Promise<void> {
    const { challengeSession } = await this.sessionFinder.findInBrowser(cookieToken);
    const batch = ReplayBatch.receive({
      ...upload,
      challengeSessionId: challengeSession.id,
      receivedAt: DateTime.now(),
    });
    const refusal = await this.store(batch);
    if (refusal) {
      throw refusal;
    }
  }

  /**
   * The batch and the summary change in one transaction that writes the Challenge Session. A
   * deletion that writes it as well therefore either comes after the upload and deletes its batch,
   * or comes first and the upload, tried again, sees the end and stores nothing.
   * Returns the cut-off refusal, saved but not yet thrown.
   */
  private async store(batch: ReplayBatch): Promise<ReplayCutOffError | undefined> {
    try {
      return await retryOnStaleSave(() =>
        this.transactionService.withTransaction(async (options) => {
          if (await this.replayBatchRepository.exists(batch, options)) {
            return undefined;
          }
          const latest = await this.challengeSessionRepository.findOneByIdOrFail(
            batch.challengeSessionId,
            options,
          );
          const segmentHolderId = await this.replayBatchRepository.findHolderOfSegment(
            batch.segmentId,
            options,
          );
          const decision = latest.withReplayBatch(
            batch.measured,
            batch.receivedAt,
            segmentHolderId,
          );
          if (!decision.refusal) {
            await this.replayBatchRepository.insert(batch, options);
          }
          await this.challengeSessionRepository.save(decision.challengeSession, options);
          return decision.refusal;
        }),
      );
    } catch (error) {
      // the same batch, sent twice at once, was stored by the other request
      if (isDuplicateKeyError(error)) {
        return undefined;
      }
      throw error;
    }
  }

  /** A Challenge Session's Replay: its segments in the order they started, and its cut-off. */
  async replayOf(challengeSessionId: string): Promise<ReplaySegments> {
    const challengeSession = await this.challengeSessionRepository.findOneById(challengeSessionId);
    if (!challengeSession) {
      throw new NotFoundError(`No Challenge Session ${challengeSessionId}`);
    }
    const batches = await this.replayBatchRepository.findMetaOf(challengeSessionId);
    return replaySegmentsOf(batches, challengeSession.replay?.cutOff);
  }

  /** One segment's events as the text of one JSON array, read batch by batch. */
  async eventsOf(challengeSessionId: string, segmentId: string): Promise<AsyncIterable<string>> {
    if (!(await this.replayBatchRepository.hasSegment(challengeSessionId, segmentId))) {
      throw new NotFoundError(`No segment ${segmentId} in the Replay of ${challengeSessionId}`);
    }
    return this.replayBatchRepository.eventsJsonOf(challengeSessionId, segmentId);
  }
}
