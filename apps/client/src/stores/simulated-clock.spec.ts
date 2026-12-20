import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { useSimulatedClockStore } from "./simulated-clock";

const DAY_MS = 86_400_000;

describe("useSimulatedClockStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("runs on real time until the backend answers", () => {
    expect(useSimulatedClockStore().offsetMs).toBe(0);
  });

  it("takes the offset of the backend's latest answer, and none once no Challenge Session runs", () => {
    const simulatedClock = useSimulatedClockStore();

    simulatedClock.follow(DAY_MS);
    const followed = simulatedClock.offsetMs;
    simulatedClock.follow(undefined);

    expect(followed).toBe(DAY_MS);
    expect(simulatedClock.offsetMs).toBe(0);
  });

  it.each([-1, Number.NaN, 0.5])("refuses an offset no backend answer gives: %s", (offsetMs) => {
    const simulatedClock = useSimulatedClockStore();
    simulatedClock.follow(DAY_MS);

    expect(() => simulatedClock.follow(offsetMs)).toThrow(RangeError);
    expect(simulatedClock.offsetMs).toBe(DAY_MS);
  });
});
