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

  it("loads the permalinks of the passport with the default page size", async () => {
    const { permalinks, loading, loadPermalinks } = usePassportPermalinks(ref("passport"));

    await loadPermalinks();

    expect(mocks.getPermalinks).toHaveBeenCalledWith("passport");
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

  it("counts as loaded only after a successful latest load", async () => {
    mocks.getPermalinks.mockRejectedValueOnce(new Error("offline"));
    const { loaded, loadPermalinks } = usePassportPermalinks("passport");
    expect(loaded.value).toBe(false);

    await loadPermalinks();
    expect(loaded.value).toBe(false);

    await loadPermalinks();
    expect(loaded.value).toBe(true);

    mocks.getPermalinks.mockRejectedValueOnce(new Error("offline"));
    await loadPermalinks();
    expect(loaded.value).toBe(false);
  });

  it("lets only the latest of overlapping loads update the list and the loading flag", async () => {
    const older = Promise.withResolvers<unknown>();
    const newer = Promise.withResolvers<unknown>();
    mocks.getPermalinks.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    const { permalinks, loading, loadPermalinks } = usePassportPermalinks("passport");

    const olderLoad = loadPermalinks();
    const newerLoad = loadPermalinks();
    older.resolve({ data: { result: [{ id: "outdated" }] } });
    await olderLoad;

    expect(permalinks.value).toEqual([]);
    expect(loading.value).toBe(true);

    newer.resolve({ data: { result: [{ id: "current" }] } });
    await newerLoad;

    expect(permalinks.value).toEqual([{ id: "current" }]);
    expect(loading.value).toBe(false);
  });

  it("ignores an older response that arrives last", async () => {
    const older = Promise.withResolvers<unknown>();
    mocks.getPermalinks.mockReturnValueOnce(older.promise);
    const { permalinks, loadPermalinks } = usePassportPermalinks("passport");

    const olderLoad = loadPermalinks();
    await loadPermalinks();
    older.resolve({ data: { result: [{ id: "outdated" }] } });
    await olderLoad;

    expect(permalinks.value).toEqual([{ id: "only" }]);
  });
});
