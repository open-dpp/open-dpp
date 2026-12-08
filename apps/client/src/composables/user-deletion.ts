import { useToast } from "primevue/usetoast";
import { useI18n } from "vue-i18n";
import { USER_DELETED_NOTICE_KEY } from "../const.ts";
import {
  type PasswordConfirmedChangeFailure,
  passwordConfirmedChangeFailureOf,
} from "../lib/api-error-mapping.ts";
import apiClient from "../lib/api-client.ts";
import { navigateTo } from "../lib/navigation.ts";
import { useIndexStore } from "../stores";

const SIGN_IN_PATH = "/signin";
const DELETED_TOAST_LIFE_MS = 6000;

export type UserDeletionOutcome = "deleted" | PasswordConfirmedChangeFailure;

/**
 * The signed-in User deletes themselves. Once they are gone, the sign-in page is loaded as a new
 * page, so nothing of the running application remembers them, and it shows the notice that
 * `useUserDeletedNotice` picks up.
 */
export function useUserDeletion() {
  const indexStore = useIndexStore();

  async function deleteSelf(password: string): Promise<UserDeletionOutcome> {
    try {
      await apiClient.dpp.users.deleteMe({ password });
    } catch (error) {
      // the password is the only input, and it reached the server non-empty
      return passwordConfirmedChangeFailureOf(error);
    }
    // the selected organization is remembered across page loads
    indexStore.selectOrganization(null);
    sessionStorage.setItem(USER_DELETED_NOTICE_KEY, "true");
    navigateTo(SIGN_IN_PATH);
    return "deleted";
  }

  return { deleteSelf };
}

/** Tells the User once, on the page that loads after their deletion, that their account is gone. */
export function useUserDeletedNotice() {
  const { t } = useI18n();
  const toast = useToast();

  function showOnce() {
    if (sessionStorage.getItem(USER_DELETED_NOTICE_KEY) === null) {
      return;
    }
    sessionStorage.removeItem(USER_DELETED_NOTICE_KEY);
    toast.add({
      severity: "success",
      summary: t("user.deleteAccount.deleted"),
      life: DELETED_TOAST_LIFE_MS,
    });
  }

  return { showOnce };
}
