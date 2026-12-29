import { afterEach, describe, expect, it, vi } from "vitest";
import { formatRenewalDate } from "./renewal-date";

describe("formatRenewalDate", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["en-US", "January 1, 2027"],
    ["de-DE", "1. Januar 2027"],
  ])("writes the date as a viewer with locale %s expects it", (locale, expected) => {
    expect(formatRenewalDate("2027-01-01", locale)).toBe(expected);
  });

  it.each(["America/New_York", "UTC", "Pacific/Auckland"])(
    "shows the date of the server to a viewer in %s",
    (timeZone) => {
      vi.stubEnv("TZ", timeZone);

      expect(formatRenewalDate("2027-01-01", "en-US")).toBe("January 1, 2027");
    },
  );
});
