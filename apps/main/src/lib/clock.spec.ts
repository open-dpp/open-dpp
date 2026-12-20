import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { ValueError } from "@open-dpp/exception";
import { Clock } from "./clock";

const REAL_NOW = new Date("2027-03-01T09:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

describe("Clock", () => {
  beforeEach(() => {
    // Only Date: real timers keep the asynchronous context they were started in
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(REAL_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells real time outside a Simulated Clock", () => {
    expect(Clock.now()).toEqual(REAL_NOW);
  });

  it("tells real time plus the offset inside a Simulated Clock", () => {
    const now = Clock.runAhead(DAY_MS, () => Clock.now());

    expect(now).toEqual(new Date(REAL_NOW.getTime() + DAY_MS));
  });

  it("keeps the offset across an await, a timer and an event listener the work starts", async () => {
    const events = new EventEmitter2();
    events.on("probe", async () => {
      await Promise.resolve();
      return Clock.now();
    });

    const seen = await Clock.runAhead(DAY_MS, async () => {
      await Promise.resolve();
      const afterAwait = Clock.now();
      const afterTimer = await new Promise<Date>((resolve) =>
        setTimeout(() => resolve(Clock.now()), 1),
      );
      const [inListener] = await events.emitAsync("probe");
      return [afterAwait, afterTimer, inListener];
    });

    expect(seen).toEqual([1, 2, 3].map(() => new Date(REAL_NOW.getTime() + DAY_MS)));
  });

  it("never lets two Simulated Clocks running at once see each other's offset", async () => {
    async function readTwiceAhead(offsetMs: number) {
      return Clock.runAhead(offsetMs, async () => {
        const first = Clock.now();
        await new Promise((resolve) => setTimeout(resolve, 5));
        return [first, Clock.now()];
      });
    }

    const [oneDay, oneWeek, real] = await Promise.all([
      readTwiceAhead(DAY_MS),
      readTwiceAhead(7 * DAY_MS),
      (async () => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        return [Clock.now()];
      })(),
    ]);

    expect(oneDay).toEqual([1, 2].map(() => new Date(REAL_NOW.getTime() + DAY_MS)));
    expect(oneWeek).toEqual([1, 2].map(() => new Date(REAL_NOW.getTime() + 7 * DAY_MS)));
    expect(real).toEqual([REAL_NOW]);
  });

  it("leaves Date.now on real time inside a Simulated Clock", () => {
    const originalDateNow = Date.now;

    const inside = Clock.runAhead(DAY_MS, () => ({ dateNow: Date.now, value: Date.now() }));

    expect(inside.dateNow).toBe(originalDateNow);
    expect(inside.value).toBe(REAL_NOW.getTime());
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, 0.5])(
    "refuses to run a Simulated Clock %s ms ahead",
    (offsetMs) => {
      const work = vi.fn();

      expect(() => Clock.runAhead(offsetMs, work)).toThrow(ValueError);
      expect(work).not.toHaveBeenCalled();
    },
  );
});
