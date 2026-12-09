import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLimitNotification } from "./limit-notification";

const mocks = vi.hoisted(() => ({
  addWarningNotification: vi.fn(),
}));

vi.mock("../stores/notification", () => ({
  useNotificationStore: () => mocks,
}));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    t: (key: string, params: Record<string, unknown>) => `${key} ${JSON.stringify(params)}`,
  }),
}));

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

  it.each([
    "PASSPORT_CREATE_LIMIT",
    "MEDIA_STORAGE_LIMIT",
    "ORGANIZATION_MEMBER_LIMIT",
    "AI_TOKEN_QUOTA",
  ])("warns that %s is reached and reports the error as handled", (key) => {
    const { notifyIfLimitReached } = useLimitNotification();

    const handled = notifyIfLimitReached(apiError(429, { key, limit: 50, used: 50 }));

    expect(handled).toBe(true);
    expect(mocks.addWarningNotification.mock.calls).toEqual([
      [`api.error.limit.${key} {"limit":50}`],
    ]);
  });

  it.each([
    ["another status", apiError(500, {})],
    ["a 429 that names no cap", apiError(429, { message: "Too many requests" })],
    ["something that is no API error", new Error("boom")],
  ])("leaves %s to the caller", (_, error) => {
    const { notifyIfLimitReached } = useLimitNotification();

    expect(notifyIfLimitReached(error)).toBe(false);
    expect(mocks.addWarningNotification).not.toHaveBeenCalled();
  });
});
