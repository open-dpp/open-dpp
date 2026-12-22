import type { ReplayEventDto } from "@open-dpp/dto";
import { mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick, shallowRef } from "vue";
import {
  afterStart,
  listedSession,
  replaySegment,
} from "../lib/listed-challenge-session.test-helpers.ts";
import { makeReplayTimeline } from "../lib/replay-timeline.ts";

interface FakeReplayer {
  events: ReplayEventDto[];
  config: Record<string, unknown>;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  setConfig: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}

const rrweb = vi.hoisted(() => ({ replayers: [] as FakeReplayer[] }));

vi.mock("@rrweb/replay", () => ({
  Replayer: class {
    events: ReplayEventDto[];
    config: Record<string, unknown>;
    play = vi.fn();
    pause = vi.fn();
    setConfig = vi.fn();
    destroy = vi.fn();
    constructor(events: ReplayEventDto[], config: Record<string, unknown>) {
      this.events = events;
      this.config = config;
      rrweb.replayers.push(this as unknown as FakeReplayer);
    }
  },
}));
vi.mock("@rrweb/replay/dist/style.css", () => ({}));

import { type LoadedReplay, useReplayPlayer } from "./replay-player.ts";

/** A page load: rrweb's Meta event with the window size, then the full snapshot. */
function pageLoad(browserMs: number): ReplayEventDto[] {
  const timestamp = Date.parse(afterStart(browserMs));
  return [
    { type: 4, timestamp, data: { href: "https://nordrad.example/", width: 1280, height: 800 } },
    { type: 2, timestamp, data: { node: {} } },
  ];
}

/** Tab z records 0:10–5:10 and 11:02–14:02, tab a 2:59–9:59, all on the server's clock. */
const SEGMENTS = [
  replaySegment({
    id: "z-1",
    tabId: "tab-z",
    startedAt: afterStart(10_000),
    endedAt: afterStart(310_000),
  }),
  replaySegment({
    id: "a-1",
    tabId: "tab-a",
    startedAt: afterStart(179_000),
    endedAt: afterStart(599_000),
  }),
  replaySegment({
    id: "z-2",
    tabId: "tab-z",
    startedAt: afterStart(662_000),
    endedAt: afterStart(842_000),
  }),
];
const EVENTS = new Map(
  SEGMENTS.map((segment) => [
    segment.id,
    pageLoad(Date.parse(segment.startedAt) - Date.parse(afterStart(0))),
  ]),
);

function loaded(): LoadedReplay {
  return {
    timeline: makeReplayTimeline(listedSession(), { segments: SEGMENTS, cutOff: null }, EVENTS),
    events: EVENTS,
  };
}

describe("useReplayPlayer", () => {
  let wrapper: VueWrapper;
  let player: ReturnType<typeof useReplayPlayer>;
  let host: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "setTimeout",
        "clearTimeout",
        "performance",
      ],
    });
    rrweb.replayers.length = 0;
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.useRealTimers();
  });

  async function attach() {
    const replay = shallowRef<LoadedReplay | null>(loaded());
    wrapper = mount(
      defineComponent({
        setup() {
          player = useReplayPlayer(replay);
          return {};
        },
        template: "<div />",
      }),
    );
    host = document.createElement("div");
    player.attach(host);
    await nextTick();
  }

  function latestReplayer(): FakeReplayer {
    const replayer = rrweb.replayers.at(-1);
    if (!replayer) throw new Error("No Replayer was made");
    return replayer;
  }

  it("opens on the first picture: that segment's events in rrweb's sandbox, paused at its start", async () => {
    await attach();

    expect(player.currentMs.value).toBe(10_000);
    expect(latestReplayer().events).toEqual(EVENTS.get("z-1"));
    expect(latestReplayer().config).toMatchObject({ root: host, UNSAFE_replayCanvas: false });
    expect(latestReplayer().pause).toHaveBeenLastCalledWith(0);
    expect(player.viewport.value).toEqual({ width: 1280, height: 800 });
  });

  it("plays from the playhead and runs on in real time", async () => {
    await attach();

    player.toggle();
    vi.advanceTimersByTime(1_000);

    expect(player.playing.value).toBe(true);
    expect(latestReplayer().play).toHaveBeenLastCalledWith(0);
    expect(player.currentMs.value).toBeGreaterThan(10_900);
    expect(player.currentMs.value).toBeLessThanOrEqual(11_000);
  });

  it("moves to the tab that starts recording while it plays", async () => {
    await attach();
    player.skipIdle.value = false;
    player.seek(178_000);
    const first = latestReplayer();

    player.toggle();
    vi.advanceTimersByTime(2_000);

    expect(player.activeSegment.value?.id).toBe("a-1");
    expect(latestReplayer().events).toEqual(EVENTS.get("a-1"));
    expect(first.destroy).toHaveBeenCalled();
  });

  it("follows the newest tab where tabs overlap, and the chosen tab once one is chosen", async () => {
    await attach();

    player.seek(200_000);
    expect(latestReplayer().events).toEqual(EVENTS.get("a-1"));

    player.chooseTab("tab-z");
    expect(latestReplayer().events).toEqual(EVENTS.get("z-1"));
    expect(latestReplayer().pause).toHaveBeenLastCalledWith(190_000);
  });

  it("skips idle time while it plays and says how much it skipped", async () => {
    await attach();
    player.seek(20_000);

    player.toggle();
    vi.advanceTimersByTime(100);

    // nothing happened between the first page load and the second tab's: 2 s after the one and
    // 1.5 s before the other stay
    expect(player.currentMs.value).toBeGreaterThanOrEqual(177_500);
    expect(player.currentMs.value).toBeLessThan(178_000);
    expect(player.skippedMs.value).toBeGreaterThan(157_000);
    expect(latestReplayer().events).toEqual(EVENTS.get("z-1"));

    vi.advanceTimersByTime(3_000);
    expect(player.skippedMs.value).toBeNull();
  });

  it("plays idle time through when skipping is off", async () => {
    await attach();
    player.skipIdle.value = false;
    player.seek(20_000);

    player.toggle();
    vi.advanceTimersByTime(1_000);

    expect(player.currentMs.value).toBeLessThanOrEqual(21_000);
    expect(player.skippedMs.value).toBeNull();
  });

  it("plays faster at the chosen speed", async () => {
    await attach();
    player.skipIdle.value = false;

    player.setSpeed(4);
    player.toggle();
    vi.advanceTimersByTime(1_000);

    expect(latestReplayer().setConfig).toHaveBeenCalledWith({ speed: 4 });
    expect(player.currentMs.value).toBeGreaterThan(13_800);
  });

  it("stops at the end of the session", async () => {
    await attach();
    player.skipIdle.value = false;
    player.seek(899_500);

    player.toggle();
    vi.advanceTimersByTime(2_000);

    expect(player.currentMs.value).toBe(900_000);
    expect(player.playing.value).toBe(false);
  });

  it("lets go of the Replayer when it is detached", async () => {
    await attach();

    player.detach();

    expect(latestReplayer().destroy).toHaveBeenCalled();
  });
});
