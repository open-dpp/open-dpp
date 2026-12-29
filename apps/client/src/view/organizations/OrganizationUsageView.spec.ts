import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

const { getPolicies, getPublic } = vi.hoisted(() => ({
  getPolicies: vi.fn(),
  getPublic: vi.fn(),
}));

vi.mock("../../lib/api-client.ts", () => ({
  default: {
    dpp: {
      policies: { get: getPolicies },
      instanceSettings: { getPublic },
    },
  },
}));

vi.mock("../../stores/index.ts", () => ({
  useIndexStore: () => ({ selectedOrganization: "org-1" }),
}));

const ButtonStub = defineComponent({
  name: "Button",
  props: ["label", "href"],
  template: `<a :href="href">{{ label }}</a>`,
});

const PassthroughStub = (name: string) =>
  defineComponent({
    name,
    setup:
      (_p, { slots }) =>
      () =>
        h("div", slots.default?.()),
  });

const PolicyRuleStub = defineComponent({
  name: "PolicyRule",
  props: ["policyKey", "usage", "limit", "resetDate"],
  template: "<div />",
});

const i18n = createI18n({
  locale: "en",
  legacy: false,
  messages: {
    en: {
      organizations: { usage: { title: "Usage quotas", manage: "Manage usage" } },
    },
  },
});

import OrganizationUsageView from "./OrganizationUsageView.vue";

function mountView() {
  return mount(OrganizationUsageView, {
    global: {
      plugins: [i18n],
      stubs: {
        Button: ButtonStub,
        PolicyRule: PolicyRuleStub,
        ContentViewWrapper: PassthroughStub("ContentViewWrapper"),
      },
    },
  });
}

describe("OrganizationUsageView — policies", () => {
  it("hands usage, limit and renewal date of every policy to its row", async () => {
    setActivePinia(createPinia());
    getPublic.mockResolvedValue({ data: { signupEnabled: true } });
    const passports = { used: 4, limit: 100, resetDate: "2027-01-01" };
    getPolicies.mockResolvedValue({
      data: { PASSPORT_CREATE_LIMIT: passports, MEDIA_STORAGE_LIMIT: { used: 1, limit: 5 } },
    });

    const wrapper = mountView();
    await flushPromises();

    const rows = wrapper.findAllComponents({ name: "PolicyRule" });
    expect(rows.map((row) => row.props())).toEqual([
      { policyKey: "PASSPORT_CREATE_LIMIT", usage: 4, limit: 100, resetDate: passports.resetDate },
      { policyKey: "MEDIA_STORAGE_LIMIT", usage: 1, limit: 5, resetDate: undefined },
    ]);
  });
});

describe("OrganizationUsageView — usage management link", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    getPolicies.mockResolvedValue({ data: {} });
  });

  it("shows a link to the usage management URL when it is configured", async () => {
    getPublic.mockResolvedValue({
      data: { signupEnabled: true, usageManagementUrl: "https://billing.example.com" },
    });

    const wrapper = mountView();
    await flushPromises();

    const link = wrapper.find('[data-testid="usage-management-link"]');
    expect(link.exists()).toBe(true);
    expect(link.attributes("href")).toBe("https://billing.example.com");
    expect(link.attributes("target")).toBe("_blank");
    expect(link.text()).toBe("Manage usage");
  });

  it("replaces the {organizationId} placeholder with the selected organization", async () => {
    getPublic.mockResolvedValue({
      data: {
        signupEnabled: true,
        usageManagementUrl: "https://billing.example.com/organizations/{organizationId}/usage",
      },
    });

    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-testid="usage-management-link"]').attributes("href")).toBe(
      "https://billing.example.com/organizations/org-1/usage",
    );
  });

  it("hides the link when no usage management URL is configured", async () => {
    getPublic.mockResolvedValue({ data: { signupEnabled: true } });

    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[data-testid="usage-management-link"]').exists()).toBe(false);
  });
});
