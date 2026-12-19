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
vi.mock("vue-router", () => ({ useRoute: () => ({ path: "/", meta: { layout: "none" } }) }));
vi.mock("./layout/None.vue", () => ({ __esModule: true, default: { render: () => null } }));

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
});
