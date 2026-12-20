import type { VueWrapper } from "@vue/test-utils";
import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import deDE from "../../translations/de-DE.json";
import enUS from "../../translations/en-US.json";

const mocks = vi.hoisted(() => ({
  withdrawWithAccessCode: vi.fn(),
}));

vi.mock("../../lib/api-client.ts", () => ({
  default: {
    dpp: {
      challengeMode: { withdrawWithAccessCode: mocks.withdrawWithAccessCode },
    },
  },
}));

import ChallengeWithdrawView from "./ChallengeWithdrawView.vue";

function httpError(status: number) {
  return new AxiosError("failed", undefined, undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: {} as never,
    data: {},
  });
}

describe("ChallengeWithdrawView", () => {
  let wrapper: VueWrapper;

  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.resetAllMocks();
  });

  async function openPage(locale = "en-US") {
    wrapper = mount(ChallengeWithdrawView, {
      attachTo: document.body,
      global: {
        plugins: [
          PrimeVue,
          createI18n({
            legacy: false,
            locale,
            fallbackLocale: "en",
            messages: { en: enUS, de: deDE },
          }),
        ],
      },
    });
    await flushPromises();
  }

  it("shows the decided texts in English", async () => {
    await openPage();

    expect(wrapper.get("h1").text()).toBe("Delete your recording");
    expect(wrapper.text()).toContain(
      "Type the access code you started the session with. The recording, your name and your answers are deleted at once.",
    );
    expect(wrapper.get('label[for="withdraw-code"]').text()).toBe("Access code");
    expect(wrapper.get('[data-testid="challenge-withdraw"]').text()).toBe("Delete recording");
  });

  const codeField = () => wrapper.get("#withdraw-code");
  const codeError = () => wrapper.find('[data-testid="withdraw-code-error"]');
  const outcome = () => wrapper.find('[data-testid="challenge-withdraw-outcome"]');
  const failure = () => wrapper.find('[data-testid="challenge-withdraw-failure"]');

  async function withdrawWith(typed: string) {
    await codeField().setValue(typed);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
  }

  it("deletes with the code as typed, without a confirmation step, and says so", async () => {
    mocks.withdrawWithAccessCode.mockResolvedValue({ data: undefined });
    await openPage();

    await withdrawWith("k7mq 4xrt");

    expect(mocks.withdrawWithAccessCode).toHaveBeenCalledExactlyOnceWith("K7MQ-4XRT");
    expect(outcome().text()).toBe("Your recording has been deleted.");
    expect(outcome().attributes("role")).toBe("status");
    expect(outcome().find(".p-message-success").exists()).toBe(true);
    expect(document.activeElement).toBe(outcome().element);
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it("says that there is no recording any more when it was withdrawn or deleted before", async () => {
    mocks.withdrawWithAccessCode.mockRejectedValue(httpError(409));
    await openPage();

    await withdrawWith("K7MQ-4XRT");

    expect(outcome().text()).toBe("There is no recording for this code any more.");
    expect(outcome().find(".p-message-info").exists()).toBe(true);
  });

  it("says at the field that a code is not valid, and focuses it", async () => {
    mocks.withdrawWithAccessCode.mockRejectedValue(httpError(403));
    await openPage();

    await withdrawWith("K7MQ-4XRT");

    expect(codeError().text()).toBe("This code is not valid.");
    expect(document.activeElement).toBe(codeField().element);
    expect(outcome().exists()).toBe(false);

    await codeField().setValue("K7MQ-4XRA");
    expect(codeError().exists()).toBe(false);
  });

  it("asks to wait after too many tries from one network", async () => {
    mocks.withdrawWithAccessCode.mockRejectedValue(httpError(429));
    await openPage();

    await withdrawWith("K7MQ-4XRT");

    expect(failure().text()).toBe(
      "Too many attempts from this network. Please wait a minute, then try again.",
    );
  });

  it("says when the recording could not be deleted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.withdrawWithAccessCode.mockRejectedValue(httpError(500));
    await openPage();

    await withdrawWith("K7MQ-4XRT");

    expect(failure().text()).toBe("The recording could not be deleted. Please try again.");
  });

  it("sends nothing for a code without all eight characters", async () => {
    await openPage();

    await withdrawWith("K7MQ-4X");

    expect(mocks.withdrawWithAccessCode).not.toHaveBeenCalled();
    expect(codeError().text()).toBe("An access code has 8 characters, like K7MQ-4XRT.");
  });

  it("shows the decided texts in German", async () => {
    mocks.withdrawWithAccessCode.mockResolvedValue({ data: undefined });
    await openPage("de-DE");

    expect(wrapper.get("h1").text()).toBe("Aufzeichnung löschen");
    expect(wrapper.text()).toContain(
      "Geben Sie den Zugangscode ein, mit dem Sie die Sitzung gestartet haben. Die Aufzeichnung, Ihr Name und Ihre Angaben werden sofort gelöscht.",
    );
    expect(wrapper.get('label[for="withdraw-code"]').text()).toBe("Zugangscode");
    await withdrawWith("K7MQ-4XRT");
    expect(outcome().text()).toBe("Ihre Aufzeichnung wurde gelöscht.");
  });
});
