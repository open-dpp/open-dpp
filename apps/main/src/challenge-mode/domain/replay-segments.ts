import { type ReplayBatchMeta, spanOf } from "./replay-batch";
import type { ReplayCutOff } from "./replay-summary";

/** One recording run: one page load in one tab, starting with a full snapshot. */
export interface ReplaySegment {
  id: string;
  tabId: string;
  /** Browser time of its first and last event. */
  startedAt: Date;
  endedAt: Date;
  /**
   * How far the server's clock runs ahead of the browser's, in milliseconds: subtract it from a
   * server time to place it on the segment's timeline. The smallest gap between sending and
   * receiving among its batches, the one least delayed on the way.
   */
  clockDifferenceMs: number;
  bytes: number;
  batchCount: number;
}

/** A Replay as the Replay view loads it: its segments, and where it was cut off. */
export interface ReplaySegments {
  segments: ReplaySegment[];
  /** The batch that would have passed the cap; its segment may have no stored batch at all. */
  cutOff: ReplayCutOff | undefined;
}

function segmentOf(batches: readonly ReplayBatchMeta[]): ReplaySegment {
  const [first] = batches;
  const starts = spanOf(batches.map((batch) => batch.firstEventAt.getTime()));
  const ends = spanOf(batches.map((batch) => batch.lastEventAt.getTime()));
  const delays = spanOf(
    batches.map((batch) => batch.receivedAt.getTime() - batch.sentAt.getTime()),
  );
  return {
    id: first.segmentId,
    tabId: first.tabId,
    startedAt: new Date(starts.earliest),
    endedAt: new Date(ends.latest),
    clockDifferenceMs: delays.earliest,
    bytes: batches.reduce((sum, batch) => sum + batch.bytes, 0),
    batchCount: batches.length,
  };
}

/**
 * The segments of a Replay, computed from its batches when they are asked for, in the order they
 * started. Segments of two tabs may overlap.
 */
export function replaySegmentsOf(
  batches: readonly ReplayBatchMeta[],
  cutOff: ReplayCutOff | undefined,
): ReplaySegments {
  const bySegment = Map.groupBy(batches, (batch) => batch.segmentId);
  const segments = [...bySegment.values()]
    .map((segmentBatches) => segmentOf(segmentBatches))
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime() || a.id.localeCompare(b.id));
  return { segments, cutOff };
}
