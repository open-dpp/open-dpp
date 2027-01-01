import { useI18n } from "vue-i18n";
import { handleApiError, LimitError } from "../lib/api-error-mapping";
import { formatRenewalDate } from "../lib/renewal-date";
import { useNotificationStore } from "../stores/notification";

/** Tells the user that the API rejected an action because a Limit or Quota is reached. */
export function useLimitNotification() {
  const { t, locale } = useI18n();
  const notificationStore = useNotificationStore();

  /** Warns if `error` is such a rejection. False means the caller still has to report it. */
  function notifyIfLimitReached(error: unknown): boolean {
    const apiError = handleApiError(error);
    if (!(apiError instanceof LimitError)) {
      return false;
    }
    notificationStore.addWarningNotification(
      t(`api.error.limit.${apiError.key}`, {
        limit: apiError.limit,
        ...(apiError.resetDate && { date: formatRenewalDate(apiError.resetDate, locale.value) }),
      }),
    );
    return true;
  }

  return { notifyIfLimitReached };
}
