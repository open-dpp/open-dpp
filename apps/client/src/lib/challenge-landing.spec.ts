import { describe, expect, it } from "vitest";
import { makeChallengeLanding } from "./challenge-landing.ts";

describe("challengeLanding", () => {
  it("leads First Passport to the prepared Organization's Passports list", () => {
    expect(makeChallengeLanding({ kind: "passports", organizationId: "org-1" }).path()).toBe(
      "/organizations/org-1/passports",
    );
  });

  it("encodes the Organization id", () => {
    expect(makeChallengeLanding({ kind: "passports", organizationId: "a/b" }).path()).toBe(
      "/organizations/a%2Fb/passports",
    );
  });

  it("leads Onboarding to the sign-in page", () => {
    expect(makeChallengeLanding({ kind: "sign-in" }).path()).toBe("/signin");
  });
});
