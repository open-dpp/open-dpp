import type { ReplayBatchUploadDto, ReplayEventDto } from "@open-dpp/dto";
import { HTTPCode } from "../stores/http-codes.ts";
import { ReplayEventType } from "./replay-event-type.ts";

/** How often a segment sends the events it holds. */
const BATCH_INTERVAL_MS = 5_000;
/**
 * The largest batch sent with `keepalive` when the page is hidden: browsers allow 64 KiB in all for
 * the requests a page sends while it unloads.
 */
const KEEPALIVE_MAX_BYTES = 60 * 1024;
/** What the backend takes per upload request (`5mb` in its body handler). */
const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
/** Room in a request for everything but its events: ids, number, time, brackets. */
const ENVELOPE_BYTES = 16 * 1024;
/**
 * The pauses before a failed batch is sent again: about a minute in all. After the last one fails
 * too, the batch is given up.
 */
const RETRY_PAUSES_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000] as const;

/** What became of one attempt to send a batch. */
type Outcome = "stored" | "retry" | "refused";

/** One attempt's outcome, with the status the backend answered, if any. */
interface Answer {
  outcome: Outcome;
  status?: number;
}

/**
 * Stored on any 2xx. Sent again when no answer came, on 429 and on a server error. Refused on any
 * other answer: 409 when the Challenge Session takes no more batches, 403 and 404 when it or
 * Challenge Mode is gone, 400 and 413 when sending it again would not help.
 */
function outcomeOf(status: number | undefined): Outcome {
  if (status === undefined || status === HTTPCode.TOO_MANY_REQUESTS) {
    return "retry";
  }
  if (status >= 200 && status < 300) {
    return "stored";
  }
  return status >= HTTPCode.INTERNAL_SERVER_ERROR ? "retry" : "refused";
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const encoder = new TextEncoder();

function bytesOf(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).byteLength;
}

/**
 * The events in order, packed into as few requests the backend takes as their order allows; none
 * when a single event does not fit into one. Each event also costs the comma before it.
 */
function packedIntoBatches(events: readonly ReplayEventDto[]): ReplayEventDto[][] | undefined {
  const maxBytes = UPLOAD_MAX_BYTES - ENVELOPE_BYTES;
  const sizes = events.map((event) => bytesOf(event) + 1);
  if (sizes.some((size) => size > maxBytes)) {
    return undefined;
  }
  const packed = events.reduce<{ batches: ReplayEventDto[][]; bytes: number }>(
    ({ batches, bytes }, event, index) => {
      const size = sizes[index];
      const last = batches.at(-1);
      if (last && bytes + size <= maxBytes) {
        return { batches: [...batches.slice(0, -1), [...last, event]], bytes: bytes + size };
      }
      return { batches: [...batches, [event]], bytes: size };
    },
    { batches: [], bytes: 0 },
  );
  return packed.batches;
}

interface QueuedBatch {
  number: number;
  events: ReplayEventDto[];
  keepalive: boolean;
}

interface SegmentUploadOptions {
  tabId: string;
  segmentId: string;
  /** Sends one batch and answers its HTTP status; rejects only when no answer came. */
  send: (batch: ReplayBatchUploadDto, how: { keepalive: boolean }) => Promise<number>;
  /** A batch was given up, so this segment cannot go on: start a new one. */
  onBroken: () => void;
  /** The backend takes no more batches from this page load; `reason` is for the log. */
  onRefused: (reason: string) => void;
}

export interface SegmentUpload {
  /** One event of the segment, as rrweb emits it. */
  add: (event: ReplayEventDto) => void;
  /** Sends what it holds at once, as the page may be about to unload. */
  pageHidden: () => void;
  /** The segment has ended: sends what it holds and takes no more events. */
  finish: () => void;
  /** Drops every event it holds or still has to send, as after a withdrawal. */
  discard: () => void;
}

/**
 * The upload of one segment of a Replay: one page load in one tab, starting with a full snapshot.
 * It sends the segment's events as numbered batches, one at a time. A plain object with its own
 * timers rather than a composable: it holds no state a component shows, and a broken segment is
 * replaced by a new one while the same dock stays mounted.
 */
export function startSegmentUpload(options: SegmentUploadOptions): SegmentUpload {
  let held: ReplayEventDto[] = [];
  /** Taken from `held` and numbered, waiting to be sent in order. */
  let queue: QueuedBatch[] = [];
  let nextNumber = 0;
  let sending = false;
  /** No event is taken any more; the batches still waiting are sent. */
  let finished = false;
  /** Nothing is sent any more. */
  let stopped = false;

  /** Nothing more of this segment is sent. */
  function stop(): void {
    stopped = true;
    held = [];
    queue = [];
    clearInterval(interval);
  }

  function refused(reason: string): void {
    stop();
    options.onRefused(reason);
  }

  async function sendOnce(batch: QueuedBatch): Promise<Answer> {
    try {
      const status = await options.send(
        {
          tabId: options.tabId,
          segmentId: options.segmentId,
          number: batch.number,
          sentAt: Date.now(),
          events: batch.events,
        },
        { keepalive: batch.keepalive },
      );
      return { outcome: outcomeOf(status), status };
    } catch {
      return { outcome: outcomeOf(undefined) };
    }
  }

  /** Sends one batch, again after each pause while it fails; "retry" when it was given up. */
  async function sendWithRetries(batch: QueuedBatch): Promise<Answer> {
    let answer = await sendOnce(batch);
    for (const pause of RETRY_PAUSES_MS) {
      if (answer.outcome !== "retry") {
        return answer;
      }
      await wait(pause);
      if (stopped) {
        return answer;
      }
      answer = await sendOnce(batch);
    }
    return answer;
  }

  /** Sends the queued batches one at a time, so a segment never gets a hole before its end. */
  async function sendQueued(): Promise<void> {
    if (sending || stopped || queue.length === 0) {
      return;
    }
    sending = true;
    const [next] = queue;
    const { outcome, status } = await sendWithRetries(next);
    sending = false;
    if (stopped) {
      return;
    }
    if (outcome === "refused") {
      refused(`batch ${next.number} was answered ${status}`);
      return;
    }
    if (outcome === "retry") {
      stop();
      options.onBroken();
      return;
    }
    queue = queue.slice(1);
    await sendQueued();
  }

  function sendHeld({ hiding = false } = {}): void {
    if (held.length === 0) {
      return;
    }
    const batches = packedIntoBatches(held);
    if (!batches) {
      refused("an event is larger than any upload may be");
      return;
    }
    const keepalive = hiding && batches.length === 1 && bytesOf(held) < KEEPALIVE_MAX_BYTES;
    queue = [
      ...queue,
      ...batches.map((events, index) => ({ number: nextNumber + index, events, keepalive })),
    ];
    nextNumber += batches.length;
    held = [];
    void sendQueued();
  }

  const interval = setInterval(() => sendHeld(), BATCH_INTERVAL_MS);

  return {
    add(event) {
      if (finished || stopped) {
        return;
      }
      held = [...held, event];
      if (event.type === ReplayEventType.FULL_SNAPSHOT) {
        sendHeld();
      }
    },
    pageHidden() {
      sendHeld({ hiding: true });
    },
    finish() {
      sendHeld();
      finished = true;
      clearInterval(interval);
    },
    discard() {
      stop();
    },
  };
}
