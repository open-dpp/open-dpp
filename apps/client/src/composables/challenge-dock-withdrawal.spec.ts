import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import type { ConfirmationOptions } from "primevue/confirmationoptions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import { answer, WITHDRAWN } from "../lib/challenge-progress.test-helpers.ts";
import deDE from "../translations/de-DE.json";
import enUS from "../translations/en-US.json";
import { useChallengeSessionStore } from "../stores/challenge-session.ts";

const mocks = vi.hoisted(() => ({ withdrawCurrentSession: vi.fn(), confirm: vi.fn() }));

vi.mock("../lib/api-client.ts", () => ({
  default: { dpp: { challengeMode: { withdrawCurrentSession: mocks.withdrawCurrentSession } } },
}));
vi.mock("primevue/useconfirm", () => ({ useConfirm: () => ({ require: mocks.confirm }) }));

import { useChallengeDockWithdrawal } from "./challenge-dock-withdrawal.ts";

describe("useChallengeDockWithdrawal", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  function withdrawal(locale = "en-US") {
    let composable: ReturnType<typeof useChallengeDockWithdrawal> | undefined;
    mount(
      defineComponent({
        setup() {
          composable = useChallengeDockWithdrawal();
          return () => null;
        },
      }),
      {
        global: {
          plugins: [
            createI18n({
              legacy: false,
              locale,
              fallbackLocale: "en",
              messages: { en: enUS, de: deDE },
            }),
          ],
        },
      },
    );
    return composable!;
  }

  const asked = () => mocks.confirm.mock.calls.at(-1)![0] as ConfirmationOptions;

  it("asks once before ending the session and deleting its recording", async () => {
    mocks.withdrawCurrentSession.mockResolvedValue(answer(WITHDRAWN));

    withdrawal().confirmWithdrawal({ running: true });
    expect(asked()).toMatchObject({
      header: "Delete the recording?",
      message:
        "This ends the session and deletes its recording, your name and your answers at once. This cannot be undone.",
      acceptProps: { label: "Delete" },
      rejectProps: { label: "Keep it" },
    });
    await asked().accept?.();

    expect(mocks.withdrawCurrentSession).toHaveBeenCalledOnce();
    expect(useChallengeSessionStore().progress).toEqual(WITHDRAWN);
  });

  it("says after the end that only the recording goes", () => {
    withdrawal().confirmWithdrawal({ running: false });

    expect(asked().message).toBe(
      "This deletes the recording, your name and your answers at once. This cannot be undone.",
    );
  });

  it("asks in German when the app speaks German", () => {
    withdrawal("de-DE").confirmWithdrawal({ running: true });

    expect(asked()).toMatchObject({
      header: "Aufzeichnung löschen?",
      acceptProps: { label: "Löschen" },
      rejectProps: { label: "Behalten" },
    });
  });

  it("keeps the recording when the Participant keeps it", () => {
    withdrawal().confirmWithdrawal({ running: true });

    asked().reject?.();

    expect(mocks.withdrawCurrentSession).not.toHaveBeenCalled();
  });
});
