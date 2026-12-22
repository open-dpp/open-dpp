import type { AccessCodeChallengeSessionDto, ReplayDto } from "@open-dpp/dto";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import {
  afterStart,
  listedSession,
  replaySegment,
  usedAccessCode,
} from "../../../lib/listed-challenge-session.test-helpers.ts";
import enUS from "../../../translations/en-US.json";

const mocks = vi.hoisted(() => ({
  getReplay: vi.fn(),
  getReplaySegmentEvents: vi.fn(),
  logErrorWithNotification: vi.fn(),
}));

vi.mock("../../../lib/api-client.ts", () => ({
  default: {
    dpp: {
      challengeMode: {
        getReplay: mocks.getReplay,
        getReplaySegmentEvents: mocks.getReplaySegmentEvents,
      },
    },
  },
}));
vi.mock("../../../stores/error.handling.ts", () => ({
  useErrorHandlingStore: () => ({ logErrorWithNotification: mocks.logErrorWithNotification }),
}));
vi.mock("@rrweb/replay", () => ({
  Replayer: class {
    play = vi.fn();
    pause = vi.fn();
    setConfig = vi.fn();
    destroy = vi.fn();
  },
}));
vi.mock("@rrweb/replay/dist/style.css", () => ({}));

import ReplayDialog from "./ReplayDialog.vue";
import { stubMatchMedia, tooltipStub } from "./replay-view.test-helpers.ts";

stubMatchMedia();

// Renders its content in place instead of teleporting it, so the test can read it.
const DialogStub = defineComponent({
  name: "Dialog",
  props: ["visible"],
  emits: ["update:visible"],
  template: `<div v-if="visible" role="dialog"><slot name="header" /><slot /></div>`,
});

/**
 * Tab 1 records 0:10–5:10 and, after a reload, 8:20–13:20; tab 2 2:59–5:50. Nothing covers
 * 5:50–8:20. Task 1 runs 0:00–2:00, Task 2 2:30–6:40, Task 3 from 6:40 to the end at 15:00.
 */
const TWO_TABS: ReplayDto = {
  segments: [
    replaySegment({
      id: "seg-1",
      tabId: "tab-1",
      startedAt: afterStart(10_000),
      endedAt: afterStart(310_000),
    }),
    replaySegment({
      id: "seg-2",
      tabId: "tab-2",
      startedAt: afterStart(179_000),
      endedAt: afterStart(350_000),
    }),
    replaySegment({
      id: "seg-3",
      tabId: "tab-1",
      startedAt: afterStart(500_000),
      endedAt: afterStart(800_000),
    }),
  ],
  cutOff: null,
};

function pageLoad(segmentId: string) {
  return [
    {
      type: 4,
      timestamp: 0,
      data: { href: `https://nordrad.example/${segmentId}`, width: 1280, height: 800 },
    },
    { type: 2, timestamp: 0, data: { node: {} } },
  ];
}

