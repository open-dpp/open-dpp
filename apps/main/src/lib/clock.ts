import { AsyncLocalStorage } from "node:async_hooks";
import { ValueError } from "@open-dpp/exception";

/** The Simulated Clock a piece of work runs on: how far it runs ahead of real time. */
interface SimulatedClock {
  readonly offsetMs: number;
}

const simulatedClockOfWork = new AsyncLocalStorage<SimulatedClock>();

export const Clock = {
  /**
   * The current time for a rule that decides by elapsed time, such as an expiry. Inside a running
   * Challenge Session it runs ahead of real time by however far the Participant has moved the
   * Simulated Clock; everywhere else it is real time.
   *
   * Which clock to read:
   * - `Clock.now()` for a check that decides by elapsed time. Such a check computes its answer
   *   when asked and never stores a reset that a request on real time would undo.
   * - `DateTime.now()`, `new Date()` or `Date.now()` for the record of when something happened
   *   (`createdAt`, audit, tokens, logs). It never shifts.
   */
  now(): Date {
    return new Date(Date.now() + (simulatedClockOfWork.getStore()?.offsetMs ?? 0));
  },

  /**
   * Runs `work`, and everything it starts, on a Simulated Clock `offsetMs` ahead of real time.
   * Only Challenge Mode calls it.
   */
  runAhead<T>(offsetMs: number, work: () => T): T {
    if (!Number.isSafeInteger(offsetMs) || offsetMs < 0) {
      throw new ValueError(`A Simulated Clock runs ahead by whole milliseconds, not ${offsetMs}`);
    }
    return simulatedClockOfWork.run({ offsetMs }, work);
  },
};
