import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, type Pinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import ToastService from "primevue/toastservice";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "vue";
import App from "./App.vue";
import { USER_DELETED_NOTICE_KEY } from "./const";
import { useNotificationStore } from "./stores/notification";
import { i18n } from "./translations/i18n";

// the real service: what matters here is what the mounted `<Toast />` receives
vi.unmock("primevue/usetoast");
const route = vi.hoisted(() => ({ path: "/", meta: { layout: "none" } }));
vi.mock("vue-router", () => ({ useRoute: () => route }));
vi.mock("./layout/None.vue", () => ({ __esModule: true, default: { render: () => null } }));
vi.mock("./components/challenge/dock/ChallengeDock.vue", async () => {
  const { h } = await import("vue");
  return {
    __esModule: true,
    default: { render: () => h("div", { "data-testid": "challenge-dock" }) },
  };
});

let app: VueWrapper | undefined;

function mountApp(pinia: Pinia) {
  app = mount(App, {
    global: {
      plugins: [pinia, PrimeVue, ToastService, i18n],
      stubs: { SafelistTailwindCss: true, ConfirmDialog: true },
    },
  });
}

// every mounted `<Toast />` shows what any app sends, so an app left behind would show it as well
afterEach(() => {
  app?.unmount();
  app = undefined;
  sessionStorage.clear();
  route.path = "/";
});

describe("App", () => {
  it("shows notifications raised before and after it is mounted, each once", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    // `main.ts` loads data, and may report errors, before it mounts the app
    createApp({})
      .use(pinia)
      .use(ToastService)
      .runWithContext(() => useNotificationStore().addErrorNotification("raised at startup"));

    mountApp(pinia);
    await flushPromises();
    useNotificationStore().addSuccessNotification("raised later");
    await flushPromises();

    expect(document.body.textContent.split("raised at startup")).toHaveLength(2);
    expect(document.body.textContent.split("raised later")).toHaveLength(2);
  });

  it("shows the notice of a deletion on the page that loads after it, once", async () => {
    const notice = i18n.global.t("user.deleteAccount.deleted");
    sessionStorage.setItem(USER_DELETED_NOTICE_KEY, "true");
    const pinia = createPinia();
    setActivePinia(pinia);

    mountApp(pinia);
    await flushPromises();

    expect(document.body.textContent.split(notice)).toHaveLength(2);
    expect(sessionStorage.getItem(USER_DELETED_NOTICE_KEY)).toBeNull();
  });

  it("shows the Challenge dock on every page", async () => {
    route.path = "/passports";
    const pinia = createPinia();
    setActivePinia(pinia);

    mountApp(pinia);
    await flushPromises();

    expect(app!.find('[data-testid="challenge-dock"]').exists()).toBe(true);
  });

  it("keeps the Challenge dock off the Challenge pages, where the Access Code is typed", async () => {
    route.path = "/challenge/first-passport";
    const pinia = createPinia();
    setActivePinia(pinia);

    mountApp(pinia);
    await flushPromises();

    expect(app!.find('[data-testid="challenge-dock"]').exists()).toBe(false);
  });
});
