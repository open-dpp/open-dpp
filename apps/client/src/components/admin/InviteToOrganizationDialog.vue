<script lang="ts" setup>
import { BuildingOfficeIcon } from "@heroicons/vue/24/outline";
import Button from "primevue/button";
import Message from "primevue/message";
import Select from "primevue/select";
import { Dialog } from "primevue";
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useOrganizationAssignment } from "../../composables/member-invitation.ts";
import RingLoader from "../navigation/RingLoader.vue";

const { t } = useI18n();
const {
  visible,
  loading,
  userEmail,
  selectedOrganizationId,
  loadingOrganizations,
  errors,
  success,
  organizations,
  open: openInviteDialog,
  fetchOrganizations,
  invite: inviteToOrganization,
} = useOrganizationAssignment();

onMounted(fetchOrganizations);

defineExpose({
  openInviteDialog,
});
</script>

<template>
  <Dialog
    v-model:visible="visible"
    :header="t('organizations.admin.inviteToOrganizationDialog.title')"
    modal
  >
    <div>
      <div class="mx-auto flex size-12 items-center justify-center rounded-full bg-blue-100">
        <BuildingOfficeIcon aria-hidden="true" class="size-6 text-blue-600" />
      </div>
      <div class="mt-3 text-center sm:mt-5">
        <p class="mt-1 text-sm text-gray-500">
          {{ userEmail }}
        </p>
        <div v-if="success" class="mt-3">
          <div class="text-sm text-green-600">
            {{ t("organizations.admin.inviteToOrganizationDialog.success") }}
          </div>
          <button
            class="mt-3 rounded-md bg-green-600 px-3 py-2 text-sm font-semibold text-white shadow-xs hover:bg-green-700 focus:ring-2 focus:ring-green-500 focus:ring-offset-2 focus:outline-hidden"
            type="button"
            @click="visible = false"
          >
            {{ t("common.close") }}
          </button>
        </div>
        <div v-else-if="loadingOrganizations" class="mt-3">
          <RingLoader class="mx-auto w-fit" />
        </div>
        <div v-else class="mt-3">
          <form class="flex flex-col gap-4" @submit.prevent="inviteToOrganization">
            <div v-if="errors.length" class="flex flex-col gap-1">
              <Message v-for="error in errors" :key="error" severity="error" :closable="false">
                {{ error }}
              </Message>
            </div>

            <Select
              v-model="selectedOrganizationId"
              :options="organizations"
              option-label="name"
              option-value="id"
              :placeholder="t('organizations.admin.inviteToOrganizationDialog.selectOrganization')"
              class="w-full"
            />

            <Button
              :label="t('organizations.admin.inviteToOrganizationDialog.invite')"
              type="submit"
              :loading="loading"
              :disabled="!selectedOrganizationId"
              class="w-full"
            />
          </form>
        </div>
      </div>
    </div>
  </Dialog>
</template>
