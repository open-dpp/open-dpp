import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReplayEventType } from "./replay-event-type.ts";
import { startSegmentUpload } from "./replay-segment-upload.ts";

const NOW = new Date("2026-12-22T09:00:00.000Z");

const { META, FULL_SNAPSHOT, INCREMENTAL_SNAPSHOT: INCREMENTAL } = ReplayEventType;

function event(type: number, extra: Record<string, unknown> = {}) {
  return { type, timestamp: Date.now(), data: {}, ...extra };
}

function upload() {
  const send = vi.fn().mockResolvedValue(204);
  const onBroken = vi.fn();
  const onRefused = vi.fn();
  const segment = startSegmentUpload({
    tabId: "tab-1",
    segmentId: "segment-a",
    send,
    onBroken,
    onRefused,
  });
  return { segment, send, onBroken, onRefused };
}

describe("startSegmentUpload", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends the events it holds as batch 0 every 5 seconds, not before", async () => {
    const { segment, send } = upload();
    const moved = event(INCREMENTAL, { data: { source: 1 } });

    segment.add(moved);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(send).toHaveBeenCalledExactlyOnceWith(
      {
        tabId: "tab-1",
        segmentId: "segment-a",
        number: 0,
        sentAt: NOW.getTime() + 5_000,
        events: [moved],
      },
      { keepalive: false },
    );
  });

  it("sends at once after a full snapshot, with the events before it", async () => {
    const { segment, send } = upload();
    const meta = event(META, { data: { href: "http://localhost/", width: 1440, height: 900 } });
    const snapshot = event(FULL_SNAPSHOT, { data: { node: {} } });

    segment.add(meta);
    segment.add(snapshot);
    await vi.advanceTimersByTimeAsync(0);

    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ number: 0, sentAt: NOW.getTime(), events: [meta, snapshot] }),
      { keepalive: false },
    );
  });

  it("numbers the batches of a segment from 0 and sends nothing while no event waits", async () => {
    const { segment, send } = upload();

    segment.add(event(INCREMENTAL));
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.advanceTimersByTimeAsync(5_000);
    segment.add(event(INCREMENTAL));
    await vi.advanceTimersByTimeAsync(5_000);

    expect(send.mock.calls.map(([batch]) => batch.number)).toEqual([0, 1]);
  });

  it("sends one batch at a time: the next waits until the one before is stored", async () => {
    const { segment, send } = upload();
    let store: (status: number) => void = () => {};
    send.mockImplementationOnce(() => new Promise((resolve) => (store = resolve)));

    segment.add(event(FULL_SNAPSHOT));
    segment.add(event(INCREMENTAL));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(send).toHaveBeenCalledOnce();
    store(204);
    await vi.advanceTimersByTimeAsync(0);

    expect(send.mock.calls.map(([batch]) => batch.number)).toEqual([0, 1]);
  });

  describe("a batch that fails", () => {
    it("is sent again after growing pauses, stamped anew, until it is stored", async () => {
      const { segment, send } = upload();
      send
        .mockRejectedValueOnce(new Error("Network Error"))
        .mockResolvedValueOnce(429)
        .mockResolvedValueOnce(503);

      segment.add(event(FULL_SNAPSHOT));
      await vi.advanceTimersByTimeAsync(999);
      expect(send).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(send).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1_999);
      expect(send).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(send).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(4_000);

      expect(
        send.mock.calls.map(([batch]) => [batch.number, batch.sentAt - NOW.getTime()]),
      ).toEqual([
        [0, 0],
        [0, 1_000],
        [0, 3_000],
        [0, 7_000],
      ]);
    });

    it("is given up after about a minute: the segment breaks and sends nothing more", async () => {
      const { segment, send, onBroken } = upload();
      send.mockRejectedValue(new Error("Network Error"));

      segment.add(event(FULL_SNAPSHOT));
      segment.add(event(INCREMENTAL));
      await vi.advanceTimersByTimeAsync(59_999);
      expect(onBroken).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onBroken).toHaveBeenCalledOnce();
      const attempts = send.mock.calls.length;
      segment.add(event(INCREMENTAL));
      await vi.advanceTimersByTimeAsync(60_000);

      expect(send.mock.calls.every(([batch]) => batch.number === 0)).toBe(true);
      expect(send).toHaveBeenCalledTimes(attempts);
    });

    it.each([400, 403, 404, 409, 413])(
      "stops on %i: the backend takes no more batches from this page load",
      async (status) => {
        const { segment, send, onRefused, onBroken } = upload();
        send.mockResolvedValueOnce(status);

        segment.add(event(FULL_SNAPSHOT));
        segment.add(event(INCREMENTAL));
        await vi.advanceTimersByTimeAsync(60_000);

        expect(send).toHaveBeenCalledOnce();
        expect(onRefused).toHaveBeenCalledOnce();
        expect(onBroken).not.toHaveBeenCalled();
      },
    );
  });

  describe("the upload limit of 5 MB", () => {
    const MiB = 1024 * 1024;
    /** What the backend takes per upload request: `5mb` in the body handler. */
    const UPLOAD_LIMIT_BYTES = 5 * MiB;

    function requestBytesOf(batch: object): number {
      return new TextEncoder().encode(JSON.stringify(batch)).byteLength;
    }

    it("splits what it holds into requests the backend takes, in order", async () => {
      const { segment, send } = upload();
      const big = [1, 2, 3].map((n) =>
        event(INCREMENTAL, { data: { n, text: "x".repeat(2 * MiB) } }),
      );

      big.forEach(segment.add);
      await vi.advanceTimersByTimeAsync(5_000);

      expect(send.mock.calls.map(([batch]) => [batch.number, batch.events])).toEqual([
        [0, [big[0], big[1]]],
        [1, [big[2]]],
      ]);
    });

    it("keeps every request under the limit, also for very many small events", async () => {
      const { segment, send } = upload();
      const small = Array.from({ length: 25_000 }, (_, n) =>
        event(INCREMENTAL, { data: { n, text: "x".repeat(200) } }),
      );

      small.forEach(segment.add);
      await vi.advanceTimersByTimeAsync(5_000);

      const batches = send.mock.calls.map(([batch]) => batch);
      expect(batches.length).toBeGreaterThan(1);
      expect(batches.flatMap((batch) => batch.events)).toHaveLength(small.length);
      for (const batch of batches) {
        expect(requestBytesOf(batch)).toBeLessThanOrEqual(UPLOAD_LIMIT_BYTES);
      }
    });

    it("sends an event of 4.5 MiB, which the backend still takes", async () => {
      const { segment, send, onRefused } = upload();

      segment.add(event(FULL_SNAPSHOT, { data: { text: "x".repeat(4.5 * MiB) } }));
      await vi.advanceTimersByTimeAsync(0);

      expect(onRefused).not.toHaveBeenCalled();
      expect(send).toHaveBeenCalledOnce();
    });

    it("stops at an event no request can carry, and sends nothing of it", async () => {
      const { segment, send, onRefused } = upload();

      segment.add(event(FULL_SNAPSHOT, { data: { text: "x".repeat(5 * MiB) } }));
      await vi.advanceTimersByTimeAsync(5_000);

      expect(send).not.toHaveBeenCalled();
      expect(onRefused).toHaveBeenCalledOnce();
    });
  });

  describe("at the end of the segment", () => {
    it("finishing sends what it holds and the batches still waiting, then nothing more", async () => {
      const { segment, send } = upload();
      send.mockRejectedValueOnce(new Error("Network Error"));

      segment.add(event(FULL_SNAPSHOT));
      segment.add(event(INCREMENTAL));
      segment.finish();
      segment.add(event(INCREMENTAL));
      await vi.advanceTimersByTimeAsync(60_000);

      expect(send.mock.calls.map(([batch]) => batch.number)).toEqual([0, 0, 1]);
    });

    it("discarding drops what it holds and every batch still waiting, also one to send again", async () => {
      const { segment, send, onBroken, onRefused } = upload();
      send.mockRejectedValueOnce(new Error("Network Error"));

      segment.add(event(FULL_SNAPSHOT));
      segment.add(event(INCREMENTAL));
      await vi.advanceTimersByTimeAsync(0);
      segment.discard();
      segment.add(event(FULL_SNAPSHOT));
      await vi.advanceTimersByTimeAsync(60_000);

      expect(send).toHaveBeenCalledOnce();
      expect(onBroken).not.toHaveBeenCalled();
      expect(onRefused).not.toHaveBeenCalled();
    });
  });

  describe("when the page is hidden", () => {
    it("sends what it holds at once, with keepalive while the batch is under 60 KiB", async () => {
      const { segment, send } = upload();
      const typed = event(INCREMENTAL, { data: { text: "x".repeat(50 * 1024) } });

      segment.add(typed);
      segment.pageHidden();
      await vi.advanceTimersByTimeAsync(0);

      expect(send).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ number: 0, events: [typed] }),
        { keepalive: true },
      );
    });

    it("sends a larger batch without keepalive, which a page may not send while unloading", async () => {
      const { segment, send } = upload();

      segment.add(event(INCREMENTAL, { data: { text: "x".repeat(61 * 1024) } }));
      segment.pageHidden();
      await vi.advanceTimersByTimeAsync(0);

      expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ number: 0 }), {
        keepalive: false,
      });
    });
  });
});
