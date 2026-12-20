import { useSimulatedClockStore } from "../stores/simulated-clock";

export const Clock = {
  /**
   * The current time for a rule that decides by elapsed time, such as an expiry. While a Challenge
   * Session runs in this browser it runs ahead of real time by however far the Participant has
   * moved the Simulated Clock; otherwise it is real time. It never patches `Date.now`: recordings
   * and the record of when something happened stay on real time.
   *
   * Which clock to read:
   * - `Clock.now()` for a check that decides by elapsed time. Such a check reads it when it is
   *   asked, never once to keep: a `computed` re-runs when the clock is moved, but not as time
   *   passes.
   * - `new Date()`, `Date.now()` or `getNowInCurrentTimezone()` for real time.
   */
  now(): Date {
    return new Date(Date.now() + useSimulatedClockStore().offsetMs);
  },
};