describe("ReplayDialog", () => {
  let wrapper: VueWrapper;

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getReplay.mockResolvedValue({ data: TWO_TABS });
    mocks.getReplaySegmentEvents.mockImplementation(async (_id: string, segmentId: string) => ({
      data: pageLoad(segmentId),
    }));
  });

  afterEach(() => {
    wrapper?.unmount();
  });

  async function watch(session: AccessCodeChallengeSessionDto = listedSession()) {
    wrapper = mount(ReplayDialog, {
      props: { accessCode: usedAccessCode(session), challengeTitle: "Getting started" },
      global: {
        plugins: [
          PrimeVue,
          createI18n({ legacy: false, locale: "en-US", messages: { "en-US": enUS } }),
        ],
        stubs: { Dialog: DialogStub },
        directives: { tooltip: tooltipStub },
      },
    });
    await flushPromises();
  }

  function stageLine() {
    return wrapper.find('[data-testid="replay-stage-line"]');
  }

  async function jumpToTask(number: number) {
    await wrapper.findAll('[data-testid="session-outcome"] button')[number - 1].trigger("click");
  }

  it("names the Participant, the Challenge, the start and the code", async () => {
    await watch();

    const header = wrapper.get('[data-testid="replay-header"]').text();
    expect(header).toContain("Aylin");
    expect(header).toContain("Getting started");
    expect(header).toContain("2027");
    expect(header).toContain("K7MQ-····");
  });

  it("says it loads until every segment has arrived", async () => {
    mocks.getReplay.mockReturnValue(new Promise(() => {}));

    await watch();

    expect(stageLine().text()).toBe("Loading the recording …");
  });

  it("plays one timeline: a lane per tab and a section per Task reached, coloured by outcome", async () => {
    await watch();

    expect(stageLine().exists()).toBe(false);
    expect(wrapper.findAll('[data-testid="replay-lane"]').map((lane) => lane.text())).toEqual([
      "Tab 1",
      "Tab 2",
    ]);
    const sections = wrapper.findAll('[data-testid="task-section"]');
    expect(sections.map((section) => section.attributes("data-tooltip"))).toEqual([
      "Task 1 · Done\nGet access to open-dpp.",
      "Task 2 · Given up\nProve your email address.",
      "Task 3 · Not finished\nSet up Nordrad.",
    ]);
    expect(sections[1].classes()).toContain("bg-status-danger/15");
    expect(wrapper.get('[data-testid="replay-tab-badge"]').text()).toBe("Tab 1");
    expect(wrapper.get('[data-testid="replay-elapsed"]').text()).toBe("0:10 / 15:00");
  });

  it("lists every Task's outcome, rating and comment beside the replay, the current one highlighted", async () => {
    await watch();

    const outcomes = wrapper.findAll('[data-testid="session-outcome"]');
    expect(outcomes.map((outcome) => outcome.attributes("aria-current"))).toEqual([
      "step",
      undefined,
      undefined,
    ]);
    expect(outcomes[0].text()).toContain("Ease 4 of 5");
    expect(outcomes[0].text()).toContain("Quick.");

    await jumpToTask(2);

    expect(wrapper.get('[data-testid="replay-elapsed"]').text()).toBe("2:30 / 15:00");
    expect(wrapper.findAll('[data-testid="session-outcome"]')[1].attributes("aria-current")).toBe(
      "step",
    );
  });

  it("says where nothing was recorded between two segments", async () => {
    await watch();

    await jumpToTask(3);

    expect(stageLine().text()).toMatch(/^No recording from .+ to .+$/);
  });

  it("says when the recording stops before the session ended", async () => {
    mocks.getReplay.mockResolvedValue({
      data: { segments: TWO_TABS.segments.slice(0, 2), cutOff: null },
    });
    await watch();

    await jumpToTask(3);

    expect(stageLine().text()).toMatch(/^No recording after .+\. The session ended at .+\.$/);
  });

  it("marks a cut-off under the track and says so where the recording stops", async () => {
    mocks.getReplay.mockResolvedValue({
      data: {
        segments: TWO_TABS.segments.slice(0, 2),
        cutOff: { at: afterStart(380_000), tabId: "tab-1", segmentId: "seg-3" },
      },
    });
    await watch();

    expect(wrapper.get('[data-testid="replay-cut-off"]').text()).toMatch(/^Cut off at .+$/);

    await jumpToTask(3);

    expect(stageLine().text()).toMatch(
      /^The recording was cut off at .+: this session reached the 100 MB limit\.$/,
    );
  });

  it("opens a session that recorded nothing, for its outcomes", async () => {
    mocks.getReplay.mockResolvedValue({ data: { segments: [], cutOff: null } });

    await watch(listedSession({ recorded: false }));

    expect(stageLine().text()).toBe(
      "No recording arrived for this session. The task outcomes are all there is.",
    );
    expect(wrapper.findAll('[data-testid="session-outcome"]')).toHaveLength(3);
  });

  it("shows the Simulated Clock as a badge from the moment the Participant moved it", async () => {
    await watch(listedSession({ clockMoves: [{ at: afterStart(100_000), offsetMs: 3_600_000 }] }));

    expect(wrapper.find('[data-testid="replay-simulated"]').exists()).toBe(false);

    await jumpToTask(2);

    expect(wrapper.get('[data-testid="replay-simulated"]').text()).toBe("Simulated +1 h");
  });

  it("says so when the Replay could not be loaded", async () => {
    mocks.getReplay.mockRejectedValue(new Error("network"));

    await watch();

    expect(stageLine().text()).toBe("Could not load the Replay");
  });

  it("shows the deletion date and asks for Delete Replay", async () => {
    await watch();

    expect(wrapper.text()).toMatch(/Deleted on .*2027/);

    await wrapper.get('[data-testid="delete-replay"]').trigger("click");

    expect(wrapper.emitted("deleteReplay")).toHaveLength(1);
  });
});
