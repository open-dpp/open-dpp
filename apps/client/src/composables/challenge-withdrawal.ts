import { useAsyncState } from "@vueuse/core";
import { isAxiosError } from "axios";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client.ts";
import { HTTPCode } from "../stores/http-codes.ts";
import { useAccessCodeField } from "./access-code-field.ts";
import { useChallengeLanguage } from "./challenge-language.ts";

const TEXTS = "challengeMode.withdraw";

/** What a withdrawal found: the recording is deleted now, or there was nothing left to delete. */
export type WithdrawalOutcomeKind = "deleted" | "already-deleted";

/** A withdrawal refused for too many tries from this network, or one that could not be done. */
type WithdrawalFailure = "throttled" | "failed";

/** What takes the focus after a withdrawal: the code to correct, or the answer. */
export type WithdrawalFocus = "code" | "outcome";

/**
 * The withdrawal page: the Access Code the Participant started with deletes that Challenge
 * Session's recording, name and answers, from any browser and while Challenge Mode is off too.
 * No confirmation step: typing the code is deliberate enough.
 */
export function useChallengeWithdrawal() {
  const { t } = useI18n();
  const language = useChallengeLanguage();
  const accessCode = useAccessCodeField(t);
  const attempted = ref(false);

  const outcome = ref<WithdrawalOutcomeKind | null>(null);
  const failure = ref<WithdrawalFailure | null>(null);
  const focus = ref<WithdrawalFocus | null>(null);

  function onWithdrawalFailed(error: unknown) {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status === HTTPCode.CONFLICT) {
      outcome.value = "already-deleted";
      focus.value = "outcome";
    } else if (status === HTTPCode.FORBIDDEN) {
      accessCode.reject();
      focus.value = "code";
    } else if (status === HTTPCode.TOO_MANY_REQUESTS) {
      failure.value = "throttled";
    } else {
      failure.value = "failed";
      console.error("Could not withdraw the Challenge Session", error);
    }
  }

  // The page shows every failure in its form, so nothing else reports it.
  const { isLoading: withdrawing, execute: executeWithdrawal } = useAsyncState(
    async (typedCode: string) => {
      await apiClient.dpp.challengeMode.withdrawWithAccessCode(typedCode);
      outcome.value = "deleted";
      focus.value = "outcome";
    },
    undefined,
    { immediate: false, onError: onWithdrawalFailed },
  );

  async function withdraw() {
    if (withdrawing.value) return;
    attempted.value = true;
    failure.value = null;
    focus.value = null;
    if (!accessCode.isComplete.value) {
      focus.value = "code";
      return;
    }
    await executeWithdrawal(0, accessCode.code.value);
  }

  return {
    language,
    code: accessCode.code,
    codeError: computed(() => accessCode.errorAfter(attempted.value)),
    withdrawing,
    outcome: computed(() =>
      outcome.value ? { kind: outcome.value, text: t(`${TEXTS}.outcomes.${outcome.value}`) } : null,
    ),
    failure: computed(() => (failure.value ? t(`${TEXTS}.failures.${failure.value}`) : null)),
    focus,
    withdraw,
  };
}
