import type { PermalinkPublicDto } from "@open-dpp/dto";
import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useOfficialPermalink } from "./official-permalink.ts";

const mocks = vi.hoisted(() => ({
  makeOfficial: vi.fn(),
  logErrorWithNotification: vi.fn(),
  addSuccessNotification: vi.fn(),
}));

vi.mock("../lib/api-client", () => ({
  default: { dpp: { permalinks: { makeOfficial: mocks.makeOfficial } } },
}));
vi.mock("../stores/error.handling", () => ({
  useErrorHandlingStore: () => ({ logErrorWithNotification: mocks.logErrorWithNotification }),
}));
vi.mock("../stores/notification", () => ({
  useNotificationStore: () => ({ addSuccessNotification: mocks.addSuccessNotification }),
}));
vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

const official = { id: "official", isOfficial: true } as PermalinkPublicDto;
const other = { id: "other", isOfficial: false } as PermalinkPublicDto;

function setup({ isDraft = true } = {}) {
  const draft = ref(isDraft);
  const onChanged = vi.fn();
  return { ...useOfficialPermalink({ isDraft: draft, onChanged }), draft, onChanged };
}

describe("useOfficialPermalink", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("offers to move the flag to another permalink of a draft", () => {
    const { canMakeOfficial } = setup();

    expect(canMakeOfficial(other)).toBe(true);
    expect(canMakeOfficial(official)).toBe(false);
  });

  it("offers nothing once the passport is no draft", () => {
    const { canMakeOfficial, draft } = setup();

    draft.value = false;

    expect(canMakeOfficial(other)).toBe(false);
  });

  it("makes the permalink official, confirms it and reports the change", async () => {
    const { makeOfficial, onChanged } = setup();

    await makeOfficial(other);

    expect(mocks.makeOfficial).toHaveBeenCalledWith("other");
    expect(mocks.addSuccessNotification).toHaveBeenCalledWith("permalink.list.makeOfficialSuccess");
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it("shows an error and reloads, because the shown state may be outdated", async () => {
    const error = new Error("conflict");
    mocks.makeOfficial.mockRejectedValue(error);
    const { makeOfficial, onChanged } = setup();

    await makeOfficial(other);

    expect(mocks.logErrorWithNotification).toHaveBeenCalledWith(
      "permalink.list.makeOfficialError",
      error,
    );
    expect(mocks.addSuccessNotification).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it("accepts no further selection until the reload of the pending one is done", async () => {
    const reload = Promise.withResolvers<void>();
    const { canMakeOfficial, makeOfficial, onChanged } = setup();
    onChanged.mockReturnValue(reload.promise);

    const selection = makeOfficial(other);
    await flushPromises();

    expect(canMakeOfficial(other)).toBe(false);
    await makeOfficial(other);
    expect(mocks.makeOfficial).toHaveBeenCalledOnce();

    reload.resolve();
    await selection;

    expect(canMakeOfficial(other)).toBe(true);
  });

  it("accepts selections again after a failed one", async () => {
    mocks.makeOfficial.mockRejectedValue(new Error("conflict"));
    const { canMakeOfficial, makeOfficial } = setup();

    await makeOfficial(other);

    expect(canMakeOfficial(other)).toBe(true);
  });
});
