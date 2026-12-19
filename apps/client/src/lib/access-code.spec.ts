import type { AccessCodeDto } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import { makeAccessCode } from "./access-code.ts";

function accessCodeDto(overrides: Partial<AccessCodeDto> = {}): AccessCodeDto {
  return {
    id: "code-1",
    challengeId: "first-passport",
    hint: "K7MQ",
    issuedAt: "2027-03-01T09:00:00.000Z",
    issuedByName: "Mara L.",
    expiresAt: "2027-03-08T09:00:00.000Z",
    state: "unused",
    usedAt: null,
    ...overrides,
  };
}

describe("accessCode", () => {
  it("shows its first four characters and masks the rest", () => {
    expect(makeAccessCode(accessCodeDto()).maskedCode()).toBe("K7MQ-····");
  });

  it("can be deleted while it is unused", () => {
    expect(makeAccessCode(accessCodeDto()).isDeletable()).toBe(true);
  });

  it("cannot be deleted once it has started a Challenge Session", () => {
    expect(
      makeAccessCode(
        accessCodeDto({ state: "used", usedAt: "2027-03-02T09:00:00.000Z" }),
      ).isDeletable(),
    ).toBe(false);
  });

  it("cannot be deleted once it has expired, because cleanup removes it", () => {
    expect(makeAccessCode(accessCodeDto({ state: "expired" })).isDeletable()).toBe(false);
  });
});
