import { describe, expect, it } from "vitest";
import { ReplayBatch } from "./replay-batch";

const FIRST_EVENT_MS = 1_803_895_200_000;

function received(events: { type: number; timestamp: number }[]) {
  return ReplayBatch.receive({
    challengeSessionId: "session-1",
    tabId: "tab-1",
    segmentId: "segment-a",
    number: 0,
    events,
    sentAt: FIRST_EVENT_MS + 10_000,
    receivedAt: new Date(FIRST_EVENT_MS + 12_000),
  });
}

describe("ReplayBatch", () => {
  it("measures its events: bytes as stored, earliest and latest browser time", () => {
    const batch = received([
      { type: 3, timestamp: FIRST_EVENT_MS + 500 },
      { type: 2, timestamp: FIRST_EVENT_MS },
    ]);

    // [{"type":3,"timestamp":1803895200500},{"type":2,"timestamp":1803895200000}]
    expect(batch.measured).toEqual({
      tabId: "tab-1",
      segmentId: "segment-a",
      bytes: 75,
      firstEventAt: new Date(FIRST_EVENT_MS),
      lastEventAt: new Date(FIRST_EVENT_MS + 500),
    });
  });

  it("measures a batch of very many small events, as 5 MB can hold", () => {
    const events = Array.from({ length: 150_000 }, (_, index) => ({
      type: 3,
      timestamp: FIRST_EVENT_MS + index,
    }));

    const batch = received(events);

    expect(batch.measured.firstEventAt).toEqual(new Date(FIRST_EVENT_MS));
    expect(batch.measured.lastEventAt).toEqual(new Date(FIRST_EVENT_MS + 149_999));
  });
});
