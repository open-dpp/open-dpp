import { AxiosError, AxiosHeaders } from "axios";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAST_SELECTED_ORGANIZATION_ID_KEY, USER_DELETED_NOTICE_KEY } from "../const.ts";
import { useIndexStore } from "../stores";
import { useUserDeletedNotice, useUserDeletion } from "./user-deletion.ts";

const mocks = vi.hoisted(() => ({
  deleteMe: vi.fn(),
  navigateTo: vi.fn(),
  toastAdd: vi.fn(),
}));

// the real stores run; selecting an organization tells the api and better-auth about it
vi.mock("../lib/api-client", () => ({
  default: {
    setActiveOrganizationId: vi.fn(),
    dpp: {
      users: { deleteMe: mocks.deleteMe },
      organizations: { getMembers: vi.fn().mockResolvedValue({ status: 200, data: [] }) },
    },
  },
}));

vi.mock("../auth-client.ts", () => ({
  authClient: { organization: { setActive: vi.fn() } },
}));

vi.mock("../lib/navigation.ts", () => ({ navigateTo: mocks.navigateTo }));

// the sign-in page has no notification area of the app; the PrimeVue toast shows on every page
vi.mock("primevue/usetoast", () => ({
  useToast: () => ({ add: mocks.toastAdd }),
}));

// the stores build the app's i18n instance with the real createI18n
vi.mock("vue-i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-i18n")>()),
  useI18n: () => ({ t: (key: string) => key }),
}));

function apiError(status: number): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError(`Request failed with status code ${status}`, undefined, config, null, {
    status,
    statusText: "",
    data: {},
    headers: {},
    config,
  });
}

function selectAnOrganization() {
  const indexStore = useIndexStore();
  indexStore.selectOrganization("org-1");
  return indexStore;
}

/** The browser refuses the storage, e.g. because it is full. */
function refuseStorage(method: "setItem" | "removeItem") {
  vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new DOMException("The storage refused", "QuotaExceededError");
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  setActivePinia(createPinia());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useUserDeletion", () => {
  it("deletes the user with the password and loads the sign-in page as a new page", async () => {
    mocks.deleteMe.mockResolvedValue({ status: 204 });
    const indexStore = selectAnOrganization();

    const outcome = await useUserDeletion().deleteSelf("secret");

    expect(outcome).toBe("deleted");
    expect(mocks.deleteMe).toHaveBeenCalledWith({ password: "secret" });
    expect(mocks.navigateTo).toHaveBeenCalledWith("/signin");
    // what outlives the page load: the remembered organization goes, the notice comes
    expect(indexStore.selectedOrganization).toBeNull();
    expect(localStorage.getItem(LAST_SELECTED_ORGANIZATION_ID_KEY)).toBeNull();
    expect(sessionStorage.getItem(USER_DELETED_NOTICE_KEY)).not.toBeNull();
  });

  // the User is gone for good by then, and must not stay in an application that still shows them
  it("loads the sign-in page even when the notice cannot be left for it", async () => {
    mocks.deleteMe.mockResolvedValue({ status: 204 });
    const indexStore = selectAnOrganization();
    refuseStorage("setItem");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const outcome = await useUserDeletion().deleteSelf("secret");

    expect(outcome).toBe("deleted");
    expect(mocks.navigateTo).toHaveBeenCalledWith("/signin");
    expect(indexStore.selectedOrganization).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("loads the sign-in page even when the selected organization cannot be forgotten", async () => {
    mocks.deleteMe.mockResolvedValue({ status: 204 });
    selectAnOrganization();
    refuseStorage("removeItem");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const outcome = await useUserDeletion().deleteSelf("secret");

    expect(outcome).toBe("deleted");
    expect(mocks.navigateTo).toHaveBeenCalledWith("/signin");
    expect(sessionStorage.getItem(USER_DELETED_NOTICE_KEY)).not.toBeNull();
    expect(error).toHaveBeenCalledTimes(1);
  });

  it.each([
    [400, "wrongPassword"],
    [429, "rateLimited"],
    [500, "failed"],
  ])("answers %i with %s and keeps the user signed in", async (status, expected) => {
    mocks.deleteMe.mockRejectedValue(apiError(status));
    const indexStore = selectAnOrganization();

    const outcome = await useUserDeletion().deleteSelf("secret");

    expect(outcome).toBe(expected);
    expect(indexStore.selectedOrganization).toBe("org-1");
    expect(mocks.navigateTo).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(USER_DELETED_NOTICE_KEY)).toBeNull();
  });

  it("fails without a response, e.g. when the network is down", async () => {
    mocks.deleteMe.mockRejectedValue(new AxiosError("Network Error"));

    expect(await useUserDeletion().deleteSelf("secret")).toBe("failed");
    expect(mocks.navigateTo).not.toHaveBeenCalled();
  });
});

describe("useUserDeletedNotice", () => {
  it("shows the notice on the page that loads after the deletion, and only once", () => {
    sessionStorage.setItem(USER_DELETED_NOTICE_KEY, "true");
    const { showOnce } = useUserDeletedNotice();

    showOnce();
    showOnce();

    expect(mocks.toastAdd).toHaveBeenCalledTimes(1);
    expect(mocks.toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ severity: "success", summary: "user.deleteAccount.deleted" }),
    );
    expect(sessionStorage.getItem(USER_DELETED_NOTICE_KEY)).toBeNull();
  });

  it("shows nothing on any other page load", () => {
    useUserDeletedNotice().showOnce();

    expect(mocks.toastAdd).not.toHaveBeenCalled();
  });
});
