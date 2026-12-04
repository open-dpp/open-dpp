import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { usePassportPermalinks } from "./passport-permalinks.ts";

const mocks = vi.hoisted(() => ({
  getPermalinks: vi.fn(),
  logErrorWithNotification: vi.fn(),
}));

vi.mock("../lib/api-client", () => ({
  default: { dpp: { passports: { getPermalinks: mocks.getPermalinks } } },
}));
vi.mock("../stores/error.handling", () => ({
  useErrorHandlingStore: () => ({ logErrorWithNotification: mocks.logErrorWithNotification }),
}));
vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

describe("usePassportPermalinks", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getPermalinks.mockResolvedValue({ data: { result: [{ id: "only" }] } });
  });

  it("loads all permalinks of the passport", async () => {
    const { permalinks, loading, loadPermalinks } = usePassportPermalinks(ref("passport"));

    await loadPermalinks();

    expect(mocks.getPermalinks).toHaveBeenCalledWith("passport", { limit: 1000 });
    expect(permalinks.value).toEqual([{ id: "only" }]);
    expect(loading.value).toBe(false);
  });

  it("keeps what it has and reports it when loading fails", async () => {
    const { permalinks, loading, loadPermalinks } = usePassportPermalinks("passport");
    await loadPermalinks();
    const error = new Error("offline");
    mocks.getPermalinks.mockRejectedValue(error);

    await loadPermalinks();

    expect(permalinks.value).toEqual([{ id: "only" }]);
    expect(loading.value).toBe(false);
    expect(mocks.logErrorWithNotification).toHaveBeenCalledWith("common.errorOccurred", error);
  });
});
