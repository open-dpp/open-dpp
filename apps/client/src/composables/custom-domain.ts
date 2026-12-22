import { type CustomDomainSettingsDto, CustomDomainStatus } from "@open-dpp/dto";
import { useAsyncState, useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, readonly, ref, shallowReadonly, watch } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client.ts";
import { type CustomDomainFailure, customDomainFailureOf } from "../lib/custom-domain.ts";
import { useErrorHandlingStore } from "../stores/error.handling.ts";

/** A certificate usually takes less than a minute, a DNS entry up to some hours. */
export const CHECK_INTERVAL_MS = 30_000;

/**
 * The custom domain in the settings of the selected organization. Until the domain is active, it
 * is checked again and again for as long as the settings are open, because nothing else tells
 * open-dpp that the DNS entry is there.
 */
export function useCustomDomain() {
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();

  const { state: settings, execute: loadSettings } = useAsyncState<CustomDomainSettingsDto | null>(
    async () => (await apiClient.dpp.customDomain.get()).data,
    null,
    {
      immediate: false,
      onError: (e) =>
        errorHandlingStore.logErrorWithNotification(t("organizations.customDomain.loadError"), e),
    },
  );
  const isEnabled = computed(() => settings.value?.enabled ?? false);
  const customDomain = computed(() =>
    settings.value?.enabled ? settings.value.customDomain : null,
  );
  const isActive = computed(() => customDomain.value?.status === CustomDomainStatus.ACTIVE);
  const isPending = computed(() => customDomain.value !== null && !isActive.value);

  // Hand-written rather than useAsyncState: a check takes several seconds, and its answer has to be
  // dropped when the domain was changed or removed in the meantime.
  const checking = ref(false);
  const saving = ref(false);
  let latestCheck = 0;

  async function runCheck(onError: (error: unknown) => void): Promise<void> {
    const thisCheck = ++latestCheck;
    checking.value = true;
    try {
      const { data } = await apiClient.dpp.customDomain.check();
      if (thisCheck === latestCheck) {
        settings.value = data;
      }
    } catch (error) {
      if (thisCheck === latestCheck) {
        onError(error);
      }
    } finally {
      if (thisCheck === latestCheck) {
        checking.value = false;
      }
    }
  }

  function dropRunningCheck() {
    latestCheck++;
    checking.value = false;
  }

  /** A check nobody asked for reports its errors to the console only: it runs again anyway. */
  async function checkInBackground() {
    if (customDomain.value === null || checking.value || saving.value) {
      return;
    }
    await runCheck((error) => console.error("Failed to check the custom domain", error));
  }

  async function checkNow() {
    if (checking.value || saving.value) {
      return;
    }
    await runCheck((error) =>
      errorHandlingStore.logErrorWithNotification(
        t("organizations.customDomain.checkError"),
        error,
      ),
    );
  }

  async function load() {
    await loadSettings();
    void checkInBackground();
  }

  /** Reserves the hostname in place of the current one. Answers why it could not, or null. */
  async function reserve(hostname: string): Promise<CustomDomainFailure | null> {
    dropRunningCheck();
    saving.value = true;
    try {
      settings.value = (await apiClient.dpp.customDomain.set({ hostname })).data;
    } catch (error) {
      console.error("Failed to reserve the custom domain", error);
      return customDomainFailureOf(error);
    } finally {
      saving.value = false;
    }
    void checkInBackground();
    return null;
  }

  /** Answers whether the domain is removed. */
  async function remove(): Promise<boolean> {
    dropRunningCheck();
    saving.value = true;
    try {
      await apiClient.dpp.customDomain.remove();
    } catch (error) {
      console.error("Failed to remove the custom domain", error);
      return false;
    } finally {
      saving.value = false;
    }
    if (settings.value) {
      settings.value = { ...settings.value, customDomain: null, checks: null };
    }
    return true;
  }

  const visibility = useDocumentVisibility();
  const { pause, resume } = useIntervalFn(
    () => {
      if (visibility.value === "visible") {
        void checkInBackground();
      }
    },
    CHECK_INTERVAL_MS,
    { immediate: false },
  );
  watch(isPending, (pending) => (pending ? resume() : pause()));

  return {
    settings: shallowReadonly(settings),
    isEnabled,
    customDomain,
    isActive,
    checking: readonly(checking),
    saving: readonly(saving),
    load,
    reserve,
    remove,
    checkNow,
  };
}
