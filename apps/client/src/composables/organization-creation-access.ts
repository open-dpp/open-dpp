import { useEventListener } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { computed, onScopeDispose, ref } from "vue";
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

  /** The window got the focus during a check, whose answer may predate the verification. */
  let focusedWhileChecking = false;
  const viewLeft = ref(false);
  onScopeDispose(() => {
    viewLeft.value = true;
  });
  // The session is in the store before the app mounts, so this is the user who opened the view
  const openedByUserId = userStore.user.id;
  /**
   * Nobody waits for the reply of a check any more, and taking it over would put a signed-out
   * user's data back into the store.
   */
  const userLoggedOutOrLeftView = computed(
    () => viewLeft.value || userStore.user.id !== openedByUserId,
  );

  const needsVerifiedEmail = () => access.value === OrganizationCreationAccess.NEEDS_VERIFIED_EMAIL;

  // Reads the user from the server and answers whether the reply was taken over. After a logout
  // or once the view is left the reply is dropped, an error included.
  async function readUser(): Promise<boolean> {
    try {
      const response = await apiClient.dpp.users.getMe();
      if (userLoggedOutOrLeftView.value) {
        return false;
      }
      userStore.setMe(response.data.user);
      return true;
    } catch (error) {
      if (!userLoggedOutOrLeftView.value) {
        errorHandlingStore.logErrorWithNotification(
          t("organizations.verifyEmailFirst.errorChecking"),
          error,
        );
      }
      return false;
    }
  }

  // The address may have been verified since the app loaded, e.g. through the mail's link in
  // another tab: read the user from the server. Answers whether the server was asked and replied.
  async function refreshVerification(): Promise<boolean> {
    if (!needsVerifiedEmail() || checking.value) {
      return false;
    }
    checking.value = true;
    try {
      let answered: boolean;
      do {
        focusedWhileChecking = false;
        answered = await readUser();
      } while (focusedWhileChecking && !userLoggedOutOrLeftView.value && needsVerifiedEmail());
      return answered;
    } finally {
      checking.value = false;
    }
  }

  // The user says the address is verified: when the server disagrees, they are told so
  async function recheck() {
    const answered = await refreshVerification();
    notVerifiedYet.value = answered && needsVerifiedEmail();
  }

  // Coming back from the mail client or from the tab the mail's link opened. A check that is
  // under way may have been answered before the verification, so one more follows it.
  useEventListener(window, "focus", () => {
    if (checking.value) {
      focusedWhileChecking = true;
      return;
    }
    void refreshVerification();
  });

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
