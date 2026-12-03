import type { PermalinkPublicDto } from "@open-dpp/dto";
import { type MaybeRefOrGetter, toValue } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client";
import { useErrorHandlingStore } from "../stores/error.handling";
import { useNotificationStore } from "../stores/notification";

interface OfficialPermalinkOptions {
  isDraft: MaybeRefOrGetter<boolean>;
  /** Reloads the shown permalinks. */
  onChanged: () => Promise<void> | void;
}

export function useOfficialPermalink({ isDraft, onChanged }: OfficialPermalinkOptions) {
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();
  const notificationStore = useNotificationStore();

  function canMakeOfficial(permalink: PermalinkPublicDto): boolean {
    return toValue(isDraft) && !permalink.isOfficial;
  }

  async function makeOfficial(permalink: PermalinkPublicDto) {
    try {
      await apiClient.dpp.permalinks.makeOfficial(permalink.id);
      notificationStore.addSuccessNotification(t("permalink.list.makeOfficialSuccess"));
    } catch (e) {
      errorHandlingStore.logErrorWithNotification(t("permalink.list.makeOfficialError"), e);
    }
    await onChanged();
  }

  return { canMakeOfficial, makeOfficial };
}
