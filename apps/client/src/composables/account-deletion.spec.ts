import { UserRoleDto } from "@open-dpp/dto";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useIndexStore } from "../stores";
import { useUserStore } from "../stores/user.ts";
import { useAccountDeletion } from "./account-deletion.ts";

const mocks = vi.hoisted(() => ({
  deleteAccount: vi.fn(),
  routerPush: vi.fn(),
  toastAdd: vi.fn(),
  notifySession: vi.fn(),
}));

// the real stores run; selecting an organization tells the api and better-auth about it
vi.mock("../lib/api-client", () => ({
  default: {
    setActiveOrganizationId: vi.fn(),
    dpp: {
      users: { deleteAccount: mocks.deleteAccount },
      organizations: { getMembers: vi.fn().mockResolvedValue({ status: 200, data: [] }) },
    },
  },
}));

vi.mock("../auth-client.ts", () => ({
  authClient: {
    organization: { setActive: vi.fn() },
    $store: { notify: mocks.notifySession },
  },
}));

// the sign-in page has no notification area of the app; the PrimeVue toast shows on every page
vi.mock("primevue/usetoast", () => ({
  useToast: () => ({ add: mocks.toastAdd }),
}));

vi.mock("vue-router", () => ({
  useRouter: () => ({ push: mocks.routerPush }),
}));

// the stores build the app's i18n instance with the real createI18n
vi.mock("vue-i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-i18n")>()),
  useI18n: () => ({ t: (key: string) => key }),
}));

function httpError(status: number) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status },
  });
}

function signIn() {
  const userStore = useUserStore();
  userStore.user = { role: UserRoleDto.USER, id: "user-1" };
  useIndexStore().selectOrganization("org-1");
  return userStore;
}

describe("useAccountDeletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActivePinia(createPinia());
  });

  it("deletes the account, signs the user out on the client and opens the sign-in page", async () => {
    mocks.deleteAccount.mockResolvedValue({ status: 204 });
    const userStore = signIn();

    const outcome = await useAccountDeletion().deleteAccount("secret");

    expect(outcome).toBe("deleted");
    expect(mocks.deleteAccount).toHaveBeenCalledWith({ password: "secret" });
    expect(userStore.user).toEqual({ role: UserRoleDto.ANONYMOUS, id: null });
    expect(useIndexStore().selectedOrganization).toBeNull();
    // components that watch better-auth's session learn that it is gone
    expect(mocks.notifySession).toHaveBeenCalledWith("$sessionSignal");
    expect(mocks.routerPush).toHaveBeenCalledWith("/signin");
    expect(mocks.toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ severity: "success", summary: "user.deleteAccount.deleted" }),
    );
  });

  it.each([
    [400, "wrongPassword"],
    [429, "rateLimited"],
    [500, "failed"],
  ])("answers %i with %s and keeps the user signed in", async (status, expected) => {
    mocks.deleteAccount.mockRejectedValue(httpError(status));
    const userStore = signIn();

    const outcome = await useAccountDeletion().deleteAccount("secret");

    expect(outcome).toBe(expected);
    expect(userStore.user.id).toBe("user-1");
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.toastAdd).not.toHaveBeenCalled();
    expect(mocks.notifySession).not.toHaveBeenCalled();
  });

  it("fails without a response, e.g. when the network is down", async () => {
    mocks.deleteAccount.mockRejectedValue(new Error("Network Error"));
    signIn();

    expect(await useAccountDeletion().deleteAccount("secret")).toBe("failed");
  });
});
