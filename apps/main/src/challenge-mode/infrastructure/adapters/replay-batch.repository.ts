import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { parseOrThrow } from "@open-dpp/exception";
import type { Model } from "mongoose";
import type { DbSessionOptions } from "../../../database/query-options";
import {
  type ReplayBatch,
  type ReplayBatchMeta,
  ReplayBatchMetaSchema,
} from "../../domain/replay-batch";
import { ReplayBatchMapper } from "../mappers/replay-batch.mapper";
import {
  type ReplayBatchDocument,
  ReplayBatchDoc,
  ReplayBatchSchemaVersion,
} from "../schemas/replay-batch.schema";

/** Everything of a batch but its events. */
const META_PROJECTION = {
  _id: 0,
  ...Object.fromEntries(Object.keys(ReplayBatchMetaSchema.shape).map((field) => [field, 1])),
};

@Injectable()
export class ReplayBatchRepository {
  constructor(
    @InjectModel(ReplayBatchDoc.name)
    private readonly model: Model<ReplayBatchDocument>,
  ) {}

  /** A repeat of a stored batch fails on the unique index. */
  async insert(batch: ReplayBatch, options?: DbSessionOptions): Promise<void> {
    await new this.model({
      ...ReplayBatchMapper.toPersistence(batch),
      _schemaVersion: ReplayBatchSchemaVersion.v1_0_0,
    }).save({ session: options?.session });
  }

  /** Whether the batch with this number of this segment is stored already. */
  async exists(batch: ReplayBatch, options?: DbSessionOptions): Promise<boolean> {
    const found = await this.model
      .exists({
        challengeSessionId: { $eq: batch.challengeSessionId },
        segmentId: { $eq: batch.segmentId },
        number: { $eq: batch.number },
      })
      .session(options?.session ?? null)
      .exec();
    return found !== null;
  }

  /** Deletes every batch of a Challenge Session's Replay. */
  async deleteAllOf(challengeSessionId: string, options?: DbSessionOptions): Promise<void> {
    await this.model
      .deleteMany({ challengeSessionId: { $eq: challengeSessionId } })
      .session(options?.session ?? null)
      .exec();
  }

  /** What every batch of a Challenge Session's Replay tells about its segment. */
  async findMetaOf(challengeSessionId: string): Promise<ReplayBatchMeta[]> {
    const documents = await this.model
      .find({ challengeSessionId: { $eq: challengeSessionId } }, META_PROJECTION)
      .sort({ segmentId: 1, number: 1 })
      .lean()
      .exec();
    return documents.map((document) =>
      parseOrThrow(ReplayBatchMetaSchema, document, "stored Replay batch"),
    );
  }

  /** The Challenge Session that holds a batch of this segment, if any. */
  async findHolderOfSegment(
    segmentId: string,
    options?: DbSessionOptions,
  ): Promise<string | undefined> {
    const found = await this.model
      .findOne({ segmentId: { $eq: segmentId } }, { _id: 0, challengeSessionId: 1 })
      .session(options?.session ?? null)
      .lean<Pick<ReplayBatchDoc, "challengeSessionId">>()
      .exec();
    return found?.challengeSessionId;
  }

  /** Whether a Challenge Session's Replay has a batch of this segment. */
  async hasSegment(challengeSessionId: string, segmentId: string): Promise<boolean> {
    const found = await this.model
      .exists({ challengeSessionId: { $eq: challengeSessionId }, segmentId: { $eq: segmentId } })
      .exec();
    return found !== null;
  }

  /**
   * One segment's events as the text of one JSON array, in pieces read batch by batch in their
   * order, so a long segment is never held in memory at once.
   */
  async *eventsJsonOf(challengeSessionId: string, segmentId: string): AsyncGenerator<string> {
    const cursor = this.model
      .find(
        { challengeSessionId: { $eq: challengeSessionId }, segmentId: { $eq: segmentId } },
        { _id: 0, eventsJson: 1 },
      )
      .sort({ number: 1 })
      .lean<Pick<ReplayBatchDoc, "eventsJson">>()
      .cursor();
    yield "[";
    let separator = "";
    for await (const { eventsJson } of cursor) {
      // each batch holds at least one event, so the text inside its brackets is never empty
      yield separator + eventsJson.slice(1, -1);
      separator = ",";
    }
    yield "]";
  }
}
