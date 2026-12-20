import { randomUUID } from "node:crypto";
import { ValueError } from "@open-dpp/exception";
import { z } from "zod";
import type { MeasuredReplayBatch } from "./replay-summary";

const ReplayBatchPropsSchema = z.strictObject({
  id: z.string().min(1),
  challengeSessionId: z.string().min(1),
  tabId: z.string().min(1),
  segmentId: z.string().min(1),
  number: z.number().int().min(0),
  /**
   * The events as one JSON text, never parsed again: rrweb copies DOM attribute names into its
   * events, and some of them are no valid MongoDB field names.
   */
  eventsJson: z.string().min(2),
  eventCount: z.number().int().min(1),
  bytes: z.number().int().min(1),
  /** Browser time of its first and last event, and when the browser sent it. */
  firstEventAt: z.date(),
  lastEventAt: z.date(),
  sentAt: z.date(),
  /** Server time. */
  receivedAt: z.date(),
});
type ReplayBatchProps = z.infer<typeof ReplayBatchPropsSchema>;
export type ReplayBatchPlain = ReplayBatchProps;

/** What a stored batch tells about its segment, without its events. */
export const ReplayBatchMetaSchema = ReplayBatchPropsSchema.pick({
  tabId: true,
  segmentId: true,
  number: true,
  bytes: true,
  firstEventAt: true,
  lastEventAt: true,
  sentAt: true,
  receivedAt: true,
});
export type ReplayBatchMeta = z.infer<typeof ReplayBatchMetaSchema>;

/**
 * The earliest and the latest of `times`, which must not be empty. A loop, not `Math.min(...)`: a
 * batch of 5 MB may hold more events than a call takes arguments.
 */
export function spanOf(times: readonly number[]): { earliest: number; latest: number } {
  let earliest = times[0];
  let latest = times[0];
  for (const time of times) {
    earliest = Math.min(earliest, time);
    latest = Math.max(latest, time);
  }
  return { earliest, latest };
}

/** An rrweb event, checked only for its type and its time on the browser clock. */
export interface RecordedEvent {
  type: number;
  timestamp: number;
}

export interface ReceivedReplayBatch {
  challengeSessionId: string;
  tabId: string;
  segmentId: string;
  number: number;
  events: readonly RecordedEvent[];
  /** Browser time, in milliseconds. */
  sentAt: number;
  receivedAt: Date;
}

function parseProps(props: unknown): ReplayBatchProps {
  const result = ReplayBatchPropsSchema.safeParse(props);
  if (!result.success) {
    throw new ValueError(`Invalid Replay batch: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** One numbered batch of a segment of a Replay, as the backend stores it. */
export class ReplayBatch {
  private constructor(private readonly props: ReplayBatchProps) {}

  /** A batch as it arrived; its events are kept as JSON text from here on. */
  static receive(received: ReceivedReplayBatch): ReplayBatch {
    const eventsJson = JSON.stringify(received.events);
    const { earliest, latest } = spanOf(received.events.map((event) => event.timestamp));
    return new ReplayBatch(
      parseProps({
        id: randomUUID(),
        challengeSessionId: received.challengeSessionId,
        tabId: received.tabId,
        segmentId: received.segmentId,
        number: received.number,
        eventsJson,
        eventCount: received.events.length,
        bytes: Buffer.byteLength(eventsJson),
        firstEventAt: new Date(earliest),
        lastEventAt: new Date(latest),
        sentAt: new Date(received.sentAt),
        receivedAt: received.receivedAt,
      }),
    );
  }

  static fromPlain(plain: unknown): ReplayBatch {
    return new ReplayBatch(parseProps(plain));
  }

  toPlain(): ReplayBatchPlain {
    return { ...this.props };
  }

  get challengeSessionId() {
    return this.props.challengeSessionId;
  }

  get segmentId() {
    return this.props.segmentId;
  }

  get number() {
    return this.props.number;
  }

  get receivedAt() {
    return this.props.receivedAt;
  }

  /** What the Challenge Session counts in its Replay summary. */
  get measured(): MeasuredReplayBatch {
    const { tabId, segmentId, bytes, firstEventAt, lastEventAt } = this.props;
    return { tabId, segmentId, bytes, firstEventAt, lastEventAt };
  }
}
