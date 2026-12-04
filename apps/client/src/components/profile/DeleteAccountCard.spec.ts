import { UserRoleDto } from "@open-dpp/dto";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { useUserStore } from "../../stores/user.ts";
import DeleteAccountCard from "./DeleteAccountCard.vue";

const mocks = vi.hoisted(() => ({ deleteAccount: vi.fn() }));

vi.mock("../../composables/account-deletion.ts", () => ({
  useAccountDeletion: () => ({ deleteAccount: mocks.deleteAccount }),
}));

vi.mock("vue-i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-i18n")>()),
  useI18n: () => ({ t: (key: string) => key }),
}));

const DialogStub = defineComponent({
  props: ["visible"],
  setup(props, { slots }) {
    return () =>
      props.visible
        ? h("div", { "data-test": "dialog" }, [slots.default?.(), slots.footer?.()])
        : null;
  },
});
const ButtonStub = defineComponent({
  props: ["label", "disabled", "loading"],
  emits: ["click"],
  setup(props, { attrs, emit }) {
    return () =>
      h(
        "button",
        {
          ...attrs,
          disabled: props.disabled,
          type: attrs.type ?? "button",
          onClick: () => emit("click"),
        },
        props.label,
      );
  },
});
const InputTextStub = defineComponent({
  props: ["modelValue"],
  emits: ["update:modelValue"],
  setup(props, { attrs, emit }) {
    return () =>
      h("input", {
        ...attrs,
        value: props.modelValue,
        onInput: (event: Event) =>
          emit("update:modelValue", (event.target as HTMLInputElement).value),
      });
  },
});

function mountCard(role: (typeof UserRoleDto)[keyof typeof UserRoleDto] = UserRoleDto.USER) {
  useUserStore().user = { role, id: "user-1" };
  return mount(DeleteAccountCard, {
    global: {
      stubs: {
        Dialog: DialogStub,
        Button: ButtonStub,
        InputText: InputTextStub,
        Message: { template: "<div data-test='message'><slot /></div>" },
      },
    },
  });
}

async function openDialog(wrapper: ReturnType<typeof mountCard>) {
  await wrapper.find('[data-testid="delete-account-open"]').trigger("click");
}

// jsdom does not submit a form from a click on the stubbed button
async function confirmWith(wrapper: ReturnType<typeof mountCard>, password: string) {
  await wrapper.find('[data-testid="delete-account-password"]').setValue(password);
  await wrapper.find("form").trigger("submit");
  await flushPromises();
}

describe("DeleteAccountCard", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
  });

  it("asks for confirmation in a dialog that lists the consequences", async () => {
    const wrapper = mountCard();
    expect(wrapper.find('[data-test="dialog"]').exists()).toBe(false);

    await openDialog(wrapper);

    const dialog = wrapper.find('[data-test="dialog"]');
    expect(dialog.text()).toContain("user.deleteAccount.consequences.memberships");
    expect(dialog.text()).toContain("user.deleteAccount.consequences.apiKeys");
    expect(dialog.text()).toContain("user.deleteAccount.consequences.dataStays");
    expect(dialog.text()).toContain("user.deleteAccount.consequences.irreversible");
    expect(dialog.text()).toContain("user.deleteAccount.soleOwner");
    expect(dialog.text()).not.toContain("user.deleteAccount.lastAdmin");
  });

  it("warns an instance admin that nobody may be left to open the admin pages", async () => {
    const wrapper = mountCard(UserRoleDto.ADMIN);

    await openDialog(wrapper);

    expect(wrapper.find('[data-test="dialog"]').text()).toContain("user.deleteAccount.lastAdmin");
  });

  it("cannot be confirmed without a password", async () => {
    const wrapper = mountCard();
    await openDialog(wrapper);

    const submit = wrapper.find('[data-testid="delete-account-submit"]');

    expect(submit.attributes("disabled")).toBeDefined();
  });

  it("deletes the account with the entered password", async () => {
    mocks.deleteAccount.mockResolvedValue("deleted");
    const wrapper = mountCard();
    await openDialog(wrapper);

    await confirmWith(wrapper, "secret");

    expect(mocks.deleteAccount).toHaveBeenCalledWith("secret");
    expect(wrapper.find('[data-test="dialog"]').exists()).toBe(false);
  });

  it.each([
    ["wrongPassword", "user.deleteAccount.wrongPassword"],
    ["rateLimited", "user.deleteAccount.rateLimited"],
    ["failed", "user.deleteAccount.failed"],
  ])("stays open and explains a %s outcome", async (outcome, message) => {
    mocks.deleteAccount.mockResolvedValue(outcome);
    const wrapper = mountCard();
    await openDialog(wrapper);

    await confirmWith(wrapper, "secret");

    const dialog = wrapper.find('[data-test="dialog"]');
    expect(dialog.exists()).toBe(true);
    expect(dialog.find('[data-test="message"]').text()).toBe(message);
  });

  it("forgets the entered password when it is opened again", async () => {
    const wrapper = mountCard();
    await openDialog(wrapper);
    await wrapper.find('[data-testid="delete-account-password"]').setValue("secret");
    await wrapper.find('[data-testid="delete-account-cancel"]').trigger("click");

    await openDialog(wrapper);

    const password = wrapper.find('[data-testid="delete-account-password"]');
    expect((password.element as HTMLInputElement).value).toBe("");
  });
});
