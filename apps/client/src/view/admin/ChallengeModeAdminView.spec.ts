import type { AccessCodeDto, ChallengeSummaryDto, IssuedAccessCodeDto } from "@open-dpp/dto";
import type { VueWrapper } from "@vue/test-utils";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter } from "vue-router";
import enUS from "../../translations/en-US.json";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  getChallenges: vi.fn(),
  getAccessCodes: vi.fn(),
  issueAccessCode: vi.fn(),
  deleteAccessCode: vi.fn(),
  confirm: vi.fn(),
  copyToClipboard: vi.fn(),
}));

vi.mock("../../lib/api-client.ts", () => ({
  default: {
    dpp: {
      instanceSettings: { get: mocks.getSettings },
      challengeMode: {
        getChallenges: mocks.getChallenges,
        getAccessCodes: mocks.getAccessCodes,
        issueAccessCode: mocks.issueAccessCode,
        deleteAccessCode: mocks.deleteAccessCode,
      },
    },
  },
}));
vi.mock("primevue/useconfirm", () => ({ useConfirm: () => ({ require: mocks.confirm }) }));
vi.mock("../../composables/copy-to-clipboard.ts", () => ({
  useCopyToClipboard: () => ({ copyToClipboard: mocks.copyToClipboard }),
}));

import ChallengeModeAdminView from "./ChallengeModeAdminView.vue";

const ORIGIN = window.location.origin;

const CHALLENGES: ChallengeSummaryDto[] = [
  { id: "onboarding", title: { en: "Getting started", de: "Der Einstieg" } },
  { id: "first-passport", title: { en: "Your first passport", de: "Ihr erster Produktpass" } },
];

function accessCode(overrides: Partial<AccessCodeDto> = {}): AccessCodeDto {
  return {
    id: "code-1",
    challengeId: "first-passport",
    hint: "K7MQ",
    issuedAt: "2027-03-01T09:00:00.000Z",
    issuedByName: "Mara L.",
    expiresAt: "2027-03-08T09:00:00.000Z",
    state: "unused",
    usedAt: null,
    challengeSession: null,
    ...overrides,
  };
}

// Renders its content in place instead of teleporting it, so the test can read it.
const DialogStub = defineComponent({
  name: "Dialog",
  props: ["visible", "header"],
  emits: ["update:visible"],
  template: `<div v-if="visible" role="dialog" :aria-label="header">
    <slot /><slot name="footer" />
  </div>`,
});

