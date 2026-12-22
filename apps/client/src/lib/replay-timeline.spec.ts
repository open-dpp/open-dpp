import type { ReplayDto, ReplayEventDto } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import {
  afterStart,
  listedSession,
  replaySegment,
} from "./listed-challenge-session.test-helpers.ts";
import { makeReplayTimeline } from "./replay-timeline.ts";

const MINUTE = 60_000;

/**
 * Two tabs: "tab-z" records from 0:10 to 5:10 and again after a reload from 11:02 to 14:02;
 * "tab-a" from 2:59 to 9:59. Each browser clock runs off the server's by its clock difference.
 */
const TWO_TABS: ReplayDto = {
  segments: [
    replaySegment({
      id: "z-1",
      tabId: "tab-z",
      startedAt: afterStart(8_000),
      endedAt: afterStart(308_000),
      clockDifferenceMs: 2_000,
    }),
    replaySegment({
      id: "a-1",
      tabId: "tab-a",
      startedAt: afterStart(180_000),
      endedAt: afterStart(600_000),
      clockDifferenceMs: -1_000,
    }),
    replaySegment({
      id: "z-2",
      tabId: "tab-z",
      startedAt: afterStart(660_000),
      endedAt: afterStart(840_000),
      clockDifferenceMs: 2_000,
    }),
  ],
  cutOff: null,
};

function interaction(browserMs: number): ReplayEventDto {
  return { type: 3, timestamp: Date.parse(afterStart(browserMs)), data: { source: 2 } };
}

