import { describe, expect, it } from "vitest";
import { startOfNextPeriod, startOfPeriod } from "./quota-period";

// Local time on purpose: periods turn at midnight on the clock of the server.
describe("quota period", () => {
  const lastMomentOf2026 = new Date(2026, 11, 31, 23, 59, 59, 999);
  const firstMomentOf2027 = new Date(2027, 0, 1, 0, 0, 0, 0);

  it.each([
    ["day", new Date(2026, 11, 31)],
    ["month", new Date(2026, 11, 1)],
    ["year", new Date(2026, 0, 1)],
  ] as const)("starts a %s at local midnight", (period, start) => {
    expect(startOfPeriod(period, lastMomentOf2026)).toEqual(start);
  });

  it.each(["day", "month", "year"] as const)(
    "turns the %s at local midnight on 1 January",
    (period) => {
      expect(startOfNextPeriod(period, lastMomentOf2026)).toEqual(firstMomentOf2027);
      expect(startOfPeriod(period, firstMomentOf2027)).toEqual(firstMomentOf2027);
    },
  );

  it("does not skip a month that is shorter than the current one", () => {
    expect(startOfNextPeriod("month", new Date(2026, 0, 31, 13))).toEqual(new Date(2026, 1, 1));
  });

  it("leaves the given date as it is", () => {
    const at = new Date(2026, 5, 15, 13);

    startOfPeriod("year", at);
    startOfNextPeriod("year", at);

    expect(at).toEqual(new Date(2026, 5, 15, 13));
  });
});
