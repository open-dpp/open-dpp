import { useAsyncState } from "@vueuse/core";
import { type MaybeRefOrGetter, toValue } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client";
import { useErrorHandlingStore } from "../stores/error.handling";

/** The newest permalinks of a passport, as many as the API returns by default, newest first. */
export function usePassportPermalinks(passportId: MaybeRefOrGetter<string>) {
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();

  // Of overlapping loads, only the latest one updates the list and the loading flag.
  const {
    state: permalinks,
    isLoading: loading,
    isReady: loaded,
    execute,
  } = useAsyncState(
    async () => {
      const { data } = await apiClient.dpp.passports.getPermalinks(toValue(passportId));
      return data.result;
    },
    [],
    {
      immediate: false,
      // Keeps the shown list while loading and when loading fails.
      resetOnExecute: false,
      onError: (e) => errorHandlingStore.logErrorWithNotification(t("common.errorOccurred"), e),
    },
  );

  async function loadPermalinks() {
    await execute();
  }

  /** `loaded` is true only while `permalinks` is the result of a successful latest load. */
  return { permalinks, loading, loaded, loadPermalinks };
}
