import { describe, expect, it } from "vitest";
import type { ReplayBatchMeta } from "./replay-batch";
import { replaySegmentsOf } from "./replay-segments";

/** Browser time on the day of the session, as `HH:MM:SS.mmm`. */
function at(time: string): Date {
  return new Date(`2027-03-01T${time}Z`);
}

function batch(overrides: Partial<ReplayBatchMeta> = {}): ReplayBatchMeta {
  return {
    tabId: "tab-1",
    segmentId: "segment-a",
    number: 0,
    bytes: 1_000,
    firstEventAt: at("10:00:00.000"),
    lastEventAt: at("10:00:05.000"),
    sentAt: at("10:00:05.100"),
    receivedAt: at("10:00:07.300"),
    ...overrides,
  };
}

describe("replaySegmentsOf", () => {
  it("has no segment without batches", () => {
    expect(replaySegmentsOf([], undefined)).toEqual({ segments: [], cutOff: undefined });
  });

  it("makes one segment of the batches of one page load", () => {
    const { segments } = replaySegmentsOf(
      [
        batch(),
        batch({
          number: 1,
          bytes: 300,
          firstEventAt: at("10:00:06.000"),
          lastEventAt: at("10:00:10.000"),
          sentAt: at("10:00:10.100"),
          receivedAt: at("10:00:12.250"),
        }),
      ],
      undefined,
    );

    expect(segments).toEqual([
      {
        id: "segment-a",
        tabId: "tab-1",
        startedAt: at("10:00:00.000"),
        endedAt: at("10:00:10.000"),
        // the smaller of 2 200 and 2 150 ms: the batch with the least delay on the way
        clockDifferenceMs: 2_150,
        bytes: 1_300,
        batchCount: 2,
      },
    ]);
  });

  it("lists the segments of every tab by their start, overlapping ones too", () => {
    const { segments } = replaySegmentsOf(
      [
        batch({ tabId: "tab-2", segmentId: "second-tab", firstEventAt: at("10:00:03.000") }),
        batch({ segmentId: "after-reload", firstEventAt: at("10:05:00.000") }),
        batch({ segmentId: "first-load" }),
      ],
      undefined,
    );

    expect(segments.map((segment) => [segment.id, segment.tabId])).toEqual([
      ["first-load", "tab-1"],
      ["second-tab", "tab-2"],
      ["after-reload", "tab-1"],
    ]);
  });

  it("tells where the Replay was cut off, even in a segment with no stored batch", () => {
    const cutOff = { at: at("10:30:00.000"), tabId: "tab-1", segmentId: "after-reload" };

    const replay = replaySegmentsOf([batch({ segmentId: "first-load" })], cutOff);

    expect(replay.segments.map((segment) => segment.id)).toEqual(["first-load"]);
    expect(replay.cutOff).toEqual(cutOff);
  });

  it("knows a browser clock that runs ahead of the server's", () => {
    const {
      segments: [segment],
    } = replaySegmentsOf(
      [batch({ sentAt: at("10:00:05.100"), receivedAt: at("10:00:04.900") })],
      undefined,
    );

    expect(segment.clockDifferenceMs).toBe(-200);
  });
});
