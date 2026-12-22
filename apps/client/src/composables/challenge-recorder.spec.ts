import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { CHALLENGE_REPLAY_TAB_KEY } from "../const.ts";
import {
  activeTask,
  doneTask,
  endedOf,
  httpError,
  progressOf,
  WITHDRAWN,
} from "../lib/challenge-progress.test-helpers.ts";
import { useChallengeSessionStore } from "../stores/challenge-session.ts";
import { useSimulatedClockStore } from "../stores/simulated-clock.ts";

/**
 * rrweb's recorder, as it behaves at a start: it hands on the page's address and size, then a full
 * snapshot of the page, and answers the function that stops it.
 */
const rrweb = vi.hoisted(() => {
  const recordings: { emit: (event: object) => void; stop: () => void }[] = [];
  /** The text of the page rrweb snapshots: a long one makes a large snapshot. */
  const page = { text: "" };
  const record = (options: { emit: (event: object) => void }) => {
    const recording = { emit: options.emit, stop: vi.fn() };
    recordings.push(recording);
    // synchronously, inside `record()`, as rrweb does on a page that has loaded
    options.emit({ type: 4, timestamp: Date.now(), data: { href: "http://localhost/" } });
    options.emit({ type: 2, timestamp: Date.now(), data: { node: {}, text: page.text } });
    return recording.stop;
  };
  return { recordings, page, record: vi.fn(record) };
});
vi.mock("@rrweb/record", () => ({ record: rrweb.record }));

const api = vi.hoisted(() => ({ uploadReplayBatch: vi.fn() }));
vi.mock("../lib/api-client.ts", () => ({ default: { dpp: { challengeMode: api } } }));

import { useChallengeRecorder } from "./challenge-recorder.ts";

const NOW = new Date("2026-12-22T09:00:00.000Z");

const Host = defineComponent({
  setup() {
    useChallengeRecorder();
    return () => null;
  },
});

