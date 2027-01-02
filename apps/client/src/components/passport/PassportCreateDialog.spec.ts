import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import Button from "primevue/button";
import PrimeVue from "primevue/config";
import Dialog from "primevue/dialog";
import RadioButton from "primevue/radiobutton";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFirstPassportTourStore } from "../../stores/first-passport-tour.ts";
import { i18n } from "../../translations/i18n.ts";
import PassportCreateDialog from "./PassportCreateDialog.vue";

const createPassport = vi.hoisted(() => vi.fn());
vi.mock("../../composables/passports", () => ({ usePassports: () => ({ createPassport }) }));
// Like PrimeVue's select, it keeps Escape to itself
vi.mock("../template/TemplateSelect.vue", () => ({
  default: {
    template: `<span role="combobox" tabindex="0" aria-expanded="false" @keydown.esc.stop />`,
  },
}));

describe("PassportCreateDialog", () => {
  let wrapper: VueWrapper;

  beforeEach(async () => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
    wrapper = mount(PassportCreateDialog, {
      attachTo: document.body,
      global: { plugins: [PrimeVue, i18n], components: { Button, Dialog, RadioButton } },
    });
    (wrapper.vm as unknown as { open: () => void }).open();
    await flushPromises();
  });

  afterEach(() => wrapper.unmount());

  const createDialog = () => useFirstPassportTourStore().createDialog;
  const combobox = () => document.querySelector<HTMLElement>("[role=combobox]")!;
  const createButton = () =>
    document.querySelector<HTMLButtonElement>("[data-tour=create-passport]")!;

  async function chooseBlank() {
    document.querySelector<HTMLInputElement>("#blank")!.click();
    await flushPromises();
  }

  async function pressEscapeInSelect() {
    combobox().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await flushPromises();
  }

  it("tells the tour what is chosen", async () => {
    expect(createDialog()).toEqual({ choice: null });

    await chooseBlank();

    expect(createDialog()).toEqual({ choice: "blank" });
  });

  it("creates one passport on a double click", async () => {
    createPassport.mockReturnValue(new Promise(() => {}));
    await chooseBlank();

    createButton().click();
    createButton().click();

    expect(createPassport).toHaveBeenCalledOnce();
  });

  it.each([
    ["created", { id: "passport-1" }, true],
    ["not created", undefined, false],
  ])("tells the tour that the passport was %s", async (_outcome, result, succeeded) => {
    createPassport.mockResolvedValue(result);
    await chooseBlank();

    createButton().click();
    await flushPromises();

    expect(useFirstPassportTourStore().lastCreation).toEqual({ succeeded });
  });

  it("closes with Escape while the template select has the focus", async () => {
    await pressEscapeInSelect();

    expect(createDialog()).toBeNull();
  });

  it("leaves Escape to the select while its options are open", async () => {
    combobox().setAttribute("aria-expanded", "true");

    await pressEscapeInSelect();

    expect(createDialog()).not.toBeNull();
  });
});
