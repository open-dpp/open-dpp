import { describe, expect, it } from "vitest";
import { ValueError } from "@open-dpp/exception";
import { Limit } from "./limit";
import { LimitExceededError } from "./limit-exceeded.error";
import { PolicyKeyList } from "@open-dpp/dto";

const MEGABYTE = 1024 * 1024;

describe("limit", () => {
  const limit = Limit.loadFromDb({
    key: PolicyKeyList.MEDIA_STORAGE_LIMIT,
    organizationId: "org1",
    limit: 100,
    count: 0,
  });

  const passports = (cap: number, count: number) =>
    Limit.loadFromDb({
      key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
      organizationId: "org1",
      limit: cap,
      count,
    });

  const mediaStorage = (capInMegabytes: number, bytes: number) =>
    Limit.loadFromDb({
      key: PolicyKeyList.MEDIA_STORAGE_LIMIT,
      organizationId: "org1",
      limit: capInMegabytes,
      count: bytes,
    });

  it("returns a new limit carrying the new cap", () => {
    const updated = limit.withLimit(250);

    expect(updated.getLimit()).toBe(250);
    expect(updated.getKey()).toBe(PolicyKeyList.MEDIA_STORAGE_LIMIT);
    expect(updated.getOrganizationId()).toBe("org1");
  });

  it("leaves the original untouched", () => {
    limit.withLimit(250);

    expect(limit.getLimit()).toBe(100);
  });

  it("allows 0, which means unlimited", () => {
    expect(limit.withLimit(0).getLimit()).toBe(0);
  });

  it("rejects a negative cap", () => {
    expect(() => limit.withLimit(-1)).toThrow(ValueError);
  });

  it("rejects a fractional cap", () => {
    expect(() => limit.withLimit(1.5)).toThrow(ValueError);
  });

  it("keeps the usage when the cap changes", () => {
    expect(passports(5, 3).withLimit(10).getCount()).toBe(3);
  });

  describe("raising the usage", () => {
    it("returns a new limit with the raised usage", () => {
      const before = passports(5, 3);

      const after = before.withUsageRaisedBy(1);

      expect(after.getCount()).toBe(4);
      expect(before.getCount()).toBe(3);
    });

    it("lets the usage reach the cap", () => {
      expect(passports(5, 4).withUsageRaisedBy(1).getCount()).toBe(5);
    });

    it("refuses once the usage has reached the cap", () => {
      expect(() => passports(5, 5).withUsageRaisedBy(1)).toThrow(LimitExceededError);
    });

    it("tells which cap was reached and how much of it is used", () => {
      let refusal: unknown;
      try {
        passports(5, 7).withUsageRaisedBy(1);
      } catch (error) {
        refusal = error;
      }

      expect(refusal).toBeInstanceOf(LimitExceededError);
      expect((refusal as LimitExceededError).details).toEqual({
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        limit: 5,
        used: 7,
      });
    });

    it("never refuses while the cap is 0, which means unlimited", () => {
      expect(passports(0, 1000).withUsageRaisedBy(1).getCount()).toBe(1001);
    });

    it("rejects an amount that is not a whole, non-negative number", () => {
      expect(() => passports(5, 0).withUsageRaisedBy(-1)).toThrow(ValueError);
      expect(() => passports(5, 0).withUsageRaisedBy(0.5)).toThrow(ValueError);
    });
  });

  describe("lowering the usage", () => {
    it("returns a new limit with the lowered usage", () => {
      const before = passports(5, 3);

      const after = before.withUsageLoweredBy(2);

      expect(after.getCount()).toBe(1);
      expect(before.getCount()).toBe(3);
    });

    it("stops at 0", () => {
      expect(passports(5, 1).withUsageLoweredBy(3).getCount()).toBe(0);
    });

    it("never refuses, even above the cap", () => {
      expect(passports(5, 9).withUsageLoweredBy(1).getCount()).toBe(8);
    });

    it("tells when more would go than was counted, which means the usage has drifted", () => {
      expect(passports(5, 1).wouldDropBelowZero(3)).toBe(true);
      expect(passports(5, 3).wouldDropBelowZero(3)).toBe(false);
    });

    it("rejects an amount that is not a whole, non-negative number", () => {
      expect(() => passports(5, 3).withUsageLoweredBy(-1)).toThrow(ValueError);
      expect(() => passports(5, 3).withUsageLoweredBy(0.5)).toThrow(ValueError);
    });
  });

  describe("reaching the cap", () => {
    it("is reached once the usage equals the cap", () => {
      expect(passports(5, 4).isReached()).toBe(false);
      expect(passports(5, 5).isReached()).toBe(true);
      expect(passports(5, 6).isReached()).toBe(true);
    });

    it("is never reached while the cap is 0, which means unlimited", () => {
      expect(passports(0, 1000).isReached()).toBe(false);
    });
  });

  describe("media storage", () => {
    it("counts bytes and reports the usage in MB, like its cap", () => {
      const storage = mediaStorage(100, 1.5 * MEGABYTE);

      expect(storage.getCount()).toBe(1.5 * MEGABYTE);
      expect(storage.getUsed()).toBe(1.5);
    });

    it("accepts a file that pushes the usage over the cap", () => {
      const almostFull = mediaStorage(1, MEGABYTE - 1);

      expect(almostFull.withUsageRaisedBy(5 * MEGABYTE).getUsed()).toBeGreaterThan(1);
    });

    it("refuses the next file once the storage is full", () => {
      expect(() => mediaStorage(1, MEGABYTE).withUsageRaisedBy(1)).toThrow(LimitExceededError);
    });
  });

  describe("recount", () => {
    it("takes the recounted usage as it is", () => {
      expect(passports(5, 3).withRecountedUsage(9).getCount()).toBe(9);
    });

    it("needs a recount while no usage is stored", () => {
      const uncounted = Limit.loadFromDb({
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        organizationId: "org1",
        limit: 5,
      });

      expect(uncounted.needsRecount()).toBe(true);
      expect(uncounted.withRecountedUsage(2).needsRecount()).toBe(false);
    });

    it("has no usage to read or change before the recount", () => {
      const uncounted = Limit.loadFromDb({
        key: PolicyKeyList.ORGANIZATION_MEMBER_LIMIT,
        organizationId: "org1",
        limit: 5,
      });

      expect(() => uncounted.getCount()).toThrow(ValueError);
      expect(() => uncounted.withUsageRaisedBy(1)).toThrow(ValueError);
    });

    it("rejects a recounted usage that is not a whole, non-negative number", () => {
      expect(() => passports(5, 3).withRecountedUsage(-1)).toThrow(ValueError);
      expect(() => passports(5, 3).withRecountedUsage(1.5)).toThrow(ValueError);
    });
  });
});
