import { mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import deDE from "../translations/de-DE.json";
import enUS from "../translations/en-US.json";
import { useLimitNotification } from "./limit-notification";

const mocks = vi.hoisted(() => ({
  addWarningNotification: vi.fn(),
}));

vi.mock("../stores/notification", () => ({
  useNotificationStore: () => mocks,
}));

/** Runs the composable with the real texts, in the setup of a component as vue-i18n needs it. */
function useLimitNotificationIn(locale: string) {
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { "en-US": enUS, "de-DE": deDE },
  });
  let composable!: ReturnType<typeof useLimitNotification>;
  mount(
    {
      setup() {
        composable = useLimitNotification();
        return () => null;
      },
    },
    { global: { plugins: [i18n] } },
  );
  return composable;
}

function apiError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError(`Request failed with status code ${status}`, undefined, config, null, {
    status,
    statusText: "",
    data,
    headers: {},
    config,
  });
}

describe("useLimitNotification", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const newYear = "2027-01-01";

  it.each([
    {
      key: "PASSPORT_CREATE_LIMIT",
      resetDate: newYear,
      en: "Yearly passport limit of 50 has been reached. It renews on January 1, 2027.",
      de: "Jährliches Limit von 50 Produktpässen ist erreicht. Es erneuert sich am 1. Januar 2027.",
    },
    {
      key: "AI_TOKEN_QUOTA",
      resetDate: newYear,
      en: "Monthly token limit of 50 has been reached. It renews on January 1, 2027.",
      de: "Limit von 50 Tokens pro Monat ist erreicht. Es erneuert sich am 1. Januar 2027.",
    },
    {
      key: "MEDIA_STORAGE_LIMIT",
      resetDate: undefined,
      en: "Storage limit of 50 MB has been reached.",
      de: "Limit von 50MB Speicherplatz ist erreicht.",
    },
    {
      key: "ORGANIZATION_MEMBER_LIMIT",
      resetDate: undefined,
      en: "Team member limit of 50 has been reached. Remove a member or raise your limit to invite more people.",
      de: "Limit von 50 Teammitgliedern ist erreicht. Entfernen Sie ein Mitglied oder erweitern Sie Ihr Limit, um weitere Personen einzuladen.",
    },
  ])(
    "warns that $key is reached and reports the error as handled",
    ({ key, resetDate, en, de }) => {
      for (const [locale, text] of [
        ["en-US", en],
        ["de-DE", de],
      ]) {
        const { notifyIfLimitReached } = useLimitNotificationIn(locale);

        const handled = notifyIfLimitReached(
          apiError(429, { key, limit: 50, used: 50, resetDate }),
        );

        expect(handled).toBe(true);
        expect(mocks.addWarningNotification).toHaveBeenLastCalledWith(text);
      }
    },
  );

  it.each([
    ["another status", apiError(500, {})],
    ["a 429 that names no cap", apiError(429, { message: "Too many requests" })],
    ["something that is no API error", new Error("boom")],
  ])("leaves %s to the caller", (_, error) => {
    const { notifyIfLimitReached } = useLimitNotificationIn("en-US");

    expect(notifyIfLimitReached(error)).toBe(false);
    expect(mocks.addWarningNotification).not.toHaveBeenCalled();
  });
});
