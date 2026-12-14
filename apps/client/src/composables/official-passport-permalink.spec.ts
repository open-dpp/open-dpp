import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useOfficialPassportPermalink } from "./official-passport-permalink.ts";

const mocks = vi.hoisted(() => ({
  getByPassport: vi.fn(),
}));

vi.mock("../lib/api-client", () => ({
  default: { dpp: { permalinks: { getByPassport: mocks.getByPassport } } },
}));

const permalinks = (officialId: string) =>
  ["older", "newer"].map((id) => ({ id, isOfficial: id === officialId }));

function setup({ passportId = "passport", visible = true } = {}) {
  const id = ref<string | undefined>(passportId);
  const shown = ref(visible);
  return { ...useOfficialPassportPermalink({ passportId: id, visible: shown }), id, shown };
}

describe("useOfficialPassportPermalink", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getByPassport.mockResolvedValue({ data: permalinks("older") });
  });

  it("picks the official permalink of the passport, not the newest one", async () => {
    const { officialPermalink } = setup();

    await flushPromises();

    expect(mocks.getByPassport).toHaveBeenCalledWith("passport");
    expect(officialPermalink.value?.id).toBe("older");
  });

  it.each([
    ["while hidden", { visible: false }],
    ["without a passport", { passportId: "" }],
  ])("loads nothing %s", async (_, options) => {
    const { officialPermalink } = setup(options);

    await flushPromises();

    expect(mocks.getByPassport).not.toHaveBeenCalled();
    expect(officialPermalink.value).toBeUndefined();
  });

  it("loads again when shown again, as the official permalink may have moved", async () => {
    const { officialPermalink, shown } = setup();
    await flushPromises();
    mocks.getByPassport.mockResolvedValue({ data: permalinks("newer") });

    shown.value = false;
    await flushPromises();
    shown.value = true;
    await flushPromises();

    expect(officialPermalink.value?.id).toBe("newer");
  });

  it("loads the permalinks of another passport", async () => {
    const { id } = setup();
    await flushPromises();

    id.value = "other-passport";
    await flushPromises();

    expect(mocks.getByPassport).toHaveBeenLastCalledWith("other-passport");
  });
});
