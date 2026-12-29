import type { UserRoleDtoType } from "@open-dpp/dto";
import { UserRoleDto } from "@open-dpp/dto";
import { usersPlainFactory } from "@open-dpp/testing";
import type { VueWrapper } from "@vue/test-utils";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";
import { useUserStore } from "../../stores/user.ts";
import enUS from "../../translations/en-US.json";

const mocks = vi.hoisted(() => ({
  getPublic: vi.fn(),
  getMe: vi.fn(),
  resendMyVerificationEmail: vi.fn(),
}));

vi.mock("../../lib/api-client.ts", () => ({
  default: {
    dpp: {
      instanceSettings: { getPublic: mocks.getPublic },
      users: {
        getMe: mocks.getMe,
        resendMyVerificationEmail: mocks.resendMyVerificationEmail,
      },
    },
  },
}));

vi.mock("../../stores/index.ts", () => ({
  useIndexStore: () => ({ selectedOrganization: null }),
}));

vi.mock("../../components/organizations/CreateOrganizationForm.vue", () => ({
  default: defineComponent({
    name: "CreateOrganizationForm",
    template: `<form data-testid="create-organization-form" />`,
  }),
}));

import CreateOrganizationView from "./CreateOrganizationView.vue";

const CardStub = defineComponent({
  name: "Card",
  template: `<div><slot name="content" /></div>`,
});

const ButtonStub = defineComponent({
  name: "Button",
  props: ["label", "icon"],
  template: `<button type="button">{{ label }}</button>`,
});

const i18n = createI18n({
  locale: "en-US",
  legacy: false,
  messages: { "en-US": enUS },
});

const VERIFY_EMAIL_FIRST = '[data-testid="verify-email-first"]';
const CREATE_FORM = '[data-testid="create-organization-form"]';

const EMAIL = "jane@example.com";

function signIn(options: { emailVerified: boolean; role?: UserRoleDtoType }) {
  const userStore = useUserStore();
  userStore.user.role = options.role ?? UserRoleDto.USER;
  userStore.setMe(usersPlainFactory.build({ email: EMAIL, emailVerified: options.emailVerified }));
}

function instanceSettings(settings: {
  organizationCreationEnabled: boolean;
  organizationCreationRequiresVerifiedEmail: boolean;
}) {
  mocks.getPublic.mockResolvedValue({
    data: { signupEnabled: true, legalLinks: {}, ...settings },
  });
}

function serverSaysEmailVerified(emailVerified: boolean) {
  mocks.getMe.mockResolvedValue({
    data: {
      user: usersPlainFactory.build({ email: EMAIL, emailVerified }),
      pendingEmailChange: null,
    },
  });
}

function buttonLabelled(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll("button").find((candidate) => candidate.text() === label);
  if (!button) {
    throw new Error(`No button labelled "${label}"`);
  }
  return button;
}

describe("CreateOrganizationView", () => {
  let wrapper: VueWrapper;

  async function openView() {
    wrapper = mount(CreateOrganizationView, {
      global: {
        plugins: [i18n],
        stubs: { Card: CardStub, Button: ButtonStub, RingLoader: true },
      },
    });
    await flushPromises();
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    wrapper?.unmount();
  });

  describe("on an instance that requires a verified email", () => {
    beforeEach(() => {
      instanceSettings({
        organizationCreationEnabled: true,
        organizationCreationRequiresVerifiedEmail: true,
      });
    });

    it("tells a user with an unverified email to verify it first, instead of showing the form", async () => {
      signIn({ emailVerified: false });
      serverSaysEmailVerified(false);

      const view = await openView();

      expect(view.find(CREATE_FORM).exists()).toBe(false);
      const hint = view.get(VERIFY_EMAIL_FIRST);
      expect(hint.text()).toContain("Verify your email address first");
      expect(hint.text()).toContain(EMAIL);
      expect(hint.text()).not.toContain("Creating organizations is disabled");
    });

    it("sends the verification email again on request", async () => {
      signIn({ emailVerified: false });
      serverSaysEmailVerified(false);
      mocks.resendMyVerificationEmail.mockResolvedValue({ data: {} });
      const view = await openView();

      await buttonLabelled(view, "Resend verification email").trigger("click");
      await flushPromises();

      expect(mocks.resendMyVerificationEmail).toHaveBeenCalledOnce();
    });

    it("shows the form once the user says they verified their email, and the server agrees", async () => {
      signIn({ emailVerified: false });
      serverSaysEmailVerified(false);
      const view = await openView();
      serverSaysEmailVerified(true);

      await buttonLabelled(view, "I have verified my address").trigger("click");
      await flushPromises();

      expect(view.find(VERIFY_EMAIL_FIRST).exists()).toBe(false);
      expect(view.find(CREATE_FORM).exists()).toBe(true);
    });

    it("says that the email is not verified yet when the user says it is and the server disagrees", async () => {
      signIn({ emailVerified: false });
      serverSaysEmailVerified(false);
      const view = await openView();
      expect(view.get(VERIFY_EMAIL_FIRST).text()).not.toContain("not verified yet");

      await buttonLabelled(view, "I have verified my address").trigger("click");
      await flushPromises();

      expect(view.get(VERIFY_EMAIL_FIRST).get('[role="status"]').text()).toContain(
        "Your email address is not verified yet",
      );
      expect(view.find(CREATE_FORM).exists()).toBe(false);
    });

    it("shows the form right away to a user who verified their email while the app was open", async () => {
      signIn({ emailVerified: false });
      serverSaysEmailVerified(true);

      const view = await openView();

      expect(view.find(VERIFY_EMAIL_FIRST).exists()).toBe(false);
      expect(view.find(CREATE_FORM).exists()).toBe(true);
    });

    it("shows the form to a user with a verified email", async () => {
      signIn({ emailVerified: true });

      const view = await openView();

      expect(view.find(CREATE_FORM).exists()).toBe(true);
      expect(view.find(VERIFY_EMAIL_FIRST).exists()).toBe(false);
    });

    it("shows the form to an admin with an unverified email", async () => {
      signIn({ emailVerified: false, role: UserRoleDto.ADMIN });

      const view = await openView();

      expect(view.find(CREATE_FORM).exists()).toBe(true);
      expect(view.find(VERIFY_EMAIL_FIRST).exists()).toBe(false);
    });
  });

  it("shows the form to a user with an unverified email when no verified email is required", async () => {
    instanceSettings({
      organizationCreationEnabled: true,
      organizationCreationRequiresVerifiedEmail: false,
    });
    signIn({ emailVerified: false });

    const view = await openView();

    expect(view.find(CREATE_FORM).exists()).toBe(true);
    expect(view.find(VERIFY_EMAIL_FIRST).exists()).toBe(false);
  });

  it("tells the user that creating organizations is disabled, not to verify their email", async () => {
    instanceSettings({
      organizationCreationEnabled: false,
      organizationCreationRequiresVerifiedEmail: true,
    });
    signIn({ emailVerified: false });

    const view = await openView();

    expect(view.text()).toContain("Creating organizations is disabled");
    expect(view.find(CREATE_FORM).exists()).toBe(false);
    expect(view.find(VERIFY_EMAIL_FIRST).exists()).toBe(false);
  });

  it("shows neither the form nor a message before the settings are loaded", async () => {
    mocks.getPublic.mockReturnValue(new Promise(() => {}));
    signIn({ emailVerified: false });

    const view = await openView();

    expect(view.find(CREATE_FORM).exists()).toBe(false);
    expect(view.find(VERIFY_EMAIL_FIRST).exists()).toBe(false);
    expect(view.text()).not.toContain("Creating organizations is disabled");
  });
});
