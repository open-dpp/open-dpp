import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed } from "vue";
import { useSimulatedClockStore } from "../stores/simulated-clock";
import { Clock } from "./clock";

const REAL_NOW = new Date("2027-03-01T09:00:00.000Z");
const DAY_MS = 86_400_000;

describe("Clock", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(REAL_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells real time before the backend's first answer", () => {
    expect(Clock.now()).toEqual(REAL_NOW);
  });

  it("runs ahead by the offset of the backend's latest answer", () => {
    const simulatedClock = useSimulatedClockStore();

    simulatedClock.follow(DAY_MS);
    const afterOneDay = Clock.now();
    simulatedClock.follow(DAY_MS + 3_600_000);

    expect(afterOneDay).toEqual(new Date("2027-03-02T09:00:00.000Z"));
    expect(Clock.now()).toEqual(new Date("2027-03-02T10:00:00.000Z"));
  });

  it("keeps running at real speed", () => {
    useSimulatedClockStore().follow(DAY_MS);

    vi.setSystemTime(new Date("2027-03-01T09:00:05.000Z"));

    expect(Clock.now()).toEqual(new Date("2027-03-02T09:00:05.000Z"));
  });

  it("tells real time again once no Challenge Session runs", () => {
    const simulatedClock = useSimulatedClockStore();
    simulatedClock.follow(DAY_MS);

    simulatedClock.follow(undefined);

    expect(Clock.now()).toEqual(REAL_NOW);
  });

  it("never patches Date.now", () => {
    const originalDateNow = Date.now;

    useSimulatedClockStore().follow(DAY_MS);

    expect(Date.now).toBe(originalDateNow);
    expect(Date.now()).toBe(REAL_NOW.getTime());
  });

  it("updates what is computed from it as soon as an answer moves it", () => {
    const shown = computed(() => Clock.now().toISOString());
    expect(shown.value).toBe("2027-03-01T09:00:00.000Z");

    useSimulatedClockStore().follow(DAY_MS);

    expect(shown.value).toBe("2027-03-02T09:00:00.000Z");
  });
});
