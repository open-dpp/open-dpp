import { z } from "zod";

/** The most a Replay stores: three busy hours come to about 40 MB. */
export const REPLAY_CAP_BYTES = 100 * 1024 * 1024;

/** A batch as the backend measured it, before it is counted. */
export const MeasuredReplayBatchSchema = z.strictObject({
  tabId: z.string().min(1),
  segmentId: z.string().min(1),
  /** The bytes of its events as stored. No single batch comes near the cap. */
  bytes: z.number().int().min(1).max(REPLAY_CAP_BYTES),
  /** Browser time of its first and last event. */
  firstEventAt: z.date(),
  lastEventAt: z.date(),
});
export type MeasuredReplayBatch = z.infer<typeof MeasuredReplayBatchSchema>;

/** The batch that would have taken the Replay past its cap, which was not stored. */
export const ReplayCutOffSchema = z.strictObject({
  /** Server time. */
  at: z.date(),
  tabId: z.string().min(1),
  segmentId: z.string().min(1),
});
export type ReplayCutOff = z.infer<typeof ReplayCutOffSchema>;

/**
 * What the Challenge Session keeps about its Replay, updated with every stored batch. Event times
 * are the Participant's browser clock. A Challenge Session without one has no recording.
 */
export const ReplaySummarySchema = z.strictObject({
  bytes: z.number().int().min(0),
  batchCount: z.number().int().min(0),
  firstEventAt: z.date(),
  lastEventAt: z.date(),
  /** Set once a batch would have passed the cap; no batch is stored after it. */
  cutOff: ReplayCutOffSchema.optional(),
});
export type ReplaySummary = z.infer<typeof ReplaySummarySchema>;

/** Whether storing `batch` as well would take the Replay past the cap. */
export function wouldPassCap(summary: ReplaySummary | undefined, batch: MeasuredReplayBatch) {
  return (summary?.bytes ?? 0) + batch.bytes > REPLAY_CAP_BYTES;
}

function earlier(a: Date, b: Date): Date {
  return a <= b ? a : b;
}

function later(a: Date, b: Date): Date {
  return a >= b ? a : b;
}

/** The summary once `batch` is stored as well. */
export function withBatchCounted(
  summary: ReplaySummary | undefined,
  batch: MeasuredReplayBatch,
): ReplaySummary {
  if (!summary) {
    return {
      bytes: batch.bytes,
      batchCount: 1,
      firstEventAt: batch.firstEventAt,
      lastEventAt: batch.lastEventAt,
    };
  }
  return {
    ...summary,
    bytes: summary.bytes + batch.bytes,
    batchCount: summary.batchCount + 1,
    firstEventAt: earlier(summary.firstEventAt, batch.firstEventAt),
    lastEventAt: later(summary.lastEventAt, batch.lastEventAt),
  };
}
