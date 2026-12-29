import {
  type CustomDomainSettingsDto,
  CustomDomainStatus,
  type CustomDomainStatusType,
  MemberRoleDto,
  type MemberRoleDtoType,
} from "@open-dpp/dto";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import { useUserStore } from "../../stores/user.ts";
import enUS from "../../translations/en-US.json";
import CustomDomainSettings from "./CustomDomainSettings.vue";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
  check: vi.fn(),
  copyToClipboard: vi.fn(),
}));

vi.mock("../../lib/api-client.ts", () => ({
  default: {
    dpp: {
      customDomain: { get: mocks.get, set: mocks.set, remove: mocks.remove, check: mocks.check },
    },
  },
}));

vi.mock("../../composables/copy-to-clipboard.ts", () => ({
  useCopyToClipboard: () => ({ copyToClipboard: mocks.copyToClipboard }),
}));

const HOSTNAME = "passports.example.com";
const NEW_HOSTNAME = "dpp.example.com";

function settingsWith(
  status: CustomDomainStatusType | null,
  {
    hostname = HOSTNAME,
    ...overrides
  }: Partial<CustomDomainSettingsDto> & { hostname?: string } = {},
): CustomDomainSettingsDto {
  return {
    enabled: true,
    targetHostname: "cloud.example.com",
    customDomain: status && { hostname, status, publishedLinkCount: 3 },
    checks: null,
    ...overrides,
  };
}

const i18n = createI18n({ legacy: false, locale: "en", messages: { en: enUS } });

async function mountSettings(memberRole: MemberRoleDtoType = MemberRoleDto.OWNER) {
  useUserStore().memberRole = memberRole;
  const wrapper = mount(CustomDomainSettings, {
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { teleport: true, transition: true },
    },
  });
  await flushPromises();
  return wrapper;
}

type Wrapper = Awaited<ReturnType<typeof mountSettings>>;

const byTestId = (wrapper: Wrapper, id: string) => wrapper.find(`[data-testid="${id}"]`);

function stepStates(wrapper: Wrapper) {
  return ["dns", "https", "active"].map((key) =>
    byTestId(wrapper, `custom-domain-step-${key}`).attributes("data-state"),
  );
}

