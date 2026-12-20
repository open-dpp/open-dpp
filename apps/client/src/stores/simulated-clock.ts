import { defineStore } from "pinia";
import { shallowRef } from "vue";

/**
 * The Simulated Clock of the Challenge Session running in this browser, as the backend's latest
 * answer about it gave it. Every part of the app reads it through `Clock.now()`; only Challenge
 * Mode moves it.
 */
export const useSimulatedClockStore = defineStore("simulated-clock", () => {
  /** How far it runs ahead of real time: 0 while no Challenge Session runs here. */
  const offsetMs = shallowRef(0);

  /**
   * Follows the offset of the backend's latest answer, never a guess of its own: the clock moves
   * only once the answer is there. `undefined` when no Challenge Session runs here (any more).
   */
  function follow(answeredOffsetMs: number | undefined): void {
    const next = answeredOffsetMs ?? 0;
    if (!Number.isSafeInteger(next) || next < 0) {
      throw new RangeError(`A Simulated Clock runs ahead by whole milliseconds, not ${next}`);
    }
    offsetMs.value = next;
  }

  return { offsetMs, follow };
});
