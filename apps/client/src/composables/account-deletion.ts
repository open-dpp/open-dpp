import { useToast } from "primevue/usetoast";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { authClient } from "../auth-client.ts";
import apiClient from "../lib/api-client.ts";
import { useIndexStore } from "../stores";
import { HTTPCode } from "../stores/http-codes.ts";
import { useOrganizationsStore } from "../stores/organizations.ts";
import { useUserStore } from "../stores/user.ts";

const DELETED_TOAST_LIFE_MS = 6000;

export type AccountDeletionOutcome = "deleted" | "wrongPassword" | "rateLimited" | "failed";

function failureOf(error: unknown): Exclude<AccountDeletionOutcome, "deleted"> {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === HTTPCode.BAD_REQUEST) {
    // the password is the only input, and it reached the server non-empty
    return "wrongPassword";
  }
  if (status === HTTPCode.TOO_MANY_REQUESTS) {
    return "rateLimited";
  }
  return "failed";
}

/**
 * The signed-in user deletes their own account. Once it is gone, the client forgets the user,
 * like after a sign-out, and opens the sign-in page.
 */
export function useAccountDeletion() {
  const { t } = useI18n();
  const router = useRouter();
  // the sign-in page has no notification area of the app; the PrimeVue toast shows on every page
  const toast = useToast();
  const indexStore = useIndexStore();
  const userStore = useUserStore();
  const organizationsStore = useOrganizationsStore();

  async function deleteAccount(password: string): Promise<AccountDeletionOutcome> {
    try {
      await apiClient.dpp.users.deleteAccount({ password });
    } catch (error) {
      return failureOf(error);
    }
    indexStore.selectOrganization(null);
    userStore.reset();
    organizationsStore.reset();
    // better-auth's session store refetches and finds no session, like after a sign-out
    authClient.$store.notify("$sessionSignal");
    await router.push("/signin");
    toast.add({
      severity: "success",
      summary: t("user.deleteAccount.deleted"),
      life: DELETED_TOAST_LIFE_MS,
    });
    return "deleted";
  }

  return { deleteAccount };
}
