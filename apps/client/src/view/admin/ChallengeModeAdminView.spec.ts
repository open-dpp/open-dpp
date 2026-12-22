import type { AccessCodeDto, ChallengeSummaryDto, IssuedAccessCodeDto } from "@open-dpp/dto";
import type { VueWrapper } from "@vue/test-utils";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { listedSession, usedAccessCode } from "../../lib/listed-challenge-session.test-helpers.ts";
import enUS from "../../translations/en-US.json";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  getChallenges: vi.fn(),
  getAccessCodes: vi.fn(),
  issueAccessCode: vi.fn(),
  deleteAccessCode: vi.fn(),
  deleteReplay: vi.fn(),
  getReplay: vi.fn(),
  getReplaySegmentEvents: vi.fn(),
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
        deleteReplay: mocks.deleteReplay,
        getReplay: mocks.getReplay,
        getReplaySegmentEvents: mocks.getReplaySegmentEvents,
      },
    },
  },
}));
vi.mock("primevue/useconfirm", () => ({ useConfirm: () => ({ require: mocks.confirm }) }));
vi.mock("../../composables/copy-to-clipboard.ts", () => ({
  useCopyToClipboard: () => ({ copyToClipboard: mocks.copyToClipboard }),
}));
vi.mock("@rrweb/replay", () => ({
  Replayer: class {
    play = vi.fn();
    pause = vi.fn();
    setConfig = vi.fn();
    destroy = vi.fn();
  },
}));
vi.mock("@rrweb/replay/dist/style.css", () => ({}));

import { stubMatchMedia } from "../../components/admin/challenge-mode/replay-view.test-helpers.ts";
import ChallengeModeAdminView from "./ChallengeModeAdminView.vue";

stubMatchMedia();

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
    <slot name="header" /><slot /><slot name="footer" />
  </div>`,
});

describe("ChallengeModeAdminView", () => {
  let wrapper: VueWrapper;

  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.getSettings.mockResolvedValue({ data: { challengeModeEnabled: { value: true } } });
    mocks.getChallenges.mockResolvedValue({ data: CHALLENGES });
    mocks.getAccessCodes.mockResolvedValue({ data: [] });
    mocks.getReplay.mockResolvedValue({ data: { segments: [], cutOff: null } });
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.clearAllMocks();
  });

  let router: Router;

  async function openPage(path = "/admin/challenge-mode") {
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: "/admin/challenge-mode",
          name: "AdminChallengeModeView",
          component: ChallengeModeAdminView,
        },
        { path: "/admin/settings", name: "AdminSettingsView", component: { template: "<div />" } },
      ],
    });
    await router.push(path);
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
    const deletion = (by: "participant" | "admin") => ({
      participantName: null,
      replayDeletion: { at: "2027-03-02T10:00:00.000Z", by },
      tasks: [],
    });
    mocks.getAccessCodes.mockResolvedValue({
      data: [
        usedAccessCode(listedSession({ id: "session-1", ...deletion("participant") })),
        usedAccessCode(listedSession({ id: "session-2", ...deletion("admin") })),
        usedAccessCode(listedSession({ id: "session-3" })),
      ],
    });
    await openPage();

    expect(codeRows().map((row) => row.find(".p-tag").text())).toEqual([
      "Used · withdrawn",
      "Used · deleted",
      "Used",
    ]);
  });

  describe("watching a Replay", () => {
    /** The Watch dialog loads lazily, with rrweb's player. */
    async function replayDialogShown() {
      await vi.waitFor(() =>
        expect(wrapper.find('[role="dialog"] [data-testid="replay-header"]').exists()).toBe(true),
      );
      await flushPromises();
    }

    it("opens at the session's own address and closes back to the page", async () => {
      mocks.getAccessCodes.mockResolvedValue({ data: [usedAccessCode()] });

      await openPage("/admin/challenge-mode?replay=session-1");
      await replayDialogShown();

      expect(wrapper.get('[role="dialog"] [data-testid="replay-header"]').text()).toContain(
        "Aylin",
      );
      expect(mocks.getReplay).toHaveBeenCalledExactlyOnceWith("session-1");

      const replayDialog = wrapper
        .findAllComponents({ name: "Dialog" })
        .find((dialog) => dialog.props("visible"));
      replayDialog?.vm.$emit("update:visible", false);
      await flushPromises();

      expect(router.currentRoute.value.fullPath).toBe("/admin/challenge-mode");
      expect(wrapper.find('[data-testid="replay-header"]').exists()).toBe(false);
    });

    it("leaves an address it cannot show for the page: a running or unknown session", async () => {
      mocks.getAccessCodes.mockResolvedValue({
        data: [usedAccessCode(listedSession({ id: "session-1", end: null }))],
      });

      await openPage("/admin/challenge-mode?replay=session-1");

      expect(router.currentRoute.value.fullPath).toBe("/admin/challenge-mode");
      expect(mocks.getReplay).not.toHaveBeenCalled();
    });

    it("deletes the Replay after one confirmation that names the Participant, then closes", async () => {
      mocks.getAccessCodes.mockResolvedValue({ data: [usedAccessCode()] });
      mocks.deleteReplay.mockResolvedValue({});
      await openPage("/admin/challenge-mode?replay=session-1");
      await replayDialogShown();

      await wrapper.get('[role="dialog"] [data-testid="delete-replay"]').trigger("click");

      expect(mocks.confirm).toHaveBeenCalledTimes(1);
      const [{ header, message, accept }] = mocks.confirm.mock.calls[0];
      expect(header).toBe("Delete this Replay?");
      expect(message).toBe(
        "This deletes the recording, the name “Aylin” and every task outcome of this session at once. It can't be undone.",
      );
      expect(mocks.deleteReplay).not.toHaveBeenCalled();

      await accept();
      await flushPromises();

      expect(mocks.deleteReplay).toHaveBeenCalledExactlyOnceWith("session-1");
      expect(router.currentRoute.value.fullPath).toBe("/admin/challenge-mode");
    });

    it("deletes a Replay from an unfolded row the same way; the row then reads deleted", async () => {
      mocks.getAccessCodes.mockResolvedValue({ data: [usedAccessCode()] });
      mocks.deleteReplay.mockResolvedValue({});
      await openPage();
      mocks.getAccessCodes.mockResolvedValue({
        data: [
          usedAccessCode(
            listedSession({
              participantName: null,
              replayDeletion: { at: "2027-03-02T09:00:00.000Z", by: "admin" },
              tasks: [],
            }),
          ),
        ],
      });

      await codeRows()[0].get('[data-testid="toggle-session"]').trigger("click");
      await wrapper
        .get('[data-testid="session-details"] [data-testid="delete-replay"]')
        .trigger("click");
      await mocks.confirm.mock.calls[0][0].accept();
      await flushPromises();

      expect(mocks.deleteReplay).toHaveBeenCalledExactlyOnceWith("session-1");
      expect(codeRows()[0].get(".p-tag").text()).toBe("Used · deleted");
      expect(wrapper.find('[data-testid="session-details"]').exists()).toBe(false);
    });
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
