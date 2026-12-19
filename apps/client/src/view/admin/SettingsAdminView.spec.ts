import type { BooleanSettingsResponseDto, InstanceSettingsDto } from "@open-dpp/dto";
import type { DOMWrapper, VueWrapper } from "@vue/test-utils";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import InstanceSettingTextInput from "../../components/admin/InstanceSettingTextInput.vue";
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
    challengeModeEnabled: { value: false },
    challengeRecordingController: { value: null },
    challengePrivacyNoticeUrl: { value: null },
    challengeReplayRetentionDays: { value: 90 },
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
        stubs: {
          Card: CardStub,
          ToggleSwitch: ToggleSwitchStub,
          InstanceSettingUrlInput: true,
          InstanceSettingTextInput: true,
        },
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

describe("SettingsAdminView — Challenge Mode", () => {
  const SWITCH_TITLE = "Challenge Mode enabled";
  const CONTROLLER_TITLE = "Who records";
  const NOTICE_TITLE = "Privacy notice for recordings";
  const DAYS_TITLE = "Keep recordings for (days)";
  const NOT_A_LINK = "Must be a valid http(s) URL.";
  const NOT_WHOLE_DAYS = "Must be a whole number of days from 1 to 365.";
  const NORDWERK = "Nordwerk GmbH, Hauptstr. 1, 01067 Dresden, privacy@nordwerk.example";

  const InputTextStub = defineComponent({
    name: "InputText",
    props: ["modelValue", "disabled", "invalid"],
    emits: ["update:modelValue"],
    template: `<input
      type="text"
      :value="modelValue"
      :disabled="disabled"
      :aria-invalid="invalid"
      @input="$emit('update:modelValue', $event.target.value)"
    />`,
  });

  let wrapper: VueWrapper;

  function withChallengeMode(changes: Partial<InstanceSettingsDto>): InstanceSettingsDto {
    return { ...settingsDto({ value: false }), ...changes };
  }

  async function openSettings(changes: Partial<InstanceSettingsDto> = {}) {
    mocks.get.mockResolvedValue({ data: withChallengeMode(changes) });
    wrapper = mount(SettingsAdminView, {
      global: {
        plugins: [i18n],
        components: { InstanceSettingToogle, InstanceSettingTextInput },
        stubs: {
          Card: CardStub,
          ToggleSwitch: ToggleSwitchStub,
          InputText: InputTextStub,
          InstanceSettingUrlInput: true,
        },
      },
    });
    await flushPromises();
  }

  function settingTitled(title: string): DOMWrapper<Element> {
    const setting = wrapper
      .findAll('[data-testid="setting"]')
      .find((candidate) => candidate.find(".font-medium").text() === title);
    if (!setting) {
      throw new Error(`No setting titled "${title}"`);
    }
    return setting;
  }

  function fieldOf(title: string) {
    return settingTitled(title).get<HTMLInputElement>('input[type="text"]');
  }

  async function enter(title: string, value: string) {
    await fieldOf(title).setValue(value);
    await fieldOf(title).trigger("blur");
    await flushPromises();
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

  it("shows Challenge Mode off, not set up for recording, with recordings kept 90 days", async () => {
    await openSettings();

    expect(wrapper.text()).toContain("Challenge Mode");
    expect(
      settingTitled(SWITCH_TITLE).get<HTMLInputElement>('input[role="switch"]').element.checked,
    ).toBe(false);
    expect(fieldOf(CONTROLLER_TITLE).element.value).toBe("");
    expect(fieldOf(NOTICE_TITLE).element.value).toBe("");
    expect(fieldOf(DAYS_TITLE).element.value).toBe("90");
  });

  it("stores only the switch when the admin turns Challenge Mode on", async () => {
    await openSettings();
    mocks.update.mockResolvedValue({
      data: withChallengeMode({ challengeModeEnabled: { value: true } }),
    });

    await settingTitled(SWITCH_TITLE).get('input[role="switch"]').setValue(true);
    await flushPromises();

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ challengeModeEnabled: true });
  });

  it("stores who records when the admin leaves the field, without surrounding spaces", async () => {
    await openSettings();
    mocks.update.mockResolvedValue({
      data: withChallengeMode({ challengeRecordingController: { value: NORDWERK } }),
    });

    await enter(CONTROLLER_TITLE, `  ${NORDWERK} `);

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
      challengeRecordingController: NORDWERK,
    });
    expect(fieldOf(CONTROLLER_TITLE).element.value).toBe(NORDWERK);
    expect(shownNotifications()).toEqual(["Settings saved successfully"]);
  });

  it("clears who records when the admin empties the field", async () => {
    await openSettings({ challengeRecordingController: { value: NORDWERK } });
    mocks.update.mockResolvedValue({ data: withChallengeMode({}) });

    await enter(CONTROLLER_TITLE, "");

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ challengeRecordingController: null });
  });

  it("stores nothing when the admin leaves a field unchanged", async () => {
    await openSettings({ challengeRecordingController: { value: NORDWERK } });

    await enter(CONTROLLER_TITLE, NORDWERK);

    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("stores the privacy notice link the admin enters", async () => {
    const notice = "https://nordwerk.example/datenschutz/interviews";
    await openSettings();
    mocks.update.mockResolvedValue({
      data: withChallengeMode({ challengePrivacyNoticeUrl: { value: notice } }),
    });

    await enter(NOTICE_TITLE, notice);

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ challengePrivacyNoticeUrl: notice });
  });

  it("does not store a privacy notice that is not an http(s) link, and says why", async () => {
    await openSettings();

    await enter(NOTICE_TITLE, "nordwerk.example/datenschutz");

    expect(mocks.update).not.toHaveBeenCalled();
    expect(settingTitled(NOTICE_TITLE).text()).toContain(NOT_A_LINK);
  });

  it("stores the number of days the admin enters", async () => {
    await openSettings();
    mocks.update.mockResolvedValue({
      data: withChallengeMode({ challengeReplayRetentionDays: { value: 30 } }),
    });

    await fieldOf(DAYS_TITLE).setValue("30");
    await fieldOf(DAYS_TITLE).trigger("keyup.enter");
    await flushPromises();

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ challengeReplayRetentionDays: 30 });
  });

  it.each(["0", "366", "1.5", "ninety", ""])(
    "does not store %p days, and says why",
    async (value: string) => {
      await openSettings();

      await enter(DAYS_TITLE, value);

      expect(mocks.update).not.toHaveBeenCalled();
      expect(settingTitled(DAYS_TITLE).text()).toContain(NOT_WHOLE_DAYS);
    },
  );

  it("puts the stored value back and reports the error when a field cannot be stored", async () => {
    await openSettings({ challengeRecordingController: { value: "Stored GmbH" } });
    mocks.update.mockRejectedValue(new Error("network down"));

    await enter(CONTROLLER_TITLE, NORDWERK);

    expect(fieldOf(CONTROLLER_TITLE).element.value).toBe("Stored GmbH");
    expect(shownNotifications()).toEqual(["Error saving settings"]);
  });

  it("locks every Challenge Mode setting that an environment variable sets", async () => {
    await openSettings({
      challengeModeEnabled: { value: true, locked: true },
      challengeRecordingController: { value: NORDWERK, locked: true },
      challengePrivacyNoticeUrl: { value: "https://nordwerk.example/p", locked: true },
      challengeReplayRetentionDays: { value: 30, locked: true },
    });

    expect(
      settingTitled(SWITCH_TITLE).get<HTMLInputElement>('input[role="switch"]').element.disabled,
    ).toBe(true);
    for (const title of [CONTROLLER_TITLE, NOTICE_TITLE, DAYS_TITLE]) {
      expect(fieldOf(title).element.disabled).toBe(true);
    }
    for (const title of [SWITCH_TITLE, CONTROLLER_TITLE, NOTICE_TITLE, DAYS_TITLE]) {
      expect(settingTitled(title).text()).toContain(LOCKED_BY_ENV);
    }
  });
});
