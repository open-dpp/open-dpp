import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setNotificationTranslator, useNotificationStore } from "./notification";

const { add } = vi.hoisted(() => ({ add: vi.fn() }));

vi.mock("primevue/usetoast", () => ({ useToast: () => ({ add }) }));

describe("notification", () => {
  beforeEach(() => {
    add.mockReset();
    setNotificationTranslator((key) => `translated ${key}`);
    setActivePinia(createPinia());
  });

  it.each([
    ["addSuccessNotification", "success", "notifications.success"],
    ["addErrorNotification", "error", "notifications.error"],
    ["addInfoNotification", "info", "notifications.info"],
    ["addWarningNotification", "warn", "notifications.warning"],
  ] as const)("%s shows a %s toast with a translated title", (method, severity, titleKey) => {
    const store = useNotificationStore();
    store.markToastReady();
    store[method]("message");

    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity,
      summary: `translated ${titleKey}`,
      detail: "message",
      life: 6000,
    });
  });

  it("uses a custom duration", () => {
    const store = useNotificationStore();
    store.markToastReady();
    store.addSuccessNotification("message", { duration: 10000 });

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ life: 10000 }));
  });

  it("holds notifications back until the toast is mounted, then shows each once", () => {
    const store = useNotificationStore();
    store.addErrorNotification("first");
    store.addInfoNotification("second");
    expect(add).not.toHaveBeenCalled();

    store.markToastReady();
    store.markToastReady();

    expect(add.mock.calls.map(([{ detail }]) => detail)).toEqual(["first", "second"]);
  });
});