describe("ChallengeModeAdminView", () => {
  let wrapper: VueWrapper;

  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.getSettings.mockResolvedValue({ data: { challengeModeEnabled: { value: true } } });
    mocks.getChallenges.mockResolvedValue({ data: CHALLENGES });
    mocks.getAccessCodes.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.clearAllMocks();
  });

  async function openPage() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/admin/challenge-mode", component: ChallengeModeAdminView },
        { path: "/admin/settings", name: "AdminSettingsView", component: { template: "<div />" } },
      ],
    });
    await router.push("/admin/challenge-mode");
    wrapper = mount(ChallengeModeAdminView, {
      global: {
        plugins: [
          router,
          PrimeVue,
          createI18n({ legacy: false, locale: "en-US", messages: { "en-US": enUS } }),
        ],
        stubs: { Dialog: DialogStub },
      },
    });
    await flushPromises();
  }

  function linkRow(challengeId: string) {
    return wrapper.get(`[data-testid="challenge-link-${challengeId}"]`);
  }

  function codeRows() {
    return wrapper.findAll('[data-testid="access-code-row"]');
  }

  it("shows the title and each Challenge's link, ready to copy", async () => {
    await openPage();

    expect(wrapper.get("h1").text()).toBe("Challenge Mode");
    expect(wrapper.text()).toContain("Challenge links");
    expect(linkRow("first-passport").text()).toContain("Your first passport");
    expect(linkRow("first-passport").text()).toContain(`${ORIGIN}/challenge/first-passport`);

    await linkRow("onboarding").get('[data-testid="copy-challenge-link"]').trigger("click");

    expect(mocks.copyToClipboard).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/challenge/onboarding`);
  });

  it("issues a code for one Challenge and shows it once, with that Challenge's link", async () => {
    const issued: IssuedAccessCodeDto = { ...accessCode({ id: "code-9" }), code: "K7MQ-4XRT" };
    mocks.issueAccessCode.mockResolvedValue({ data: issued });
    await openPage();
    mocks.getAccessCodes.mockResolvedValue({ data: [accessCode({ id: "code-9" })] });

    await linkRow("first-passport").get('[data-testid="issue-access-code"]').trigger("click");
    await flushPromises();

    expect(mocks.issueAccessCode).toHaveBeenCalledExactlyOnceWith({
      challengeId: "first-passport",
    });
    const dialog = wrapper.get('[role="dialog"]');
    expect(dialog.attributes("aria-label")).toBe("Access code issued");
    expect(dialog.text()).toContain("K7MQ-4XRT");
    expect(dialog.text()).toContain(
      "This code is shown only now. It works for one start of “Your first passport” until",
    );
    expect(dialog.text()).toContain(`${ORIGIN}/challenge/first-passport`);
    expect(codeRows()).toHaveLength(1);

    await dialog.get('[data-testid="copy-issued-code"]').trigger("click");
    expect(mocks.copyToClipboard).toHaveBeenCalledWith("K7MQ-4XRT");

    await dialog.get('[data-testid="close-issued-code"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("K7MQ-4XRT");
  });

  it("lists every code by its first four characters, Challenge, issuer, date and state", async () => {
    mocks.getAccessCodes.mockResolvedValue({
      data: [
        accessCode({ id: "code-2", hint: "P3ZD", challengeId: "onboarding", state: "expired" }),
        accessCode({ id: "code-1", issuedByName: null }),
      ],
    });
    await openPage();

    expect(wrapper.text()).toContain("Code");
    expect(wrapper.text()).toContain("Issued by");
    expect(wrapper.text()).toContain("State");
    const [expired, unused] = codeRows();
    expect(expired.text()).toContain("P3ZD-····");
    expect(expired.text()).toContain("Getting started");
    expect(expired.text()).toContain("Mara L. · ");
    expect(expired.text()).toContain("Expired");
    expect(unused.text()).toContain("K7MQ-····");
    expect(unused.text()).toContain("Your first passport");
    expect(unused.text()).toContain("– · ");
    expect(unused.text()).toMatch(/Unused · expires \S+/);
  });

  it("shows a code that started a Challenge Session as used, without delete", async () => {
    mocks.getAccessCodes.mockResolvedValue({
      data: [accessCode({ state: "used", usedAt: "2027-03-02T09:00:00.000Z" })],
    });
    await openPage();

    const [used] = codeRows();
    expect(used.text()).toContain("Used");
    expect(used.text()).not.toContain("Unused");
    expect(used.find('[data-testid="delete-access-code"]').exists()).toBe(false);
  });

  it("shows a withdrawn session's code as used · withdrawn and a deleted Replay's as used · deleted", async () => {
    const used = { state: "used", usedAt: "2027-03-02T09:00:00.000Z" } as const;
    mocks.getAccessCodes.mockResolvedValue({
      data: [
        accessCode({
          ...used,
          id: "code-1",
          challengeSession: {
            id: "session-1",
            replayDeletion: { at: "2027-03-02T10:00:00.000Z", by: "participant" },
          },
        }),
        accessCode({
          ...used,
          id: "code-2",
          challengeSession: {
            id: "session-2",
            replayDeletion: { at: "2027-03-03T10:00:00.000Z", by: "admin" },
          },
        }),
        accessCode({
          ...used,
          id: "code-3",
          challengeSession: { id: "session-3", replayDeletion: null },
        }),
      ],
    });
    await openPage();

    expect(codeRows().map((row) => row.find(".p-tag").text())).toEqual([
      "Used · withdrawn",
      "Used · deleted",
      "Used",
    ]);
  });

  it("says that no Replays exist yet when no code was issued", async () => {
    await openPage();

    expect(wrapper.text()).toContain(
      "No Replays yet. Issue an access code and run a session first.",
    );
  });

  it("points to Settings and issues nothing while Challenge Mode is off", async () => {
    mocks.getSettings.mockResolvedValue({ data: { challengeModeEnabled: { value: false } } });
    mocks.getAccessCodes.mockResolvedValue({ data: [accessCode()] });
    await openPage();

    expect(wrapper.text()).toContain(
      "Challenge Mode is off. Access codes can be issued and used only while it is on.",
    );
    expect(wrapper.get('[data-testid="challenge-mode-settings-link"]').attributes("href")).toBe(
      "/admin/settings",
    );
    for (const id of ["onboarding", "first-passport"]) {
      const button = linkRow(id).get('[data-testid="issue-access-code"]');
      expect(button.attributes("disabled")).toBeDefined();
    }
    expect(codeRows()).toHaveLength(1);
  });

  it("says nothing about the switch until the settings have arrived", async () => {
    mocks.getSettings.mockReturnValue(new Promise(() => {}));
    await openPage();

    expect(wrapper.find('[data-testid="challenge-mode-settings-link"]').exists()).toBe(false);
  });

  it("does not claim the mode is off when the settings could not be loaded", async () => {
    mocks.getSettings.mockRejectedValue(new Error("offline"));
    await openPage();

    expect(wrapper.find('[data-testid="challenge-mode-settings-link"]').exists()).toBe(false);
    const button = linkRow("first-passport").get('[data-testid="issue-access-code"]');
    expect(button.attributes("disabled")).toBeDefined();
  });

  it("deletes an unused code after one confirmation", async () => {
    mocks.getAccessCodes.mockResolvedValue({ data: [accessCode()] });
    mocks.deleteAccessCode.mockResolvedValue({});
    await openPage();
    mocks.getAccessCodes.mockResolvedValue({ data: [] });

    await codeRows()[0].get('[data-testid="delete-access-code"]').trigger("click");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    const [{ header, message, accept }] = mocks.confirm.mock.calls[0];
    expect(header).toBe("Delete access code K7MQ-····?");
    expect(message).toBe("It can no longer be used.");
    expect(mocks.deleteAccessCode).not.toHaveBeenCalled();

    await accept();
    await flushPromises();

    expect(mocks.deleteAccessCode).toHaveBeenCalledExactlyOnceWith("code-1");
    expect(codeRows()).toHaveLength(0);
  });

  it("offers no delete for an expired code", async () => {
    mocks.getAccessCodes.mockResolvedValue({ data: [accessCode({ state: "expired" })] });
    await openPage();

    expect(codeRows()[0].find('[data-testid="delete-access-code"]').exists()).toBe(false);
  });
});
