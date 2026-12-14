<script lang="ts" setup>
import { PlusCircleIcon } from "@heroicons/vue/20/solid";
import { onMounted } from "vue";

import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useIndexStore } from "../../stores";
import { useOrganizationsStore } from "../../stores/organizations";
import { storeToRefs } from "pinia";
import {
  OrganizationCreationAccess,
  useInstanceSettingsStore,
} from "../../stores/instance-settings.ts";

const organizationsStore = useOrganizationsStore();
const indexStore = useIndexStore();
const router = useRouter();
const { t } = useI18n();

const instanceSettingsStore = useInstanceSettingsStore();
const { organizationCreationAccess } = storeToRefs(instanceSettingsStore);

onMounted(async () => {
  await instanceSettingsStore.fetchPublicSettings({
    errorMessage: t("organizations.admin.instanceSettings.errorLoading"),
  });
});

function setOrganization(organizationId: string) {
  indexStore.selectOrganization(organizationId);
  router.push("/");
}
</script>

<template>
  <div class="flex items-center justify-center gap-2">
    <Select
      v-if="organizationsStore.organizations.length > 1"
      class="w-full"
      :model-value="indexStore.selectedOrganization"
      @update:model-value="setOrganization($event)"
      :options="organizationsStore.organizations"
      optionLabel="name"
      optionValue="id"
    ></Select>
    <!-- Also offered while the email address still has to be verified: the view says how. -->
    <RouterLink
      v-if="organizationCreationAccess !== OrganizationCreationAccess.DISABLED"
      to="/organizations/create?hideInvitations=true"
      tag="button"
      type="button"
      class="bg-primary-500 hover:bg-primary-600 flex items-center rounded-sm p-2 text-white"
    >
      <PlusCircleIcon class="size-5" />
      <span v-if="organizationsStore.organizations.length <= 1" class="text-md pl-1">{{
        t("organizations.new")
      }}</span>
    </RouterLink>
  </div>
</template>
