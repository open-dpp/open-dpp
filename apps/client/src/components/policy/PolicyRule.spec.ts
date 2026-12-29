import type { PolicyKey } from "@open-dpp/dto";
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";
import deDE from "../../translations/de-DE.json";
import enUS from "../../translations/en-US.json";
import PolicyRule from "./PolicyRule.vue";

const newYear = "2027-01-01";

function mountRule(props: { policyKey: PolicyKey; resetDate?: string }, locale = "en-US") {
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { "en-US": enUS, "de-DE": deDE },
  });
  return mount(PolicyRule, {
    props: { limit: 100, usage: 40, ...props },
    global: { plugins: [i18n], stubs: { ProgressBar: true } },
  });
}

describe("PolicyRule", () => {
  it("shows usage, limit and the renewal date of the yearly passport limit", () => {
    const text = mountRule({ policyKey: "PASSPORT_CREATE_LIMIT", resetDate: newYear }).text();

    expect(text).toContain("Yearly passport limit");
    expect(text).toContain("40 Passes / 100 Passes");
    expect(text).toContain("Renews on January 1, 2027");
  });

  it("shows the renewal date in German", () => {
    const text = mountRule(
      { policyKey: "PASSPORT_CREATE_LIMIT", resetDate: newYear },
      "de-DE",
    ).text();

    expect(text).toContain("Jährliches Produktpass-Limit");
    expect(text).toContain("Erneuert sich am 1. Januar 2027");
  });

  it("shows the renewal date of the AI tokens", () => {
    const text = mountRule({ policyKey: "AI_TOKEN_QUOTA", resetDate: newYear }).text();

    expect(text).toContain("Renews on January 1, 2027");
  });

  it("shows no renewal date for a limit that never resets", () => {
    const wrapper = mountRule({ policyKey: "MEDIA_STORAGE_LIMIT" });

    expect(wrapper.find('[data-testid="policy-renewal"]').exists()).toBe(false);
  });
});
