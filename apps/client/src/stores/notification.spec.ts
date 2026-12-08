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
    useNotificationStore()[method]("message");

    expect(add).toHaveBeenCalledExactlyOnceWith({
      severity,
      summary: `translated ${titleKey}`,
      detail: "message",
      life: 6000,
    });
  });

  it("uses a custom duration", () => {
    useNotificationStore().addSuccessNotification("message", { duration: 10000 });

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ life: 10000 }));
  });
});
