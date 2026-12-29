import { describe, expect, it } from "vitest";
import { formatRenewalDate } from "./renewal-date";

describe("formatRenewalDate", () => {
  // as the API sends it for a server that runs in the time zone of the viewer
  const newYear = new Date(2027, 0, 1).toISOString();

  it.each([
    ["en-US", "January 1, 2027"],
    ["de-DE", "1. Januar 2027"],
  ])("writes the date as a viewer with locale %s expects it", (locale, expected) => {
    expect(formatRenewalDate(newYear, locale)).toBe(expected);
  });
});
