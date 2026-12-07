import { UserRoleDto } from "@open-dpp/dto";
import { usersPlainFactory } from "@open-dpp/testing";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { OrganizationCreationAccess } from "../stores/instance-settings.ts";
import { useNotificationStore } from "../stores/notification.ts";
import { useUserStore } from "../stores/user.ts";
import { useOrganizationCreationAccess } from "./organization-creation-access.ts";

const mocks = vi.hoisted(() => ({
  getPublic: vi.fn(),
  getMe: vi.fn(),
  resendMyVerificationEmail: vi.fn(),
}));

vi.mock("../lib/api-client", () => ({
  default: {
    dpp: {
      instanceSettings: { getPublic: mocks.getPublic },
      users: {
        getMe: mocks.getMe,
        resendMyVerificationEmail: mocks.resendMyVerificationEmail,
      },
    },
  },
}));

vi.mock("../stores/index", () => ({
  useIndexStore: () => ({ selectedOrganization: null }),
}));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

const EMAIL = "jane@example.com";

function signIn({ emailVerified }: { emailVerified: boolean }) {
  const userStore = useUserStore();
  userStore.user.role = UserRoleDto.USER;
  userStore.setMe(usersPlainFactory.build({ email: EMAIL, emailVerified }));
}

function instanceRequiresVerifiedEmail(required: boolean) {
  mocks.getPublic.mockResolvedValue({
    data: {
      signupEnabled: true,
      organizationCreationEnabled: true,
      organizationCreationRequiresVerifiedEmail: required,
      legalLinks: {},
    },
  });
}

function serverSaysEmailVerified(emailVerified: boolean) {
  mocks.getMe.mockResolvedValue({
    data: {
      user: usersPlainFactory.build({ email: EMAIL, emailVerified }),
      pendingEmailChange: null,
    },
  });
}

