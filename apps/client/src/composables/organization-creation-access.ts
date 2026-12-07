import { useEventListener } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import apiClient from "../lib/api-client.ts";
import { useErrorHandlingStore } from "../stores/error.handling.ts";
import {
  OrganizationCreationAccess,
  useInstanceSettingsStore,
} from "../stores/instance-settings.ts";
import { useUserStore } from "../stores/user.ts";
import { useUsersRepo } from "./users-repo.ts";

/** What the create-organization view shows to the signed-in user, and how it keeps that current. */
export function useOrganizationCreationAccess() {
  const { t } = useI18n();
  const instanceSettingsStore = useInstanceSettingsStore();
  const userStore = useUserStore();
  const errorHandlingStore = useErrorHandlingStore();
  const usersRepo = useUsersRepo();
  const { organizationCreationAccess: access } = storeToRefs(instanceSettingsStore);

  const loading = ref(true);
  const checking = ref(false);
  const resending = ref(false);
  /** The user said that their address is verified, and the server says it is not. */
  const notVerifiedYet = ref(false);
  /** The address the verification mail goes to; null while the user could not be loaded. */
  const email = computed(() => userStore.me?.email ?? null);

  // The address may have been verified since the app loaded, e.g. through the mail's link in
  // another tab: read the user from the server. Answers whether the server was asked and replied.
  async function refreshVerification(): Promise<boolean> {
    if (access.value !== OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL || checking.value) {
      return false;
    }
    checking.value = true;
    try {
      const response = await apiClient.dpp.users.getMe();
      userStore.setMe(response.data.user);
      return true;
    } catch (error) {
      errorHandlingStore.logErrorWithNotification(
        t("organizations.verifyEmailFirst.errorChecking"),
        error,
      );
      return false;
    } finally {
      checking.value = false;
    }
  }

  // The user says the address is verified: when the server disagrees, they are told so
  async function recheck() {
    const answered = await refreshVerification();
    notVerifiedYet.value =
      answered && access.value === OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL;
  }

  // Coming back from the mail client or from the tab the mail's link opened
  useEventListener(window, "focus", refreshVerification);

  // The mail's link brings the user back to this view
  async function resendVerificationEmail() {
    if (resending.value) {
      return;
    }
    resending.value = true;
    try {
      await usersRepo.resendMyVerificationEmail(window.location.pathname + window.location.search);
    } finally {
      resending.value = false;
    }
  }

  async function load() {
    loading.value = true;
    try {
      await instanceSettingsStore.fetchPublicSettings({
        errorMessage: t("organizations.admin.instanceSettings.errorLoading"),
      });
      await refreshVerification();
    } finally {
      loading.value = false;
    }
  }

  return {
    access,
    loading,
    checking,
    resending,
    notVerifiedYet,
    email,
    load,
    recheck,
    resendVerificationEmail,
  };
}
