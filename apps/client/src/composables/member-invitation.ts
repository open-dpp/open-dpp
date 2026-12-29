import type { OrganizationDto } from "@open-dpp/api-client";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { z } from "zod";
import apiClient from "../lib/api-client.ts";
import { HTTPCode } from "../stores/http-codes.ts";
import { useLimitNotification } from "./limit-notification.ts";

/** Invites somebody, by email, to become a Member of one Organization. */
export function useMemberInvitation(onSuccess: () => void) {
  const { t } = useI18n();
  const { notifyIfLimitReached } = useLimitNotification();
  const visible = ref(false);
  const loading = ref(false);
  const errors = ref<string[]>([]);
  const success = ref(false);
  const organizationId = ref<string | null>(null);
  const email = ref("");
  const emailError = ref("");

  function open(id: string) {
    organizationId.value = id;
    email.value = "";
    success.value = false;
    visible.value = true;
    errors.value = [];
    emailError.value = "";
  }

  async function invite() {
    if (!organizationId.value) {
      return;
    }

    errors.value = [];
    emailError.value = "";

    if (!z.email().safeParse(email.value).success) {
      emailError.value = t("common.form.email.invalid");
      return;
    }

    try {
      loading.value = true;
      const response = await apiClient.dpp.organizations.inviteUser(
        email.value,
        organizationId.value,
      );
      if (response.status === HTTPCode.CREATED) {
        success.value = true;
        onSuccess();
        visible.value = false;
      } else {
        errors.value.push(t("common.errorOccurred"));
      }
    } catch (error) {
      if (!notifyIfLimitReached(error)) {
        errors.value.push(t("common.errorOccurred"));
      }
    } finally {
      loading.value = false;
    }
  }

  return { visible, loading, errors, success, email, emailError, open, invite };
}

/** Invites an existing User into an Organization picked from a list. */
export function useOrganizationAssignment() {
  const { t } = useI18n();
  const { notifyIfLimitReached } = useLimitNotification();
  const visible = ref(false);
  const loading = ref(false);
  const userEmail = ref<string | null>(null);
  const selectedOrganizationId = ref<string | null>(null);
  const loadingOrganizations = ref(true);
  const errors = ref<string[]>([]);
  const success = ref(false);
  const organizations = ref<OrganizationDto[]>([]);

  function open(email: string) {
    userEmail.value = email;
    success.value = false;
    errors.value = [];
    selectedOrganizationId.value = null;
    visible.value = true;
  }

  async function fetchOrganizations() {
    try {
      const { data } = await apiClient.dpp.organizations.getMemberOrganizations();
      organizations.value = data;
    } catch {
      errors.value.push(t("common.errorOccurred"));
    } finally {
      loadingOrganizations.value = false;
    }
  }

  async function invite() {
    if (!selectedOrganizationId.value || !userEmail.value) {
      return;
    }

    success.value = false;
    errors.value = [];

    try {
      loading.value = true;
      await apiClient.dpp.organizations.inviteUser(userEmail.value, selectedOrganizationId.value);
      success.value = true;
      visible.value = false;
    } catch (error) {
      if (!notifyIfLimitReached(error)) {
        errors.value.push(t("organizations.admin.inviteToOrganizationDialog.error"));
      }
    } finally {
      loading.value = false;
    }
  }

  return {
    visible,
    loading,
    userEmail,
    selectedOrganizationId,
    loadingOrganizations,
    errors,
    success,
    organizations,
    open,
    fetchOrganizations,
    invite,
  };
}