describe("useOrganizationCreationAccess", () => {
  const mountedWrappers: Array<ReturnType<typeof mount>> = [];

  function mountHarness() {
    const Harness = defineComponent({
      name: "OrganizationCreationAccessHarness",
      setup() {
        return { api: useOrganizationCreationAccess() };
      },
      template: "<div />",
    });
    const wrapper = mount(Harness);
    mountedWrappers.push(wrapper);
    return wrapper.vm.api as ReturnType<typeof useOrganizationCreationAccess>;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    mountedWrappers.splice(0).forEach((wrapper) => wrapper.unmount());
    window.history.replaceState({}, "", "/");
  });

  describe("load", () => {
    it("lets a user create an organization who verified their email while the app was open", async () => {
      signIn({ emailVerified: false });
      instanceRequiresVerifiedEmail(true);
      serverSaysEmailVerified(true);
      const api = mountHarness();
      expect(api.loading.value).toBe(true);

      await api.load();

      expect(api.access.value).toBe(OrganizationCreationAccess.ALLOWED);
      expect(api.loading.value).toBe(false);
      expect(useUserStore().me?.emailVerified).toBe(true);
    });

    it("keeps asking a user for the verification whose email the server still reports as unverified", async () => {
      signIn({ emailVerified: false });
      instanceRequiresVerifiedEmail(true);
      serverSaysEmailVerified(false);
      const api = mountHarness();

      await api.load();

      expect(api.access.value).toBe(OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL);
      expect(api.email.value).toBe(EMAIL);
      expect(api.loading.value).toBe(false);
    });

    it("does not ask the server for the user when no verified email is required", async () => {
      signIn({ emailVerified: false });
      instanceRequiresVerifiedEmail(false);
      const api = mountHarness();

      await api.load();

      expect(api.access.value).toBe(OrganizationCreationAccess.ALLOWED);
      expect(mocks.getMe).not.toHaveBeenCalled();
    });

    it("keeps asking for the verification and reports the error when the user cannot be read", async () => {
      signIn({ emailVerified: false });
      instanceRequiresVerifiedEmail(true);
      mocks.getMe.mockRejectedValue(new Error("network down"));
      const api = mountHarness();

      await api.load();

      expect(api.access.value).toBe(OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL);
      expect(api.loading.value).toBe(false);
      expect(useNotificationStore().notifications).toEqual([
        expect.objectContaining({ message: "organizations.verifyEmailFirst.errorChecking" }),
      ]);
    });

    it("reports creation as disabled and the error when the settings cannot be loaded", async () => {
      signIn({ emailVerified: true });
      mocks.getPublic.mockRejectedValue(new Error("network down"));
      const api = mountHarness();

      await api.load();

      expect(api.access.value).toBe(OrganizationCreationAccess.DISABLED);
      expect(api.loading.value).toBe(false);
      expect(useNotificationStore().notifications).toEqual([
        expect.objectContaining({ message: "organizations.admin.instanceSettings.errorLoading" }),
      ]);
    });
  });

  describe("once the view is loaded", () => {
    async function loadedWhileUnverified() {
      signIn({ emailVerified: false });
      instanceRequiresVerifiedEmail(true);
      serverSaysEmailVerified(false);
      const api = mountHarness();
      await api.load();
      mocks.getMe.mockClear();
      return api;
    }

    it("lets the user create an organization when they say they verified their email, and the server agrees", async () => {
      const api = await loadedWhileUnverified();
      serverSaysEmailVerified(true);

      const pending = api.recheck();
      expect(api.checking.value).toBe(true);
      await pending;

      expect(api.checking.value).toBe(false);
      expect(api.access.value).toBe(OrganizationCreationAccess.ALLOWED);
      expect(api.notVerifiedYet.value).toBe(false);
    });

    it("tells the user that their email is not verified yet when they say it is and the server disagrees", async () => {
      const api = await loadedWhileUnverified();
      expect(api.notVerifiedYet.value).toBe(false);

      await api.recheck();

      expect(api.notVerifiedYet.value).toBe(true);
      expect(api.access.value).toBe(OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL);
    });

    it("does not claim the email is unverified when the check itself failed", async () => {
      const api = await loadedWhileUnverified();
      mocks.getMe.mockRejectedValue(new Error("network down"));

      await api.recheck();

      expect(api.notVerifiedYet.value).toBe(false);
      expect(useNotificationStore().notifications).toEqual([
        expect.objectContaining({ message: "organizations.verifyEmailFirst.errorChecking" }),
      ]);
    });

    it("stays quiet when a return to the window finds the email still unverified", async () => {
      const api = await loadedWhileUnverified();

      window.dispatchEvent(new Event("focus"));
      await flushPromises();

      expect(mocks.getMe).toHaveBeenCalledOnce();
      expect(api.notVerifiedYet.value).toBe(false);
    });

    it("checks the verification again when the user comes back to the window", async () => {
      const api = await loadedWhileUnverified();
      serverSaysEmailVerified(true);

      window.dispatchEvent(new Event("focus"));
      await flushPromises();

      expect(api.access.value).toBe(OrganizationCreationAccess.ALLOWED);
    });

    it("leaves the server alone on later returns to the window once the email is verified", async () => {
      const api = await loadedWhileUnverified();
      serverSaysEmailVerified(true);
      await api.recheck();
      mocks.getMe.mockClear();

      window.dispatchEvent(new Event("focus"));
      await flushPromises();

      expect(mocks.getMe).not.toHaveBeenCalled();
    });

    it("sends the verification email again, with a link that leads back to this view", async () => {
      const api = await loadedWhileUnverified();
      window.history.replaceState({}, "", "/organizations/create?hideInvitations=true");
      mocks.resendMyVerificationEmail.mockResolvedValue({ data: {} });

      const pending = api.resendVerificationEmail();
      expect(api.resending.value).toBe(true);
      await pending;

      expect(api.resending.value).toBe(false);
      expect(mocks.resendMyVerificationEmail).toHaveBeenCalledExactlyOnceWith({
        callbackPath: "/organizations/create?hideInvitations=true",
      });
      expect(useNotificationStore().notifications).toEqual([
        expect.objectContaining({ message: "user.resendVerificationEmail.success" }),
      ]);
    });

    it("reports when the verification email could not be sent", async () => {
      const api = await loadedWhileUnverified();
      mocks.resendMyVerificationEmail.mockRejectedValue(new Error("network down"));

      await api.resendVerificationEmail();

      expect(api.resending.value).toBe(false);
      expect(useNotificationStore().notifications).toEqual([
        expect.objectContaining({ message: "user.resendVerificationEmail.error" }),
      ]);
    });

    it("stops checking on returns to the window after the view is left", async () => {
      await loadedWhileUnverified();
      mountedWrappers.splice(0).forEach((wrapper) => wrapper.unmount());

      window.dispatchEvent(new Event("focus"));
      await flushPromises();

      expect(mocks.getMe).not.toHaveBeenCalled();
    });
  });
});
