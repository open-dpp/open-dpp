import type { PermalinkPublicDto } from "@open-dpp/dto";
import { type MaybeRefOrGetter, ref, toValue } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client";
import { useErrorHandlingStore } from "../stores/error.handling";
import { useNotificationStore } from "../stores/notification";

interface OfficialPermalinkOptions {
  isDraft: MaybeRefOrGetter<boolean>;
  /** Reloads the shown permalinks. Must handle its own errors. */
  onChanged: () => Promise<void> | void;
}

export function useOfficialPermalink({ isDraft, onChanged }: OfficialPermalinkOptions) {
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();
  const notificationStore = useNotificationStore();

  /** One selection at a time, so a late reload cannot overwrite the result of a newer one. */
  const pending = ref(false);

  function canMakeOfficial(permalink: PermalinkPublicDto): boolean {
    return toValue(isDraft) && !pending.value && !permalink.isOfficial;
  }

  async function makeOfficial(permalink: PermalinkPublicDto) {
    if (pending.value) return;
    pending.value = true;
    try {
      await apiClient.dpp.permalinks.makeOfficial(permalink.id);
      notificationStore.addSuccessNotification(t("permalink.list.makeOfficialSuccess"));
    } catch (e) {
      errorHandlingStore.logErrorWithNotification(t("permalink.list.makeOfficialError"), e);
    }
    await onChanged();
    pending.value = false;
  }

  return { canMakeOfficial, makeOfficial };
}
