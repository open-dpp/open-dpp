import type { AccessCodeDto, ChallengeSummaryDto, IssuedAccessCodeDto } from "@open-dpp/dto";
import { useAsyncState } from "@vueuse/core";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client.ts";
import { useErrorHandlingStore } from "../stores/error.handling.ts";
import { useNotificationStore } from "../stores/notification.ts";

/** The data of the Challenge Mode admin page: the switch, the Challenges and the Access Codes. */
export function useChallengeModeAdmin() {
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();
  const notificationStore = useNotificationStore();

  function reportAs(key: string) {
    return (error: unknown) => errorHandlingStore.logErrorWithNotification(t(key), error);
  }

  // The switch counts only once the settings have loaded: a failed load says nothing about it.
  const {
    state: enabled,
    isReady: settingsLoaded,
    execute: loadSettings,
  } = useAsyncState(
    async () => (await apiClient.dpp.instanceSettings.get()).data.challengeModeEnabled.value,
    false,
    { immediate: false, resetOnExecute: false, onError: reportAs("challengeMode.admin.loadError") },
  );

  const { state: challenges, execute: loadChallenges } = useAsyncState(
    async (): Promise<ChallengeSummaryDto[]> =>
      (await apiClient.dpp.challengeMode.getChallenges()).data,
    [],
    { immediate: false, resetOnExecute: false, onError: reportAs("challengeMode.admin.loadError") },
  );

  const {
    state: accessCodes,
    isLoading: loading,
    execute: loadAccessCodes,
  } = useAsyncState(
    async (): Promise<AccessCodeDto[]> => (await apiClient.dpp.challengeMode.getAccessCodes()).data,
    [],
    // Keeps the shown list while reloading and when reloading fails.
    { immediate: false, resetOnExecute: false, onError: reportAs("challengeMode.admin.loadError") },
  );

  /** The code just issued, the only time it can be read; null once the admin closes it. */
  const { state: issued, execute: issueAccessCode } = useAsyncState(
    async (challengeId: string): Promise<IssuedAccessCodeDto | null> =>
      (await apiClient.dpp.challengeMode.issueAccessCode({ challengeId })).data,
    null,
    { immediate: false, onError: reportAs("challengeMode.admin.issueError") },
  );
  /** Which Challenge a code is being issued for, so only its button shows that it waits. */
  const issuingChallengeId = ref<string | null>(null);

  const { execute: deleteAccessCode } = useAsyncState(
    async (id: string) => {
      await apiClient.dpp.challengeMode.deleteAccessCode(id);
      return true;
    },
    false,
    { immediate: false, onError: reportAs("challengeMode.admin.delete.error") },
  );

  async function load() {
    await Promise.all([loadSettings(), loadChallenges(), loadAccessCodes()]);
  }

  async function issue(challengeId: string) {
    // One at a time: each click would issue a code of its own
    if (issuingChallengeId.value !== null) return;
    issuingChallengeId.value = challengeId;
    try {
      if (await issueAccessCode(0, challengeId)) {
        await loadAccessCodes();
      }
    } finally {
      issuingChallengeId.value = null;
    }
  }

  function closeIssued() {
    issued.value = null;
  }

  async function remove(accessCode: AccessCodeDto) {
    if (await deleteAccessCode(0, accessCode.id)) {
      notificationStore.addSuccessNotification(t("challengeMode.admin.delete.success"));
    }
    // Also after a refusal: the code may have been used or deleted in the meantime
    await loadAccessCodes();
  }

  return {
    enabled,
    settingsLoaded,
    challenges,
    accessCodes,
    loading,
    issued,
    issuingChallengeId,
    load,
    issue,
    closeIssued,
    remove,
  };
}
