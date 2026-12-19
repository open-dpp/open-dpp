import type { ChallengeAvailabilityDto, ConsentTextDto } from "@open-dpp/dto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeChallengeAvailability } from "./challenge-availability.ts";

function consent(language: string): ConsentTextDto {
  return {
    title: `Consent (${language})`,
    purpose: "To improve open-dpp.",
    items: [{ label: "Recorded", text: "What you do on the pages." }],
    privacyNotice: { label: "Privacy notice", url: "https://example.com/privacy" },
    checkbox: "I agree.",
  };
}

function availabilityDto(overrides: Partial<ChallengeAvailabilityDto> = {}) {
  return {
    challengeId: "first-passport",
    title: { en: "Your first passport", de: "Ihr erster Produktpass" },
    startKind: "prepared-organization",
    availability: { available: true },
    consent: { en: consent("en"), de: consent("de") },
    runningSession: null,
    ...overrides,
  } satisfies ChallengeAvailabilityDto;
}

describe("challengeAvailability", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "Europe/Berlin");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("has the Challenge's title in the language of a locale", () => {
    const availability = makeChallengeAvailability(availabilityDto());

    expect(availability.titleIn("de-DE")).toBe("Ihr erster Produktpass");
    expect(availability.titleIn("en")).toBe("Your first passport");
  });

  it("has no title for a Challenge that does not exist", () => {
    const availability = makeChallengeAvailability(
      availabilityDto({
        challengeId: "no-such-challenge",
        title: null,
        startKind: null,
        availability: { available: false, reason: "unknown-challenge" },
        consent: null,
      }),
    );

    expect(availability.titleIn("en")).toBeNull();
    expect(availability.isUnknownChallenge()).toBe(true);
  });

  it("is a known Challenge when it can start, and when it can't for another reason", () => {
    expect(makeChallengeAvailability(availabilityDto()).isUnknownChallenge()).toBe(false);
    expect(
      makeChallengeAvailability(
        availabilityDto({
          availability: { available: false, reason: "challenge-mode-off" },
          consent: null,
        }),
      ).isUnknownChallenge(),
    ).toBe(false);
  });

  it("knows whether the Participant starts before sign-up or signed in", () => {
    expect(makeChallengeAvailability(availabilityDto()).startsBeforeSignUp()).toBe(false);
    expect(
      makeChallengeAvailability(
        availabilityDto({ challengeId: "onboarding", startKind: "before-sign-up" }),
      ).startsBeforeSignUp(),
    ).toBe(true);
  });

  it("names no reason while the Challenge can start", () => {
    expect(makeChallengeAvailability(availabilityDto()).unavailableReason()).toBeNull();
  });

  it("names the reason a Challenge can't start", () => {
    const availability = makeChallengeAvailability(
      availabilityDto({
        availability: { available: false, reason: "recording-not-set-up" },
        consent: null,
      }),
    );

    expect(availability.unavailableReason()).toBe("recording-not-set-up");
  });

  it("has the consent text in the language of a locale", () => {
    const availability = makeChallengeAvailability(availabilityDto());

    expect(availability.consentIn("de-DE")?.title).toBe("Consent (de)");
    expect(availability.consentIn("en-US")?.title).toBe("Consent (en)");
  });

  it("has no consent text while the Challenge can't start", () => {
    const availability = makeChallengeAvailability(
      availabilityDto({
        availability: { available: false, reason: "challenge-mode-off" },
        consent: null,
      }),
    );

    expect(availability.consentIn("en")).toBeNull();
  });

  it("knows no Challenge Session running in this browser when none runs", () => {
    expect(makeChallengeAvailability(availabilityDto()).runningSession()).toBeNull();
  });

  it("has the title and the local start time of a Challenge Session running in this browser", () => {
    const running = makeChallengeAvailability(
      availabilityDto({
        runningSession: {
          challengeId: "onboarding",
          title: { en: "Getting started", de: "Der Einstieg" },
          startedAt: "2027-03-01T09:05:00.000Z",
        },
      }),
    ).runningSession();

    expect(running?.titleIn("de-DE")).toBe("Der Einstieg");
    expect(running?.startTimeIn("de-DE")).toBe("10:05");
    expect(running?.startTimeIn("en-US")).toBe("10:05 AM");
  });
});
