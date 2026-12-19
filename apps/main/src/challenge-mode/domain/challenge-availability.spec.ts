import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "@open-dpp/exception";
import {
  assertChallengeCanStart,
  type AvailabilitySettings,
  availabilityOf,
  consentFactsOf,
} from "./challenge-availability";
import { firstPassport } from "./definitions/first-passport";

const settings: AvailabilitySettings = {
  challengeModeEnabled: true,
  recordingController: "Nordwerk GmbH",
  privacyNoticeUrl: "https://nordwerk.example/privacy",
};

describe("availabilityOf", () => {
  it("lets a known Challenge start while Challenge Mode is on and recording is set up", () => {
    expect(availabilityOf(firstPassport, settings)).toEqual({ available: true });
  });

  it("names Challenge Mode being off first, whatever else is missing", () => {
    expect(
      availabilityOf(undefined, {
        ...settings,
        challengeModeEnabled: false,
        recordingController: null,
      }),
    ).toEqual({ available: false, reason: "challenge-mode-off" });
  });

  it("names an unknown Challenge", () => {
    expect(availabilityOf(undefined, settings)).toEqual({
      available: false,
      reason: "unknown-challenge",
    });
  });

  it.each([
    ["the operator who records", { recordingController: null }],
    ["the link to the privacy notice", { privacyNoticeUrl: null }],
  ])("says recording isn't set up without %s", (_case, missing) => {
    expect(availabilityOf(firstPassport, { ...settings, ...missing })).toEqual({
      available: false,
      reason: "recording-not-set-up",
    });
  });
});

describe("assertChallengeCanStart", () => {
  it("lets a Challenge start that is available", () => {
    expect(() => assertChallengeCanStart(firstPassport, settings)).not.toThrow();
  });

  it("answers as if nothing were there while Challenge Mode is off, or for an unknown Challenge", () => {
    expect(() =>
      assertChallengeCanStart(firstPassport, { ...settings, challengeModeEnabled: false }),
    ).toThrow(NotFoundError);
    expect(() => assertChallengeCanStart(undefined, settings)).toThrow(NotFoundError);
  });

  it("refuses with a conflict while recording isn't set up", () => {
    expect(() =>
      assertChallengeCanStart(firstPassport, { ...settings, privacyNoticeUrl: null }),
    ).toThrow(ConflictError);
  });
});

describe("consentFactsOf", () => {
  const recording = {
    ...settings,
    retentionDays: 90,
    withdrawUrl: "https://dpp.example.com/challenge/withdraw",
  };

  it("fills in who records, for how long and where to withdraw", () => {
    expect(consentFactsOf(recording)).toEqual({
      controller: "Nordwerk GmbH",
      retentionDays: 90,
      withdrawUrl: "https://dpp.example.com/challenge/withdraw",
      privacyNoticeUrl: "https://nordwerk.example/privacy",
    });
  });

  it("has no consent to show while recording isn't set up", () => {
    expect(() => consentFactsOf({ ...recording, recordingController: null })).toThrow(
      ConflictError,
    );
  });
});
