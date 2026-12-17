import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { useUsersRepo } from "./users-repo.ts";

const mocks = vi.hoisted(() => {
  return {
    resendMyVerificationEmail: vi.fn(),
    addSuccessNotification: vi.fn(),
    addErrorNotification: vi.fn(),
  };
});

vi.mock("../stores/notification.ts", () => ({
  useNotificationStore: () => ({
    addSuccessNotification: mocks.addSuccessNotification,
    addErrorNotification: mocks.addErrorNotification,
  }),
}));

vi.mock("../lib/api-client", () => ({
  default: {
    dpp: {
      users: {
        resendMyVerificationEmail: mocks.resendMyVerificationEmail,
      },
    },
  },
}));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));

describe("usersRepo composable", () => {
  const mountedWrappers: Array<ReturnType<typeof mount>> = [];

  function mountHarness() {
    const Harness = defineComponent({
      name: "UsersRepoHarness",
      setup() {
        const api = useUsersRepo();
        return { api };
      },
      template: "<div />",
    });

    const wrapper = mount(Harness);
    mountedWrappers.push(wrapper);
    return {
      wrapper,
      ...(wrapper.vm.api as ReturnType<typeof useUsersRepo>),
    };
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
  });

  afterEach(() => {
    mountedWrappers.splice(0).forEach((w) => {
      w.unmount();
    });
  });

  it("resends the verification email and shows a success notification", async () => {
    mocks.resendMyVerificationEmail.mockResolvedValueOnce({ data: {} });

    const { resendMyVerificationEmail } = mountHarness();
    const result = await resendMyVerificationEmail();

    expect(result).toBe(true);
    expect(mocks.resendMyVerificationEmail).toHaveBeenCalledOnce();
    expect(mocks.addSuccessNotification).toHaveBeenCalledWith(
      "user.resendVerificationEmail.success",
    );
  });

  it("asks for a verification link that leads to the given path of the application", async () => {
    mocks.resendMyVerificationEmail.mockResolvedValueOnce({ data: {} });

    const { resendMyVerificationEmail } = mountHarness();
    await resendMyVerificationEmail("/organizations/create");

    expect(mocks.resendMyVerificationEmail).toHaveBeenCalledExactlyOnceWith({
      callbackPath: "/organizations/create",
    });
  });

  it("leaves the target of the verification link to the server when no path is given", async () => {
    mocks.resendMyVerificationEmail.mockResolvedValueOnce({ data: {} });

    const { resendMyVerificationEmail } = mountHarness();
    await resendMyVerificationEmail();

    expect(mocks.resendMyVerificationEmail).toHaveBeenCalledOnce();
    expect(mocks.resendMyVerificationEmail.mock.calls[0][0]).toBeUndefined();
  });

  it("shows an error notification and returns false when the request fails", async () => {
    mocks.resendMyVerificationEmail.mockRejectedValueOnce(new Error("network down"));

    const { resendMyVerificationEmail } = mountHarness();
    const result = await resendMyVerificationEmail();

    expect(result).toBe(false);
    expect(mocks.addErrorNotification).toHaveBeenCalledWith("user.resendVerificationEmail.error");
  });
});
