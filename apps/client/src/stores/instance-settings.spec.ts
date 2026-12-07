import type { UserDto } from "@open-dpp/dto";
import { UserRoleDto } from "@open-dpp/dto";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrganizationCreationAccess, useInstanceSettingsStore } from "./instance-settings";
import { useUserStore } from "./user";

const mocks = await vi.hoisted(async () => {
  const { reactive } = await import("vue");
  return {
    getPublic: vi.fn(),
    logErrorWithNotification: vi.fn(),
    indexStore: reactive({ selectedOrganization: null as string | null }),
  };
});

vi.mock("../lib/api-client", () => ({
  default: { dpp: { instanceSettings: { getPublic: mocks.getPublic } } },
}));
vi.mock("./index", () => ({ useIndexStore: () => mocks.indexStore }));
vi.mock("./error.handling", () => ({
  useErrorHandlingStore: () => ({ logErrorWithNotification: mocks.logErrorWithNotification }),
}));

function respondWith(data: Record<string, unknown>) {
  mocks.getPublic.mockResolvedValueOnce({ data: { signupEnabled: true, legalLinks: {}, ...data } });
}

function userDto(emailVerified: boolean): UserDto {
  return {
    id: "user-1",
    email: "jane@example.com",
    firstName: "Jane",
    lastName: "Doe",
    name: "Jane Doe",
    image: null,
    emailVerified,
    preferredLanguage: "en",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe("instanceSettingsStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.indexStore.selectedOrganization = null;
  });

  it("asks the server again on every fetch, sharing concurrent requests", async () => {
    const store = useInstanceSettingsStore();
    respondWith({ signupEnabled: false });

    await Promise.all([store.fetchPublicSettings(), store.fetchPublicSettings()]);
    expect(mocks.getPublic).toHaveBeenCalledOnce();
    expect(store.settings?.signupEnabled).toBe(false);

    respondWith({ signupEnabled: true });
    await store.fetchPublicSettings();
    expect(mocks.getPublic).toHaveBeenCalledTimes(2);
    expect(store.settings?.signupEnabled).toBe(true);
  });

  it("hides signup until the settings are loaded, and falls back to enabled when loading fails", async () => {
    const store = useInstanceSettingsStore();
    expect(store.signupEnabled).toBe(false);

    respondWith({ signupEnabled: true });
    await store.fetchPublicSettings();
    expect(store.signupEnabled).toBe(true);

    respondWith({ signupEnabled: false });
    await store.fetchPublicSettings();
    expect(store.signupEnabled).toBe(false);

    mocks.getPublic.mockRejectedValueOnce(new Error("Network error"));
    await store.fetchPublicSettings();
    expect(store.signupEnabled).toBe(true);
  });

  it("clears the settings and notifies only when asked to, when loading fails", async () => {
    const store = useInstanceSettingsStore();
    respondWith({ organizationCreationEnabled: true });
    await store.fetchPublicSettings();

    mocks.getPublic.mockRejectedValueOnce(new Error("Network error"));
    await store.fetchPublicSettings();
    expect(store.settings).toBeNull();
    expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.DISABLED);
    expect(mocks.logErrorWithNotification).not.toHaveBeenCalled();

    mocks.getPublic.mockRejectedValueOnce(new Error("Network error"));
    await store.fetchPublicSettings({ errorMessage: "Could not load settings" });
    expect(mocks.logErrorWithNotification).toHaveBeenCalledWith("Could not load settings");
  });

  it("lets users create organizations when enabled, and admins always", async () => {
    const userStore = useUserStore();
    userStore.user.role = UserRoleDto.USER;
    const store = useInstanceSettingsStore();

    respondWith({ organizationCreationEnabled: true });
    await store.fetchPublicSettings();
    expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.ALLOWED);

    respondWith({ organizationCreationEnabled: false });
    await store.fetchPublicSettings();
    expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.DISABLED);

    userStore.user.role = UserRoleDto.ADMIN;
    expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.ALLOWED);
  });

  describe("while organization creation requires a verified email", () => {
    async function signedInStore(options: { emailVerified: boolean | null }) {
      const userStore = useUserStore();
      userStore.user.role = UserRoleDto.USER;
      userStore.setMe(options.emailVerified === null ? null : userDto(options.emailVerified));
      const store = useInstanceSettingsStore();
      respondWith({
        organizationCreationEnabled: true,
        organizationCreationRequiresVerifiedEmail: true,
      });
      await store.fetchPublicSettings();
      return store;
    }

    it("asks a user with an unverified email to verify it first", async () => {
      const store = await signedInStore({ emailVerified: false });

      expect(store.organizationCreationAccess).toBe(
        OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL,
      );
    });

    it("asks a user whose profile is not loaded to verify their email first", async () => {
      const store = await signedInStore({ emailVerified: null });

      expect(store.organizationCreationAccess).toBe(
        OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL,
      );
    });

    it("lets a user with a verified email create organizations", async () => {
      const store = await signedInStore({ emailVerified: true });

      expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.ALLOWED);
    });

    it("lets the user create organizations as soon as their email is verified", async () => {
      const store = await signedInStore({ emailVerified: false });

      useUserStore().setMe(userDto(true));

      expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.ALLOWED);
      expect(mocks.getPublic).toHaveBeenCalledOnce();
    });

    it("lets an admin with an unverified email create organizations", async () => {
      const store = await signedInStore({ emailVerified: false });

      useUserStore().user.role = UserRoleDto.ADMIN;

      expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.ALLOWED);
    });

    it("reports creation as disabled, not as waiting for a verification, when the instance has it turned off", async () => {
      const store = await signedInStore({ emailVerified: false });

      respondWith({
        organizationCreationEnabled: false,
        organizationCreationRequiresVerifiedEmail: true,
      });
      await store.fetchPublicSettings();

      expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.DISABLED);
    });
  });

  it.each([{ organizationCreationRequiresVerifiedEmail: false }, {}])(
    "lets a user with an unverified email create organizations when the settings say %o",
    async (requirement) => {
      const userStore = useUserStore();
      userStore.user.role = UserRoleDto.USER;
      userStore.setMe(userDto(false));
      const store = useInstanceSettingsStore();

      respondWith({ organizationCreationEnabled: true, ...requirement });
      await store.fetchPublicSettings();

      expect(store.organizationCreationAccess).toBe(OrganizationCreationAccess.ALLOWED);
    },
  );

  it("exposes the usage management URL", async () => {
    const store = useInstanceSettingsStore();

    respondWith({ usageManagementUrl: "https://billing.example.com" });
    await store.fetchPublicSettings();
    expect(store.usageManagementUrl).toBe("https://billing.example.com");

    respondWith({});
    await store.fetchPublicSettings();
    expect(store.usageManagementUrl).toBeUndefined();
  });

  it("replaces the {organizationId} placeholder in the usage management URL", async () => {
    const store = useInstanceSettingsStore();
    respondWith({
      usageManagementUrl: "https://billing.example.com/organizations/{organizationId}",
    });

    await store.fetchPublicSettings();
    expect(store.usageManagementUrl).toBeUndefined();

    mocks.indexStore.selectedOrganization = "org-1";
    expect(store.usageManagementUrl).toBe("https://billing.example.com/organizations/org-1");
  });

  it.each([
    [{ imprintUrl: "https://legal.example.com/imprint" }, false],
    [{ privacyPolicyUrl: "https://legal.example.com/privacy" }, true],
    [{ termsOfServiceUrl: "https://legal.example.com/terms" }, true],
    [{}, false],
  ])("exposes the legal links %o; consent required: %s", async (legalLinks, required) => {
    const store = useInstanceSettingsStore();
    respondWith({ legalLinks });

    await store.fetchPublicSettings();

    expect(store.legalLinks).toEqual(legalLinks);
    expect(store.consentRequired).toBe(required);
  });
});
