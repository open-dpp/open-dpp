import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import {
  activeTask,
  answer,
  awaitingRating,
  endedOf,
  httpError,
  progressOf,
} from "../lib/challenge-progress.test-helpers.ts";
import { useChallengeDockStore } from "../stores/challenge-dock.ts";
import { useChallengeSessionStore } from "../stores/challenge-session.ts";

const api = vi.hoisted(() => ({ getProgress: vi.fn() }));

vi.mock("../lib/api-client.ts", () => ({ default: { dpp: { challengeMode: api } } }));

import {
  CHALLENGE_POLL_INTERVAL_MS,
  useChallengeSessionPolling,
} from "./challenge-session-polling.ts";

const Host = defineComponent({
  setup() {
    useChallengeSessionPolling();
    return () => null;
  },
});

describe("useChallengeSessionPolling", () => {
  let wrapper: VueWrapper | undefined;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    vi.useRealTimers();
    vi.resetAllMocks();
    localStorage.clear();
  });

  async function poll() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/:rest(.*)*", component: { render: () => null } }],
    });
    await router.push("/passports");
    wrapper = mount(Host, { global: { plugins: [router] } });
    await flushPromises();
    return { router };
  }

  async function waitForTheNextPoll() {
    await vi.advanceTimersByTimeAsync(CHALLENGE_POLL_INTERVAL_MS);
    await flushPromises();
  }

  it("asks at once, then every 2 seconds while the session runs", async () => {
    api.getProgress
      .mockResolvedValueOnce(answer(progressOf([activeTask(1)])))
      .mockResolvedValue(answer(progressOf([awaitingRating(1)])));
    await poll();
    expect(api.getProgress).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(CHALLENGE_POLL_INTERVAL_MS - 1);
    expect(api.getProgress).toHaveBeenCalledTimes(1);
    await waitForTheNextPoll();

    expect(api.getProgress).toHaveBeenCalledTimes(2);
    expect(useChallengeSessionStore().progress).toEqual(progressOf([awaitingRating(1)]));
  });

  it("stops asking once the session has ended", async () => {
    api.getProgress
      .mockResolvedValueOnce(answer(progressOf([activeTask(1)])))
      .mockResolvedValue(answer(endedOf([activeTask(1)], "time-limit")));
    await poll();

    await waitForTheNextPoll();
    await waitForTheNextPoll();

    expect(api.getProgress).toHaveBeenCalledTimes(2);
  });

  it("stops asking once the browser has no session, or Challenge Mode is off", async () => {
    for (const status of [403, 404]) {
      api.getProgress
        .mockReset()
        .mockResolvedValueOnce(answer(progressOf([activeTask(1)])))
        .mockRejectedValue(httpError(status));
      await poll();

      await waitForTheNextPoll();
      await waitForTheNextPoll();

      expect(api.getProgress).toHaveBeenCalledTimes(2);
      wrapper!.unmount();
      wrapper = undefined;
    }
  });

  it("asks once more on each navigation and when the tab shows again, while not asking", async () => {
    api.getProgress.mockRejectedValue(httpError(403));
    const { router } = await poll();

    await router.push("/signin");
    await flushPromises();
    expect(api.getProgress).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new Event("visibilitychange"));
    await flushPromises();

    expect(api.getProgress).toHaveBeenCalledTimes(3);
  });

  it("asks only once per page load while Challenge Mode is off", async () => {
    api.getProgress.mockRejectedValue(httpError(404));
    const { router } = await poll();

    await router.push("/signin");
    document.dispatchEvent(new Event("visibilitychange"));
    await waitForTheNextPoll();

    expect(api.getProgress).toHaveBeenCalledOnce();
  });

  it("asks once more when another tab of the browser closed the dock", async () => {
    api.getProgress
      .mockResolvedValueOnce(answer(endedOf([activeTask(1)], "finished")))
      .mockRejectedValue(httpError(403));
    await poll();
    const session = useChallengeSessionStore();
    // as the dock does in this tab; storage is written on the next tick
    useChallengeDockStore().observe(session.progress);
    await flushPromises();

    setActivePinia(createPinia());
    useChallengeDockStore().observe(null);
    await flushPromises();

    expect(api.getProgress).toHaveBeenCalledTimes(2);
    expect(session.progress).toBeNull();
  });

  it("stops asking when its component is taken off the page", async () => {
    api.getProgress.mockResolvedValue(answer(progressOf([activeTask(1)])));
    await poll();

    wrapper!.unmount();
    wrapper = undefined;
    await waitForTheNextPoll();

    expect(api.getProgress).toHaveBeenCalledOnce();
  });
});
