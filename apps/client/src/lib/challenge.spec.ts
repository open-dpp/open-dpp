import type { ChallengeSummaryDto } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import { hidesChallengeDock, makeChallenge } from "./challenge.ts";

const firstPassport: ChallengeSummaryDto = {
  id: "first-passport",
  title: { en: "Your first passport", de: "Ihr erster Produktpass" },
};

describe("challenge", () => {
  it("has its title in the language of a locale", () => {
    expect(makeChallenge(firstPassport).titleIn("de")).toBe("Ihr erster Produktpass");
    expect(makeChallenge(firstPassport).titleIn("de-DE")).toBe("Ihr erster Produktpass");
    expect(makeChallenge(firstPassport).titleIn("en")).toBe("Your first passport");
  });

  it("falls back to English for a language it has no title in", () => {
    expect(makeChallenge(firstPassport).titleIn("fr")).toBe("Your first passport");
  });

  it("has the link a Participant opens to start it, on the given origin", () => {
    expect(makeChallenge(firstPassport).linkOn("https://dpp.example.com")).toBe(
      "https://dpp.example.com/challenge/first-passport",
    );
  });
});

describe("hidesChallengeDock", () => {
  it("hides the dock and the recorder on every /challenge/… page", () => {
    expect(hidesChallengeDock("/challenge/first-passport")).toBe(true);
    expect(hidesChallengeDock("/challenge/no-such-challenge")).toBe(true);
    expect(hidesChallengeDock("/challenge/withdraw")).toBe(true);
  });

  it("leaves them on everywhere else", () => {
    expect(hidesChallengeDock("/organizations/org-1/passports")).toBe(false);
    expect(hidesChallengeDock("/signin")).toBe(false);
    expect(hidesChallengeDock("/challenges")).toBe(false);
  });
});
