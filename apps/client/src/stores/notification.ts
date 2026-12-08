import { defineStore } from "pinia";
import type { ToastMessageOptions } from "primevue/toast";
import { useToast } from "primevue/usetoast";

export enum NotificationType {
  SUCCESS = "Success",
  ERROR = "Error",
  INFO = "Info",
  WARNING = "Warning",
}

export interface NotificationOptions {
  duration?: number;
}

const DEFAULT_DURATION = 6000;

const SEVERITY = {
  [NotificationType.SUCCESS]: "success",
  [NotificationType.ERROR]: "error",
  [NotificationType.INFO]: "info",
  [NotificationType.WARNING]: "warn",
} as const;

const TITLE_KEY = {
  [NotificationType.SUCCESS]: "notifications.success",
  [NotificationType.ERROR]: "notifications.error",
  [NotificationType.INFO]: "notifications.info",
  [NotificationType.WARNING]: "notifications.warning",
} as const;

type Translate = (key: string) => string;

let translate: Translate = (key) => key;

// Injected by `main.ts`: `useI18n` needs a component, and the store is first created outside one.
export function setNotificationTranslator(translator: Translate) {
  translate = translator;
}

export const useNotificationStore = defineStore("notification", () => {
  const toast = useToast();
  // `<Toast />` drops what it is sent before it mounts, and startup can report errors before that.
  let isToastReady = false;
  const pending: ToastMessageOptions[] = [];

  const show = (toastMessage: ToastMessageOptions) => {
    if (isToastReady) toast.add(toastMessage);
    else pending.push(toastMessage);
  };

  const markToastReady = () => {
    isToastReady = true;
    pending.splice(0).forEach(show);
  };

  const addNotification = (
    message: string,
    type: NotificationType,
    options?: NotificationOptions,
  ) => {
    show({
      severity: SEVERITY[type],
      summary: translate(TITLE_KEY[type]),
      detail: message,
      life: options?.duration ?? DEFAULT_DURATION,
    });
  };

  const addSuccessNotification = (message: string, options?: NotificationOptions) =>
    addNotification(message, NotificationType.SUCCESS, options);
  const addErrorNotification = (message: string, options?: NotificationOptions) =>
    addNotification(message, NotificationType.ERROR, options);
  const addInfoNotification = (message: string, options?: NotificationOptions) =>
    addNotification(message, NotificationType.INFO, options);
  const addWarningNotification = (message: string, options?: NotificationOptions) =>
    addNotification(message, NotificationType.WARNING, options);

  return {
    addErrorNotification,
    addSuccessNotification,
    addInfoNotification,
    addWarningNotification,
    markToastReady,
  };
});
