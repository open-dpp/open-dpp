import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import ToastService from "primevue/toastservice";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "vue";
import App from "./App.vue";
import { useNotificationStore } from "./stores/notification";

// the real service: what matters here is what the mounted `<Toast />` receives
vi.unmock("primevue/usetoast");
vi.mock("vue-router", () => ({ useRoute: () => ({ meta: { layout: "none" } }) }));
vi.mock("./layout/None.vue", () => ({ __esModule: true, default: { render: () => null } }));

describe("App", () => {
  it("shows notifications raised before and after it is mounted, each once", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    // `main.ts` loads data, and may report errors, before it mounts the app
    createApp({})
      .use(pinia)
      .use(ToastService)
      .runWithContext(() => useNotificationStore().addErrorNotification("raised at startup"));

    mount(App, {
      global: {
        plugins: [pinia, PrimeVue, ToastService],
        stubs: { SafelistTailwindCss: true, ConfirmDialog: true },
      },
    });
    await flushPromises();
    useNotificationStore().addSuccessNotification("raised later");
    await flushPromises();

    expect(document.body.textContent.split("raised at startup")).toHaveLength(2);
    expect(document.body.textContent.split("raised later")).toHaveLength(2);
  });
});