describe("makeReplayTimeline", () => {
  it("runs from the start of the session to its end, in real time", () => {
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS);

    expect(timeline.durationMs).toBe(15 * MINUTE);
  });

  it("places every segment on the server's clock by its clock difference", () => {
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS);

    expect(timeline.segments).toEqual([
      { id: "z-1", tabId: "tab-z", tabNumber: 1, startMs: 10_000, endMs: 310_000 },
      { id: "a-1", tabId: "tab-a", tabNumber: 2, startMs: 179_000, endMs: 599_000 },
      { id: "z-2", tabId: "tab-z", tabNumber: 1, startMs: 662_000, endMs: 842_000 },
    ]);
  });

  it("numbers the tabs in the order they first recorded", () => {
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS);

    expect(timeline.tabs).toEqual([
      { tabId: "tab-z", number: 1 },
      { tabId: "tab-a", number: 2 },
    ]);
  });

  it("follows the tab that started most recently where tabs overlap, unless one is chosen", () => {
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS);

    expect(timeline.segmentAt(200_000, null)?.id).toBe("a-1");
    expect(timeline.segmentAt(200_000, "tab-z")?.id).toBe("z-1");
    // the chosen tab recorded nothing here, so the other one shows
    expect(timeline.segmentAt(400_000, "tab-z")?.id).toBe("a-1");
  });

  it("says what covers each moment: a segment, a gap, or nothing after the last segment", () => {
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS);

    expect(timeline.coverageAt(5_000, null)).toEqual({ kind: "gap", fromMs: 0, toMs: 10_000 });
    expect(timeline.coverageAt(300_000, null)).toEqual({
      kind: "playing",
      segment: expect.objectContaining({ id: "a-1" }),
    });
    expect(timeline.coverageAt(620_000, null)).toEqual({
      kind: "gap",
      fromMs: 599_000,
      toMs: 662_000,
    });
    expect(timeline.coverageAt(850_000, null)).toEqual({
      kind: "after-last",
      fromMs: 842_000,
      toMs: 900_000,
    });
  });

  it("says nothing was recorded anywhere when no segment arrived", () => {
    const timeline = makeReplayTimeline(listedSession({ recorded: false }), {
      segments: [],
      cutOff: null,
    });

    expect(timeline.coverageAt(0, null)).toEqual({ kind: "none" });
    expect(timeline.firstFrameMs).toBe(0);
  });

  it("places the cut-off in server time and covers everything after it", () => {
    const timeline = makeReplayTimeline(listedSession(), {
      segments: TWO_TABS.segments.slice(0, 2),
      cutOff: { at: afterStart(630_000), tabId: "tab-z", segmentId: "z-2" },
    });

    expect(timeline.cutOffMs).toBe(630_000);
    expect(timeline.coverageAt(700_000, null)).toEqual({ kind: "cut-off", atMs: 630_000 });
    expect(timeline.coverageAt(300_000, null).kind).toBe("playing");
  });

  it("gives the cut-off's tab a lane, even when none of its segments was stored", () => {
    const timeline = makeReplayTimeline(listedSession(), {
      segments: TWO_TABS.segments.slice(0, 2),
      cutOff: { at: afterStart(630_000), tabId: "tab-reloaded", segmentId: "never-stored" },
    });

    expect(timeline.tabs).toEqual([
      { tabId: "tab-z", number: 1 },
      { tabId: "tab-a", number: 2 },
      { tabId: "tab-reloaded", number: 3 },
    ]);
    expect(timeline.cutOffTabId).toBe("tab-reloaded");
  });

  it("tells the real time at each moment", () => {
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS);

    expect(timeline.realTimeAt(90_000)).toEqual(new Date(afterStart(90_000)));
  });

  it("opens on the first picture rather than on the hand-over before it", () => {
    expect(makeReplayTimeline(listedSession(), TWO_TABS).firstFrameMs).toBe(10_000);
  });

  it("draws a section per Task reached, from when it came up to its outcome", () => {
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS);

    expect(timeline.sections).toEqual([
      { number: 1, task: expect.objectContaining({ id: "own-access" }), fromMs: 0, toMs: 120_000 },
      {
        number: 2,
        task: expect.objectContaining({ id: "email-proof" }),
        fromMs: 150_000,
        toMs: 400_000,
      },
      // still active when the session ended
      {
        number: 3,
        task: expect.objectContaining({ id: "organization" }),
        fromMs: 400_000,
        toMs: 900_000,
      },
    ]);
  });

  it("knows the Task under the playhead, also while its rating was asked", () => {
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS);

    expect(timeline.sectionAt(60_000)?.number).toBe(1);
    expect(timeline.sectionAt(130_000)?.number).toBe(1);
    expect(timeline.sectionAt(500_000)?.number).toBe(3);
  });

  it("knows how far the Simulated Clock ran ahead at each moment", () => {
    const timeline = makeReplayTimeline(
      listedSession({
        clockMoves: [
          { at: afterStart(300_000), offsetMs: 3_600_000 },
          { at: afterStart(500_000), offsetMs: 90_000_000 },
        ],
      }),
      TWO_TABS,
    );

    expect(timeline.simulatedOffsetAt(299_999)).toBe(0);
    expect(timeline.simulatedOffsetAt(300_000)).toBe(3_600_000);
    expect(timeline.simulatedOffsetAt(600_000)).toBe(90_000_000);
  });

  describe("skipping idle time", () => {
    const events = new Map<string, ReplayEventDto[]>([
      // browser times: with a clock difference of 2 s these land at 0:22, 0:27 and 1:32
      ["z-1", [interaction(20_000), interaction(25_000), interaction(90_000)]],
      ["a-1", []],
      ["z-2", []],
    ]);
    const timeline = makeReplayTimeline(listedSession(), TWO_TABS, events);

    it("jumps over more than 12 seconds without interaction, keeping a moment on either side", () => {
      expect(timeline.skipFrom(40_000)).toBe(90_500);
      expect(timeline.skipFrom(28_000)).toBeNull();
    });

    it("jumps over a gap of more than 3 seconds to the next segment, and past the last to the end", () => {
      expect(timeline.skipFrom(620_000)).toBe(662_000);
      expect(timeline.skipFrom(850_000)).toBe(900_000);
    });

    it("never jumps inside a short gap", () => {
      const short = makeReplayTimeline(listedSession(), {
        segments: [
          replaySegment({ id: "s-1", startedAt: afterStart(0), endedAt: afterStart(10_000) }),
          replaySegment({ id: "s-2", startedAt: afterStart(12_000), endedAt: afterStart(20_000) }),
        ],
        cutOff: null,
      });

      expect(short.skipFrom(11_000)).toBeNull();
    });
  });
});
