<script lang="ts" setup>
import type { AccessCodeDto } from "@open-dpp/dto";
import { Message } from "primevue";
import { useConfirm } from "primevue/useconfirm";
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import AccessCodeTable from "../../components/admin/challenge-mode/AccessCodeTable.vue";
import ChallengeLinksCard from "../../components/admin/challenge-mode/ChallengeLinksCard.vue";
import IssuedAccessCodeDialog from "../../components/admin/challenge-mode/IssuedAccessCodeDialog.vue";
import { useChallengeModeAdmin } from "../../composables/challenge-mode-admin.ts";
import { makeAccessCode } from "../../lib/access-code.ts";

const { t } = useI18n();
const confirm = useConfirm();
const {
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
} = useChallengeModeAdmin();

const issuedChallenge = computed(() =>
  challenges.value.find((challenge) => challenge.id === issued.value?.challengeId),
);

function confirmDelete(accessCode: AccessCodeDto) {
  confirm.require({
    header: t("challengeMode.admin.delete.header", {
      code: makeAccessCode(accessCode).maskedCode(),
    }),
    message: t("challengeMode.admin.delete.message"),
    icon: "pi pi-info-circle",
    rejectProps: { label: t("common.cancel"), severity: "secondary", outlined: true },
    acceptProps: { label: t("challengeMode.admin.delete.confirm"), severity: "danger" },
    accept: () => remove(accessCode),
  });
}

onMounted(load);
</script>

<template>
  <section class="flex flex-col gap-4 p-3">
    <h1 class="text-xl font-bold">{{ t("challengeMode.admin.title") }}</h1>
    <Message v-if="settingsLoaded && !enabled" severity="info" :closable="false">
      {{ t("challengeMode.admin.modeOff") }}
      <router-link
        :to="{ name: 'AdminSettingsView' }"
        class="font-semibold underline"
        data-testid="challenge-mode-settings-link"
      >
        {{ t("challengeMode.admin.openSettings") }}
      </router-link>
    </Message>
    <ChallengeLinksCard
      :challenges="challenges"
      :can-issue="settingsLoaded && enabled"
      :issuing-challenge-id="issuingChallengeId"
      @issue="issue"
    />
    <AccessCodeTable
      :access-codes="accessCodes"
      :challenges="challenges"
      :loading="loading"
      @delete="confirmDelete"
    />
    <IssuedAccessCodeDialog :issued="issued" :challenge="issuedChallenge" @close="closeIssued" />
  </section>
</template>
