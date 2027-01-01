import type { BooleanSettingsResponseDto, InstanceSettingsDto } from "@open-dpp/dto";
import type { DOMWrapper, VueWrapper } from "@vue/test-utils";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import InstanceSettingToogle from "../../components/admin/InstanceSettingToogle.vue";
import { useNotificationStore } from "../../stores/notification.ts";
import enUS from "../../translations/en-US.json";

const mocks = vi.hoisted(() => ({
  toastAdd: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
}));

vi.mock("../../lib/api-client.ts", () => ({
  default: { dpp: { instanceSettings: { get: mocks.get, update: mocks.update } } },
}));
vi.mock("../../auth-client.ts", () => ({ authClient: {} }));
vi.mock("primevue/usetoast", () => ({ useToast: () => ({ add: mocks.toastAdd }) }));

import SettingsAdminView from "./SettingsAdminView.vue";

const CardStub = defineComponent({
  name: "Card",
  template: `<section data-testid="setting"><slot name="content" /></section>`,
});

const ToggleSwitchStub = defineComponent({
  name: "ToggleSwitch",
  props: ["modelValue", "disabled"],
  emits: ["update:modelValue"],
  template: `<input
    type="checkbox"
    role="switch"
    :checked="modelValue"
    :disabled="disabled"
    @change="$emit('update:modelValue', $event.target.checked)"
  />`,
});

const i18n = createI18n({
  locale: "en-US",
  legacy: false,
  messages: { "en-US": enUS },
});

const REQUIREMENT_TITLE = "Verified email required to create organizations";
const LOCKED_BY_ENV =
  "This setting is controlled by an environment variable and cannot be changed here.";

function shownNotifications(): string[] {
  return mocks.toastAdd.mock.calls.map(([{ detail }]) => detail);
}

function settingsDto(requirement: BooleanSettingsResponseDto): InstanceSettingsDto {
  return {
    id: "settings-1",
    signupEnabled: { value: true },
    organizationCreationEnabled: { value: true },
    organizationCreationRequiresVerifiedEmail: requirement,
    permalinkBaseUrl: { value: null },
    mailEnabled: { value: true },
    effectiveFallback: "https://dpp.example.com",
  };
}

describe("SettingsAdminView — verified email requirement for organization creation", () => {
  let wrapper: VueWrapper;

  async function openSettings(requirement: BooleanSettingsResponseDto) {
    mocks.get.mockResolvedValue({ data: settingsDto(requirement) });
    wrapper = mount(SettingsAdminView, {
      global: {
        plugins: [i18n],
        components: { InstanceSettingToogle },
        stubs: { Card: CardStub, ToggleSwitch: ToggleSwitchStub, InstanceSettingUrlInput: true },
      },
    });
    await flushPromises();
  }

  function requirementSetting(): DOMWrapper<Element> {
    const setting = wrapper
      .findAll('[data-testid="setting"]')
      .find((candidate) => candidate.text().includes(REQUIREMENT_TITLE));
    if (!setting) {
      throw new Error(`No setting titled "${REQUIREMENT_TITLE}"`);
    }
    return setting;
  }

  function requirementSwitch() {
    return requirementSetting().get<HTMLInputElement>('input[role="switch"]');
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    useNotificationStore().markToastReady();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    wrapper?.unmount();
  });

  it("shows the admin the stored requirement on a switch they can change", async () => {
    await openSettings({ value: true });

    expect(requirementSwitch().element.checked).toBe(true);
    expect(requirementSwitch().element.disabled).toBe(false);
    expect(requirementSetting().text()).not.toContain(LOCKED_BY_ENV);
  });

  it("stores the requirement when the admin turns it on, and nothing else", async () => {
    await openSettings({ value: false });
    mocks.update.mockResolvedValue({ data: settingsDto({ value: true }) });

    await requirementSwitch().setValue(true);
    await flushPromises();

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
      organizationCreationRequiresVerifiedEmail: true,
    });
    expect(requirementSwitch().element.checked).toBe(true);
  });

  it("locks the switch while an environment variable sets the requirement", async () => {
    await openSettings({ value: true, locked: true });

    expect(requirementSwitch().element.checked).toBe(true);
    expect(requirementSwitch().element.disabled).toBe(true);
    expect(requirementSetting().text()).toContain(LOCKED_BY_ENV);
  });

  it("turns the switch back and reports the error when the requirement cannot be stored", async () => {
    await openSettings({ value: false });
    mocks.update.mockRejectedValue(new Error("network down"));

    await requirementSwitch().setValue(true);
    await flushPromises();

    expect(requirementSwitch().element.checked).toBe(false);
    expect(shownNotifications()).toEqual(["Error saving settings"]);
  });
});
