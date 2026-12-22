import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import { listedSession, sessionTask } from "../lib/listed-challenge-session.test-helpers.ts";
import enUS from "../translations/en-US.json";
import { useChallengeSessionTaskTexts } from "./challenge-session-task-texts.ts";

function texts() {
  let result: ReturnType<typeof useChallengeSessionTaskTexts> | undefined;
  mount(
    defineComponent({
      setup() {
        result = useChallengeSessionTaskTexts();
        return {};
      },
      template: "<div />",
    }),
    {
      global: {
        plugins: [createI18n({ legacy: false, locale: "en-US", messages: { "en-US": enUS } })],
      },
    },
  );
  if (!result) throw new Error("The composable did not run");
  return result;
}

describe("useChallengeSessionTaskTexts", () => {
  it("names a Task by its number and how it stands", () => {
    expect(texts().labelOf(2, "given-up")).toBe("Task 2 · Given up");
    expect(texts().labelOf(3, "unfinished")).toBe("Task 3 · Not finished");
  });

  it("adds the goal on a line of its own for a tooltip", () => {
    const task = sessionTask({
      outcome: "given-up",
      goal: { en: "Prove your email address.", de: "Bestätigen Sie Ihre E-Mail-Adresse." },
    });

    expect(texts().tooltipOf(listedSession({ tasks: [task] }), task, 1)).toBe(
      "Task 1 · Given up\nProve your email address.",
    );
  });
});
