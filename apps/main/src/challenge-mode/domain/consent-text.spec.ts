import { describe, expect, it } from "vitest";
import { type ConsentFacts, consentTextIn, storedConsentText } from "./consent-text";

const facts: ConsentFacts = {
  controller: "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden",
  retentionDays: 90,
  withdrawUrl: "https://dpp.example.com/challenge/withdraw",
  privacyNoticeUrl: "https://nordwerk.example/privacy/usability",
};

describe("consentTextIn", () => {
  it("names the operator who records, in the purpose and in the checkbox", () => {
    const text = consentTextIn("en", facts);

    expect(text.purpose).toBe(
      "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden records this session to find out where open-dpp is hard to use. Only the administrators of this instance watch the recording.",
    );
    expect(text.checkbox).toBe(
      "I agree that Nordwerk GmbH, Hauptstr. 1, 01067 Dresden accesses information in my browser for this recording (§ 25 (1) TDDDG) and records and stores this session as described (Art. 6 (1)(a) GDPR).",
    );
  });

  it("says after how many days everything is deleted, and where to withdraw", () => {
    const text = consentTextIn("en", facts);

    expect(text.items.map((item) => item.label)).toEqual([
      "Recorded",
      "Hidden",
      "Deleted after 90 days at the latest",
      "Withdraw at any time",
    ]);
    expect(text.items[3].text).toContain(
      "afterwards at https://dpp.example.com/challenge/withdraw with your access code",
    );
  });

  it("speaks of one day in the singular", () => {
    expect(consentTextIn("en", { ...facts, retentionDays: 1 }).items[2].label).toBe(
      "Deleted after 1 day at the latest",
    );
    expect(consentTextIn("de", { ...facts, retentionDays: 1 }).items[2].label).toBe(
      "Spätestens nach 1 Tag gelöscht",
    );
  });

  it("links the operator's privacy notice", () => {
    expect(consentTextIn("de", facts).privacyNotice).toEqual({
      label: "Datenschutzhinweise für diese Sitzung",
      url: "https://nordwerk.example/privacy/usability",
    });
  });

  it("exists in German, as decided", () => {
    const text = consentTextIn("de", facts);

    expect(text.title).toBe("Aufzeichnung dieser Sitzung");
    expect(text.items[2].label).toBe("Spätestens nach 90 Tagen gelöscht");
    expect(text.checkbox).toBe(
      "Ich willige ein, dass Nordwerk GmbH, Hauptstr. 1, 01067 Dresden für diese Aufzeichnung auf Informationen in meinem Browser zugreift (§ 25 Abs. 1 TDDDG) und diese Sitzung wie beschrieben aufzeichnet und speichert (Art. 6 Abs. 1 lit. a DSGVO).",
    );
  });
});

describe("storedConsentText", () => {
  it("holds every part of the text as shown, the ticked checkbox last", () => {
    const text = consentTextIn("en", facts);

    const stored = storedConsentText(text);

    expect(stored.split("\n")).toEqual([
      "Recording of this session",
      text.purpose,
      ...text.items.map((item) => `- ${item.label}: ${item.text}`),
      "Privacy notice for this session: https://nordwerk.example/privacy/usability",
      `[x] ${text.checkbox}`,
    ]);
  });
});
