import {
  type CustomDomainSettingsDto,
  CustomDomainStatus,
  type CustomDomainStatusType,
} from "@open-dpp/dto";
import { flushPromises } from "@vue/test-utils";
import { AxiosError, type AxiosResponse } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, type EffectScope } from "vue";
import { CHECK_INTERVAL_MS, useCustomDomain } from "./custom-domain.ts";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
  check: vi.fn(),
  logErrorWithNotification: vi.fn(),
}));

vi.mock("../lib/api-client.ts", () => ({
  default: {
    dpp: {
      customDomain: {
        get: mocks.get,
        set: mocks.set,
        remove: mocks.remove,
        check: mocks.check,
      },
    },
  },
}));

vi.mock("../stores/error.handling.ts", () => ({
  useErrorHandlingStore: () => ({ logErrorWithNotification: mocks.logErrorWithNotification }),
}));

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const HOSTNAME = "passports.example.com";

function settingsWith(
  status: CustomDomainStatusType | null,
  overrides: Partial<CustomDomainSettingsDto> = {},
): CustomDomainSettingsDto {
  return {
    enabled: true,
    targetHostname: "cloud.example.com",
    customDomain: status && { hostname: HOSTNAME, status, publishedLinkCount: 0 },
    checks: null,
    ...overrides,
  };
}