describe("useChallengeRecorder", () => {
  let wrapper: VueWrapper | undefined;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers({ now: NOW });
    api.uploadReplayBatch.mockResolvedValue({ status: 204 });
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    vi.useRealTimers();
    vi.clearAllMocks();
    rrweb.recordings.length = 0;
    rrweb.page.text = "";
    sessionStorage.clear();
  });

  /** A page load in this tab, with the dock on it. */
  async function load() {
    wrapper = mount(Host);
    await flushPromises();
  }

  function uploads() {
    return api.uploadReplayBatch.mock.calls.map(([batch, how]) => ({ ...batch, ...how }));
  }

  it("records once a Challenge Session runs: the page's full snapshot is batch 0 of a new segment of this tab", async () => {
    const session = useChallengeSessionStore();
    await load();
    expect(rrweb.record).not.toHaveBeenCalled();

    session.progress = progressOf([activeTask(1)]);
    await flushPromises();

    const tabId = sessionStorage.getItem(CHALLENGE_REPLAY_TAB_KEY);
    expect(tabId).toMatch(/^[\w-]{1,64}$/);
    expect(uploads()).toEqual([
      {
        tabId,
        segmentId: expect.stringMatching(/^[\w-]{1,64}$/),
        number: 0,
        sentAt: NOW.getTime(),
        events: [expect.objectContaining({ type: 4 }), expect.objectContaining({ type: 2 })],
        keepalive: false,
        // an upload that hangs counts as failed, so its retries can give it up
        timeoutMs: 15_000,
      },
    ]);
  });

  /** A page load in this tab while the Challenge Session runs. */
  async function loadWhileRunning() {
    useChallengeSessionStore().progress = progressOf([activeTask(1)]);
    await load();
    const [recording] = rrweb.recordings;
    return recording;
  }

  /** What the Participant does next: a click, as rrweb hands it on. */
  function click(recording: (typeof rrweb.recordings)[number]) {
    recording.emit({ type: 3, timestamp: Date.now(), data: { source: 2, type: 2 } });
  }

  it("stops at the end of the session and sends what it still holds at once", async () => {
    const recording = await loadWhileRunning();
    click(recording);

    useChallengeSessionStore().progress = endedOf([doneTask(1, null)], "finished");
    await flushPromises();

    expect(recording.stop).toHaveBeenCalledOnce();
    expect(uploads().map(({ number, events }) => [number, events.length])).toEqual([
      [0, 2],
      [1, 1],
    ]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(uploads()).toHaveLength(2);
  });

  it("drops what it still holds when the Participant stops and deletes the recording", async () => {
    const recording = await loadWhileRunning();
    click(recording);

    useChallengeSessionStore().progress = WITHDRAWN;
    await flushPromises();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(recording.stop).toHaveBeenCalledOnce();
    expect(uploads().map(({ number }) => number)).toEqual([0]);
  });

  it("stops with the dock, sending what it holds, and a reload records a new segment of the same tab", async () => {
    const first = await loadWhileRunning();
    click(first);

    wrapper?.unmount();
    wrapper = undefined;
    await flushPromises();
    expect(first.stop).toHaveBeenCalledOnce();
    await load();

    const segments = uploads().map(({ tabId, segmentId, number }) => ({
      tabId,
      segmentId,
      number,
    }));
    const [{ tabId, segmentId }] = segments;
    expect(segments).toEqual([
      { tabId, segmentId, number: 0 },
      { tabId, segmentId, number: 1 },
      { tabId, segmentId: expect.not.stringMatching(segmentId), number: 0 },
    ]);
  });

  it("records nothing when the dock goes or the session ends before rrweb has loaded", async () => {
    const session = useChallengeSessionStore();
    session.progress = progressOf([activeTask(1)]);
    mount(Host).unmount();
    wrapper = mount(Host);
    session.progress = endedOf([doneTask(1, null)], "finished");
    await flushPromises();

    expect(rrweb.record).not.toHaveBeenCalled();
    expect(api.uploadReplayBatch).not.toHaveBeenCalled();
  });

  describe("when the page is hidden", () => {
    afterEach(() => {
      Reflect.deleteProperty(document, "visibilityState");
    });

    it("sends what it holds at once, with keepalive, as the page may be unloading", async () => {
      const recording = await loadWhileRunning();
      click(recording);

      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      await flushPromises();

      expect(uploads().map(({ number, keepalive }) => [number, keepalive])).toEqual([
        [0, false],
        [1, true],
      ]);
    });
  });

  it("stops recording when the backend takes no more batches, while the session runs on", async () => {
    api.uploadReplayBatch.mockRejectedValueOnce(httpError(409));
    const recording = await loadWhileRunning();

    click(recording);
    await vi.advanceTimersByTimeAsync(10_000);
    useChallengeSessionStore().progress = progressOf([doneTask(1, null), activeTask(2)]);
    await flushPromises();

    expect(recording.stop).toHaveBeenCalledOnce();
    expect(rrweb.record).toHaveBeenCalledOnce();
    expect(api.uploadReplayBatch).toHaveBeenCalledOnce();
  });

  it("starts a new segment with a fresh full snapshot once a batch was given up", async () => {
    api.uploadReplayBatch.mockRejectedValue(new Error("Network Error"));
    const first = await loadWhileRunning();

    await vi.advanceTimersByTimeAsync(60_000);
    api.uploadReplayBatch.mockResolvedValue({ status: 204 });
    await vi.advanceTimersByTimeAsync(0);

    expect(first.stop).toHaveBeenCalledOnce();
    expect(rrweb.record).toHaveBeenCalledTimes(2);
    const [given, ...stored] = uploads();
    expect(stored.at(-1)).toEqual(
      expect.objectContaining({
        tabId: given.tabId,
        segmentId: expect.not.stringMatching(given.segmentId),
        number: 0,
        events: [expect.objectContaining({ type: 4 }), expect.objectContaining({ type: 2 })],
      }),
    );
  });

  it("stamps its batches with the browser's real time while the Simulated Clock runs ahead", async () => {
    useSimulatedClockStore().follow(7 * 24 * 60 * 60 * 1000);

    await loadWhileRunning();

    expect(uploads().map(({ sentAt }) => sentAt)).toEqual([NOW.getTime()]);
  });

  it("stops rrweb for this page load when the page's first snapshot is too large to upload", async () => {
    rrweb.page.text = "x".repeat(5 * 1024 * 1024);

    const recording = await loadWhileRunning();
    useChallengeSessionStore().progress = progressOf([doneTask(1, null), activeTask(2)]);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(recording.stop).toHaveBeenCalledOnce();
    expect(rrweb.record).toHaveBeenCalledOnce();
    expect(api.uploadReplayBatch).not.toHaveBeenCalled();
  });

  it("records a session that replaces this tab's session in a new segment", async () => {
    const first = await loadWhileRunning();
    // a new start in another tab of this browser: the next answer is about another session
    api.uploadReplayBatch.mockRejectedValue(httpError(409));
    click(first);
    await vi.advanceTimersByTimeAsync(5_000);
    api.uploadReplayBatch.mockResolvedValue({ status: 204 });

    useChallengeSessionStore().progress = progressOf([activeTask(1)], {
      startedAt: "2026-12-22T09:01:00.000Z",
    });
    await flushPromises();

    expect(first.stop).toHaveBeenCalledOnce();
    expect(rrweb.record).toHaveBeenCalledTimes(2);
    const [old, ...later] = uploads();
    expect(later.at(-1)).toEqual(
      expect.objectContaining({
        tabId: old.tabId,
        segmentId: expect.not.stringMatching(old.segmentId),
        number: 0,
      }),
    );
  });
});