describe("CustomDomainSettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
  });

  function givenDomain(settings: CustomDomainSettingsDto) {
    mocks.get.mockResolvedValue({ data: settings });
    mocks.check.mockResolvedValue({ data: settings });
  }

  it("shows nothing when the instance has custom domains turned off", async () => {
    givenDomain(settingsWith(null, { enabled: false }));

    const wrapper = await mountSettings();

    expect(byTestId(wrapper, "custom-domain-settings").exists()).toBe(false);
  });

  describe("without a domain", () => {
    beforeEach(() => givenDomain(settingsWith(null)));

    it("adds the entered subdomain and shows the DNS entry to create", async () => {
      const added = settingsWith(CustomDomainStatus.PENDING_DNS);
      mocks.set.mockResolvedValue({ data: added });
      mocks.check.mockResolvedValue({ data: added });
      const wrapper = await mountSettings();

      await byTestId(wrapper, "custom-domain-hostname").setValue("Passports.Example.com");
      await wrapper.find("form").trigger("submit");
      await flushPromises();

      expect(mocks.set).toHaveBeenCalledExactlyOnceWith({ hostname: HOSTNAME, replaces: null });
      expect(byTestId(wrapper, "custom-domain-current").text()).toBe(HOSTNAME);
      expect(wrapper.find("dl").text()).toContain("CNAME");
      expect(wrapper.find("dl").text()).toContain("cloud.example.com");
    });

    it("starts with an empty form again once an added domain was removed", async () => {
      const added = settingsWith(CustomDomainStatus.PENDING_DNS);
      mocks.set.mockResolvedValue({ data: added });
      mocks.check.mockResolvedValue({ data: added });
      mocks.remove.mockResolvedValue({ data: undefined });
      const wrapper = await mountSettings();

      await byTestId(wrapper, "custom-domain-hostname").setValue(HOSTNAME);
      await wrapper.find("form").trigger("submit");
      await flushPromises();
      await byTestId(wrapper, "custom-domain-remove").trigger("click");
      await byTestId(wrapper, "custom-domain-confirmation").setValue(HOSTNAME);
      await wrapper.find("form").trigger("submit");
      await flushPromises();

      expect(byTestId(wrapper, "custom-domain-add").attributes("disabled")).toBeDefined();
      await wrapper.find("form").trigger("submit");
      expect(mocks.set).toHaveBeenCalledOnce();
    });

    it.each(["example.com", "https://passports.example.com", "passports.example.com/p"])(
      "does not accept %s",
      async (hostname) => {
        const wrapper = await mountSettings();

        await byTestId(wrapper, "custom-domain-hostname").setValue(hostname);
        await wrapper.find("form").trigger("submit");

        expect(byTestId(wrapper, "custom-domain-add").attributes("disabled")).toBeDefined();
        expect(mocks.set).not.toHaveBeenCalled();
      },
    );

    it("tells why the domain could not be added", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      mocks.set.mockRejectedValue(new Error("offline"));
      const wrapper = await mountSettings();

      await byTestId(wrapper, "custom-domain-hostname").setValue(HOSTNAME);
      await wrapper.find("form").trigger("submit");
      await flushPromises();

      expect(wrapper.find('[role="alert"]').text()).toContain("could not be saved");
    });

    it("offers a member no form", async () => {
      const wrapper = await mountSettings(MemberRoleDto.MEMBER);

      expect(wrapper.find("form").exists()).toBe(false);
      expect(wrapper.text()).toContain("Only organization admins");
    });
  });

  describe("with a domain", () => {
    it("shows how far it is and where it points to", async () => {
      givenDomain(
        settingsWith(CustomDomainStatus.PENDING_DNS, {
          checks: { dnsPassed: false, dnsRecords: ["other.example.net"], httpsPassed: false },
        }),
      );

      const wrapper = await mountSettings();

      expect(stepStates(wrapper)).toEqual(["open", "open", "open"]);
      expect(byTestId(wrapper, "custom-domain-dns-records").text()).toContain("other.example.net");
      expect(byTestId(wrapper, "custom-domain-problem").exists()).toBe(false);
      expect(wrapper.emitted("update:activeHostname")).toBeUndefined();
    });

    it("tells the settings which domain is active", async () => {
      givenDomain(settingsWith(CustomDomainStatus.ACTIVE));

      const wrapper = await mountSettings();

      expect(stepStates(wrapper)).toEqual(["done", "done", "done"]);
      expect(wrapper.emitted("update:activeHostname")).toEqual([[HOSTNAME]]);
    });

    it("warns when an active domain does not work any more", async () => {
      givenDomain(
        settingsWith(CustomDomainStatus.ACTIVE, {
          checks: { dnsPassed: true, dnsRecords: ["cloud.example.com"], httpsPassed: false },
        }),
      );

      const wrapper = await mountSettings();

      expect(stepStates(wrapper)).toEqual(["done", "problem", "done"]);
      expect(byTestId(wrapper, "custom-domain-problem").exists()).toBe(true);
    });

    it("checks again on request", async () => {
      givenDomain(settingsWith(CustomDomainStatus.ACTIVE));
      const wrapper = await mountSettings();

      await byTestId(wrapper, "custom-domain-check").trigger("click");

      expect(mocks.check).toHaveBeenCalledTimes(2);
    });

    it("lets a member check but not change it", async () => {
      givenDomain(settingsWith(CustomDomainStatus.ACTIVE));
      const wrapper = await mountSettings(MemberRoleDto.MEMBER);

      expect(byTestId(wrapper, "custom-domain-check").exists()).toBe(true);
      expect(byTestId(wrapper, "custom-domain-change").exists()).toBe(false);
      expect(byTestId(wrapper, "custom-domain-remove").exists()).toBe(false);
    });

    it("removes it only after its name was typed", async () => {
      givenDomain(settingsWith(CustomDomainStatus.ACTIVE));
      mocks.remove.mockResolvedValue({ data: undefined });
      const wrapper = await mountSettings();

      await byTestId(wrapper, "custom-domain-remove").trigger("click");
      expect(byTestId(wrapper, "custom-domain-link-count").text()).toContain("3 published links");
      await wrapper.find("form").trigger("submit");
      expect(mocks.remove).not.toHaveBeenCalled();

      await byTestId(wrapper, "custom-domain-confirmation").setValue(HOSTNAME);
      await wrapper.find("form").trigger("submit");
      await flushPromises();

      expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(HOSTNAME);
      expect(byTestId(wrapper, "custom-domain-current").exists()).toBe(false);
      expect(wrapper.emitted("update:activeHostname")).toEqual([[HOSTNAME], [null]]);
    });

    it("asks again when another domain took its place in the meantime", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      givenDomain(settingsWith(CustomDomainStatus.ACTIVE));
      mocks.remove.mockRejectedValue(new Error("409"));
      const wrapper = await mountSettings();
      givenDomain(settingsWith(CustomDomainStatus.ACTIVE, { hostname: NEW_HOSTNAME }));

      await byTestId(wrapper, "custom-domain-remove").trigger("click");
      await byTestId(wrapper, "custom-domain-confirmation").setValue(HOSTNAME);
      await wrapper.find("form").trigger("submit");
      await flushPromises();

      expect(byTestId(wrapper, "custom-domain-current").text()).toBe(NEW_HOSTNAME);
      expect(byTestId(wrapper, "custom-domain-confirmation").exists()).toBe(false);
    });

    it("changes it to another subdomain after its name was typed", async () => {
      givenDomain(settingsWith(CustomDomainStatus.ACTIVE));
      const changed = settingsWith(CustomDomainStatus.PENDING_DNS, { hostname: NEW_HOSTNAME });
      mocks.set.mockResolvedValue({ data: changed });
      const wrapper = await mountSettings();
      mocks.check.mockResolvedValue({ data: changed });

      await byTestId(wrapper, "custom-domain-change").trigger("click");
      await byTestId(wrapper, "custom-domain-confirmation").setValue(HOSTNAME);
      await wrapper.find("form").trigger("submit");
      expect(mocks.set).not.toHaveBeenCalled();

      await byTestId(wrapper, "custom-domain-hostname").setValue(NEW_HOSTNAME);
      await wrapper.find("form").trigger("submit");
      await flushPromises();

      expect(mocks.set).toHaveBeenCalledExactlyOnceWith({
        hostname: NEW_HOSTNAME,
        replaces: HOSTNAME,
      });
      expect(byTestId(wrapper, "custom-domain-current").text()).toBe(NEW_HOSTNAME);
      expect(byTestId(wrapper, "custom-domain-confirmation").exists()).toBe(false);
    });
  });
});
