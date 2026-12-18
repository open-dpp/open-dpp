import { describe, expect, it } from "vitest";
import { ValueError } from "@open-dpp/exception";
import { Quota, QuotaPeriod } from "./quota";
import { PolicyKeyList } from "@open-dpp/dto";

describe("quota", () => {
  it("should reset if lastSetBack was 7 days ago (same day of week)", () => {
    const today = new Date();
    const lastWeek = new Date(today);
    lastWeek.setDate(today.getDate() - 7);

    const quota = Quota.loadFromDb({
      key: PolicyKeyList.AI_TOKEN_QUOTA,
      organizationId: "org1",
      limit: 100,
      count: 50,
      period: "day",
      lastSetBack: lastWeek,
    });

    expect(quota.needsReset(today)).toBe(true);
  });

  it("should not reset if lastSetBack is today", () => {
    const today = new Date();

    const quota = Quota.loadFromDb({
      key: PolicyKeyList.AI_TOKEN_QUOTA,
      organizationId: "org1",
      limit: 100,
      count: 50,
      period: "day",
      lastSetBack: today,
    });

    expect(quota.needsReset(today)).toBe(false);
  });

  it("should reset if lastSetBack is yesterday", () => {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const quota = Quota.loadFromDb({
      key: PolicyKeyList.AI_TOKEN_QUOTA,
      organizationId: "org1",
      limit: 100,
      count: 50,
      period: "day",
      lastSetBack: yesterday,
    });

    expect(quota.needsReset(today)).toBe(true);
  });

  describe("getNextReset", () => {
    const quotaWith = (period: QuotaPeriod, lastSetBack: Date) =>
      Quota.loadFromDb({
        key: PolicyKeyList.AI_TOKEN_QUOTA,
        organizationId: "org1",
        limit: 100,
        count: 50,
        period,
        lastSetBack,
      });

    it("should return midnight of the following day for a daily quota", () => {
      const quota = quotaWith("day", new Date(2026, 8, 1, 13, 35, 56));

      expect(quota.getNextReset()).toEqual(new Date(2026, 8, 2, 0, 0, 0, 0));
    });

    it("should return the first of the following month for a monthly quota", () => {
      const quota = quotaWith("month", new Date(2026, 8, 15, 13, 35, 56));

      expect(quota.getNextReset()).toEqual(new Date(2026, 9, 1, 0, 0, 0, 0));
    });

    it("should not overflow when a monthly quota was last reset on a long month's end", () => {
      const quota = quotaWith("month", new Date(2026, 0, 31, 13, 35, 56));

      expect(quota.getNextReset()).toEqual(new Date(2026, 1, 1, 0, 0, 0, 0));
    });

    it("should return the first of the following year for a yearly quota", () => {
      const quota = quotaWith("year", new Date(2026, 8, 15, 13, 35, 56));

      expect(quota.getNextReset()).toEqual(new Date(2027, 0, 1, 0, 0, 0, 0));
    });

    it("should return a date in the future exactly when a reset is not yet due", () => {
      const today = new Date();
      const quota = quotaWith("day", today);

      expect(quota.needsReset(today)).toBe(false);
      expect(quota.getNextReset().getTime()).toBeGreaterThan(Date.now());
    });
  });
});

describe("quota.withLimit", () => {
  const lastSetBack = new Date("2026-01-15T00:00:00.000Z");
  const quota = Quota.loadFromDb({
    key: PolicyKeyList.AI_TOKEN_QUOTA,
    organizationId: "org1",
    limit: 100,
    count: 50,
    period: "month",
    lastSetBack,
  });

  it("keeps the counter and period while changing the cap", () => {
    const updated = quota.withLimit(250);

    expect(updated.getLimit()).toBe(250);
    expect(updated.getCount()).toBe(50);
    expect(updated.getPeriod()).toBe("month");
    expect(updated.getLastReset()).toEqual(lastSetBack);
  });

  it("leaves the original untouched", () => {
    quota.withLimit(250);

    expect(quota.getLimit()).toBe(100);
  });

  it("rejects a negative cap", () => {
    expect(() => quota.withLimit(-1)).toThrow(ValueError);
  });

  it("rejects a fractional cap", () => {
    expect(() => quota.withLimit(1.5)).toThrow(ValueError);
  });
});

describe("quota usage", () => {
  const lastSetBack = new Date("2026-01-15T00:00:00.000Z");
  const quota = Quota.loadFromDb({
    key: PolicyKeyList.AI_TOKEN_QUOTA,
    organizationId: "org1",
    limit: 100,
    count: 50,
    period: "month",
    lastSetBack,
  });

  it("returns a new quota with the incremented usage", () => {
    const incremented = quota.withIncrement(7);

    expect(incremented.getCount()).toBe(57);
    expect(incremented.getLastReset()).toEqual(lastSetBack);
  });

  it("leaves the original untouched when it is incremented", () => {
    quota.withIncrement(7);

    expect(quota.getCount()).toBe(50);
  });

  it("records usage beyond the cap, because it is already spent", () => {
    expect(quota.withIncrement(500).getCount()).toBe(550);
  });

  it("returns a new quota that starts over at the given time", () => {
    const now = new Date("2026-02-01T08:00:00.000Z");

    const reset = quota.withReset(now);

    expect(reset.getCount()).toBe(0);
    expect(reset.getLastReset()).toEqual(now);
    expect(reset.getLimit()).toBe(100);
    expect(reset.getPeriod()).toBe("month");
  });

  it("starts over only when its period has elapsed", () => {
    const stillInJanuary = new Date(2026, 0, 20);
    const inFebruary = new Date(2026, 1, 1);
    const monthly = Quota.loadFromDb({
      key: PolicyKeyList.AI_TOKEN_QUOTA,
      organizationId: "org1",
      limit: 100,
      count: 50,
      period: "month",
      lastSetBack: new Date(2026, 0, 15),
    });

    expect(monthly.withResetIfDue(stillInJanuary).getCount()).toBe(50);
    expect(monthly.withResetIfDue(inFebruary).getCount()).toBe(0);
    expect(monthly.withResetIfDue(inFebruary).getLastReset()).toEqual(inFebruary);
  });

  it("is reached once the usage equals the cap, and never while the cap is 0", () => {
    const quotaWith = (cap: number, count: number) =>
      Quota.loadFromDb({
        key: PolicyKeyList.AI_TOKEN_QUOTA,
        organizationId: "org1",
        limit: cap,
        count,
        period: "month",
        lastSetBack,
      });

    expect(quotaWith(100, 99).isReached()).toBe(false);
    expect(quotaWith(100, 100).isReached()).toBe(true);
    expect(quotaWith(0, 100).isReached()).toBe(false);
  });

  it("leaves the original untouched when it is reset", () => {
    quota.withReset(new Date("2026-02-01T08:00:00.000Z"));

    expect(quota.getCount()).toBe(50);
    expect(quota.getLastReset()).toEqual(lastSetBack);
  });
});
