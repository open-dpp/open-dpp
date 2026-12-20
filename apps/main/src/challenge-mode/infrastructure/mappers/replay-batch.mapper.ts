import type { ReplayBatch, ReplayBatchPlain } from "../../domain/replay-batch";
import type { ReplayBatchSchemaVersionType } from "../schemas/replay-batch.schema";

export type ReplayBatchPersistence = Omit<ReplayBatchPlain, "id"> & {
  _id: string;
  _schemaVersion?: ReplayBatchSchemaVersionType;
};

/** Batches are only written whole; reads take their meta or their events, never a whole batch. */
export class ReplayBatchMapper {
  static toPersistence(batch: ReplayBatch): ReplayBatchPersistence {
    const { id, ...rest } = batch.toPlain();
    return { _id: id, ...rest };
  }
}
