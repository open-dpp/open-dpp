import type { UserDto } from "@open-dpp/dto";
import { UserRoleDto } from "@open-dpp/dto";
import type { VueWrapper } from "@vue/test-utils";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import { useUserStore } from "../../stores/user.ts";
import enUS from "../../translations/en-US.json";

const mocks = vi.hoisted(() => ({
  getPublic: vi.fn(),
}));

vi.mock("../../lib/api-client.ts", () => ({
  default: { dpp: { instanceSettings: { getPublic: mocks.getPublic } } },
}));

vi.mock("../../stores/index.ts", () => ({
  useIndexStore: () => ({ selectedOrganization: "org-1", selectOrganization: vi.fn() }),
}));

vi.mock("../../stores/organizations.ts", () => ({
  useOrganizationsStore: () => ({ organizations: [{ id: "org-1", name: "ACME GmbH" }] }),
}));

vi.mock("vue-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import SelectOrganization from "./SelectOrganization.vue";

const RouterLinkStub = defineComponent({
  name: "RouterLink",
  props: ["to"],
  template: `<a :href="to"><slot /></a>`,
});

const i18n = createI18n({
  locale: "en-US",
  legacy: false,
  messages: { "en-US": enUS },
});

const CREATE_LINK = 'a[href="/organizations/create?hideInvitations=true"]';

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

function instanceSettings(settings: {
  organizationCreationEnabled: boolean;
  organizationCreationRequiresVerifiedEmail: boolean;
}) {
  mocks.getPublic.mockResolvedValue({
    data: { signupEnabled: true, legalLinks: {}, ...settings },
  });
}

describe("SelectOrganization — link to create an organization", () => {
  let wrapper: VueWrapper;

  async function mountSelector(options: { emailVerified: boolean }) {
    const userStore = useUserStore();
    userStore.user.role = UserRoleDto.USER;
    userStore.setMe(userDto(options.emailVerified));
    wrapper = mount(SelectOrganization, {
      global: {
        plugins: [i18n],
        stubs: { RouterLink: RouterLinkStub, Select: true },
      },
    });
    await flushPromises();
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
  });

  afterEach(() => {
    wrapper?.unmount();
  });

  it("is offered to a user who may create organizations", async () => {
    instanceSettings({
      organizationCreationEnabled: true,
      organizationCreationRequiresVerifiedEmail: false,
    });

    const selector = await mountSelector({ emailVerified: true });

    expect(selector.find(CREATE_LINK).exists()).toBe(true);
  });

  it("is still offered to a user who has to verify their email first, so they find out how", async () => {
    instanceSettings({
      organizationCreationEnabled: true,
      organizationCreationRequiresVerifiedEmail: true,
    });

    const selector = await mountSelector({ emailVerified: false });

    expect(selector.find(CREATE_LINK).exists()).toBe(true);
  });

  it("is hidden while creating organizations is disabled", async () => {
    instanceSettings({
      organizationCreationEnabled: false,
      organizationCreationRequiresVerifiedEmail: true,
    });

    const selector = await mountSelector({ emailVerified: true });

    expect(selector.find(CREATE_LINK).exists()).toBe(false);
  });
});