describe("useCustomDomain", () => {
  let scope: EffectScope;

  function setup() {
    return scope.run(() => useCustomDomain())!;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.get.mockResolvedValue({ data: settingsWith(null) });
    mocks.check.mockResolvedValue({ data: settingsWith(CustomDomainStatus.PENDING_DNS) });
    scope = effectScope();
  });

  afterEach(() => {
    scope.stop();
    vi.useRealTimers();
  });

  it("does not check anything while there is no domain", async () => {
    const { load, customDomain, isEnabled } = setup();

    await load();
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 2);

    expect(isEnabled.value).toBe(true);
    expect(customDomain.value).toBeNull();
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("checks the domain when the settings open and until it is active", async () => {
    mocks.get.mockResolvedValue({ data: settingsWith(CustomDomainStatus.PENDING_DNS) });
    const { load, isActive } = setup();

    await load();
    await flushPromises();
    expect(mocks.check).toHaveBeenCalledTimes(1);

    mocks.check.mockResolvedValue({ data: settingsWith(CustomDomainStatus.ACTIVE) });
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS);
    expect(mocks.check).toHaveBeenCalledTimes(2);
    expect(isActive.value).toBe(true);

    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 3);
    expect(mocks.check).toHaveBeenCalledTimes(2);
  });

  it("checks an active domain once, to find a problem", async () => {
    mocks.get.mockResolvedValue({ data: settingsWith(CustomDomainStatus.ACTIVE) });
    const checks = { dnsPassed: false, dnsRecords: [], httpsPassed: false };
    mocks.check.mockResolvedValue({ data: settingsWith(CustomDomainStatus.ACTIVE, { checks }) });
    const { load, settings, isActive } = setup();

    await load();
    await flushPromises();

    expect(isActive.value).toBe(true);
    expect(settings.value?.checks).toEqual(checks);
  });

  it("stops checking once the settings are closed", async () => {
    mocks.get.mockResolvedValue({ data: settingsWith(CustomDomainStatus.PENDING_DNS) });
    const { load } = setup();
    await load();
    await flushPromises();

    scope.stop();
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 2);

    expect(mocks.check).toHaveBeenCalledTimes(1);
  });

  it("offers nothing when the instance has custom domains turned off", async () => {
    mocks.get.mockResolvedValue({
      data: settingsWith(CustomDomainStatus.ACTIVE, { enabled: false }),
    });
    const { load, isEnabled, isActive } = setup();

    await load();

    expect(isEnabled.value).toBe(false);
    expect(isActive.value).toBe(false);
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("notifies when loading fails", async () => {
    mocks.get.mockRejectedValue(new Error("offline"));
    const { load, isEnabled } = setup();

    await load();

    expect(isEnabled.value).toBe(false);
    expect(mocks.logErrorWithNotification).toHaveBeenCalledExactlyOnceWith(
      "organizations.customDomain.loadError",
      expect.any(Error),
    );
  });

  it("notifies about a failed check only when the user asked for it", async () => {
    mocks.get.mockResolvedValue({ data: settingsWith(CustomDomainStatus.PENDING_DNS) });
    mocks.check.mockRejectedValue(new Error("offline"));
    const { load, checkNow, checking } = setup();

    await load();
    await flushPromises();
    expect(mocks.logErrorWithNotification).not.toHaveBeenCalled();

    await checkNow();
    expect(mocks.logErrorWithNotification).toHaveBeenCalledExactlyOnceWith(
      "organizations.customDomain.checkError",
      expect.any(Error),
    );
    expect(checking.value).toBe(false);
  });

  it("reserves a domain and checks it right away", async () => {
    mocks.set.mockResolvedValue({ data: settingsWith(CustomDomainStatus.PENDING_DNS) });
    const { load, reserve, customDomain } = setup();
    await load();

    await expect(reserve(HOSTNAME)).resolves.toBeNull();

    expect(mocks.set).toHaveBeenCalledExactlyOnceWith({ hostname: HOSTNAME, replaces: null });
    expect(customDomain.value?.hostname).toBe(HOSTNAME);
    expect(mocks.check).toHaveBeenCalledTimes(1);
  });

  it("tells why a domain cannot be reserved", async () => {
    mocks.set.mockRejectedValue(
      new AxiosError("", "", undefined, undefined, { status: 409 } as AxiosResponse),
    );
    const { load, reserve, saving, customDomain } = setup();
    await load();

    await expect(reserve(HOSTNAME)).resolves.toBe("taken");

    expect(saving.value).toBe(false);
    expect(customDomain.value).toBeNull();
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("drops the answer of a check that was running when the domain was removed", async () => {
    mocks.get.mockResolvedValue({ data: settingsWith(CustomDomainStatus.PENDING_DNS) });
    let answer: (value: unknown) => void = () => {};
    mocks.check.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    mocks.remove.mockResolvedValue({ data: undefined });
    const { load, remove, checking, customDomain } = setup();
    await load();
    expect(checking.value).toBe(true);

    await expect(remove()).resolves.toBeNull();
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(HOSTNAME);
    expect(checking.value).toBe(false);
    answer({ data: settingsWith(CustomDomainStatus.ACTIVE) });
    await flushPromises();

    expect(customDomain.value).toBeNull();
  });

  it("keeps the domain when removing it fails", async () => {
    mocks.get.mockResolvedValue({ data: settingsWith(CustomDomainStatus.ACTIVE) });
    mocks.check.mockResolvedValue({ data: settingsWith(CustomDomainStatus.ACTIVE) });
    mocks.remove.mockRejectedValue(new Error("offline"));
    const { load, remove, customDomain } = setup();
    await load();

    await expect(remove()).resolves.toBe("failed");

    expect(customDomain.value?.hostname).toBe(HOSTNAME);
  });

  it("keeps the domain when it cannot be loaded again either", async () => {
    mocks.get.mockResolvedValueOnce({ data: settingsWith(CustomDomainStatus.ACTIVE) });
    mocks.get.mockRejectedValue(new Error("offline"));
    mocks.check.mockResolvedValue({ data: settingsWith(CustomDomainStatus.ACTIVE) });
    mocks.remove.mockRejectedValue(new Error("offline"));
    const { load, remove, customDomain } = setup();
    await load();

    await expect(remove()).resolves.toBe("failed");

    expect(customDomain.value?.hostname).toBe(HOSTNAME);
  });

  it.each([
    ["was replaced by another one", "new.example.com"],
    ["was removed", null],
  ])("shows the current state when the domain %s in the meantime", async (_, hostname) => {
    const active = settingsWith(CustomDomainStatus.ACTIVE);
    const current = settingsWith(null, {
      customDomain: hostname
        ? { hostname, status: CustomDomainStatus.ACTIVE, publishedLinkCount: 2 }
        : null,
    });
    mocks.check.mockResolvedValue({ data: active });
    const conflict = new AxiosError("", "", undefined, undefined, { status: 409 } as AxiosResponse);
    mocks.remove.mockRejectedValue(conflict);
    mocks.set.mockRejectedValue(conflict);

    for (const change of ["remove", "reserve"] as const) {
      mocks.get.mockResolvedValueOnce({ data: active }).mockResolvedValueOnce({ data: current });
      mocks.logErrorWithNotification.mockClear();
      const customDomains = setup();
      await customDomains.load();

      await expect(customDomains[change]("other.example.com")).resolves.toBe("changed");

      expect(customDomains.customDomain.value).toEqual(current.customDomain);
      expect(mocks.logErrorWithNotification).toHaveBeenCalledExactlyOnceWith(
        "organizations.customDomain.changedMeanwhile",
        conflict,
      );
    }
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(HOSTNAME);
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith({
      hostname: "other.example.com",
      replaces: HOSTNAME,
    });
  });
});
