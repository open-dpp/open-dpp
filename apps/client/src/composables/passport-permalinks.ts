import type { PermalinkPublicDto } from "@open-dpp/dto";
import { type MaybeRefOrGetter, ref, toValue } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client";
import { useErrorHandlingStore } from "../stores/error.handling";
import { LOAD_ALL_LIMIT } from "./pagination";

/** All permalinks of a passport, newest first. */
export function usePassportPermalinks(passportId: MaybeRefOrGetter<string>) {
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();
  const permalinks = ref<PermalinkPublicDto[]>([]);
  const loading = ref(false);

  async function loadPermalinks() {
    loading.value = true;
    try {
      const { data } = await apiClient.dpp.passports.getPermalinks(toValue(passportId), {
        limit: LOAD_ALL_LIMIT,
      });
      permalinks.value = data.result;
    } catch (e) {
      errorHandlingStore.logErrorWithNotification(t("common.errorOccurred"), e);
    } finally {
      loading.value = false;
    }
  }

  return { permalinks, loading, loadPermalinks };
}
