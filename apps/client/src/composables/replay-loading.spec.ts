import type { AccessCodeChallengeSessionDto, ReplayDto } from "@open-dpp/dto";
import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import {
  afterStart,
  listedSession,
  replaySegment,
} from "../lib/listed-challenge-session.test-helpers.ts";
import { useReplayLoading } from "./replay-loading.ts";

const mocks = vi.hoisted(() => ({
  getReplay: vi.fn(),
  getReplaySegmentEvents: vi.fn(),
  logErrorWithNotification: vi.fn(),
}));

vi.mock("../lib/api-client.ts", () => ({
  default: {
    dpp: {
      challengeMode: {
        getReplay: mocks.getReplay,
        getReplaySegmentEvents: mocks.getReplaySegmentEvents,
      },
    },
  },
}));
vi.mock("../stores/error.handling.ts", () => ({
  useErrorHandlingStore: () => ({ logErrorWithNotification: mocks.logErrorWithNotification }),
}));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const TWO_TABS: ReplayDto = {
  segments: [
    replaySegment({ id: "segment-1", tabId: "tab-1" }),
    replaySegment({
      id: "segment-2",
      tabId: "tab-2",
      startedAt: afterStart(200_000),
      endedAt: afterStart(500_000),
    }),
  ],
  cutOff: null,
};

function eventsOf(segmentId: string) {
  return [{ type: 4, timestamp: 1, data: { href: `https://nordrad.example/${segmentId}` } }];
}

describe("useReplayLoading", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getReplay.mockResolvedValue({ data: TWO_TABS });
    mocks.getReplaySegmentEvents.mockImplementation(async (_id: string, segmentId: string) => ({
      data: eventsOf(segmentId),
    }));
  });

  it("loads the Replay and every segment's events, on one timeline", async () => {
    const { replay, loading, loaded } = useReplayLoading(ref(listedSession({ id: "session-1" })));
    expect(loading.value).toBe(true);
    await flushPromises();

    expect(mocks.getReplay).toHaveBeenCalledExactlyOnceWith("session-1");
    expect(mocks.getReplaySegmentEvents).toHaveBeenCalledWith("session-1", "segment-1");
    expect(mocks.getReplaySegmentEvents).toHaveBeenCalledWith("session-1", "segment-2");
    expect(loaded.value).toBe(true);
    expect(replay.value?.timeline.tabs).toHaveLength(2);
    expect(replay.value?.events.get("segment-2")).toEqual(eventsOf("segment-2"));
  });

  it("asks nothing for a session that recorded nothing, and opens it empty", async () => {
    const { replay } = useReplayLoading(ref(listedSession({ recorded: false })));
    await flushPromises();

    expect(mocks.getReplay).not.toHaveBeenCalled();
    expect(replay.value?.timeline.coverageAt(0, null)).toEqual({ kind: "none" });
  });

  it("reports a failed load and shows no Replay", async () => {
    const error = new Error("network");
    mocks.getReplaySegmentEvents.mockRejectedValue(error);

    const { replay, loaded } = useReplayLoading(ref(listedSession()));
    await flushPromises();

    expect(mocks.logErrorWithNotification).toHaveBeenCalledWith(
      "challengeMode.admin.replay.loadError",
      error,
    );
    expect(replay.value).toBeNull();
    expect(loaded.value).toBe(false);
  });

  it("loads anew when another session is watched, and nothing while none is", async () => {
    const session = ref<AccessCodeChallengeSessionDto | null>(null);
    const { replay } = useReplayLoading(session);
    await flushPromises();
    expect(mocks.getReplay).not.toHaveBeenCalled();

    session.value = listedSession({ id: "session-2" });
    await flushPromises();

    expect(mocks.getReplay).toHaveBeenCalledExactlyOnceWith("session-2");
    expect(replay.value).not.toBeNull();
  });
});
