<script lang="ts" setup>
import type { AccessCodeDto } from "@open-dpp/dto";
import { Message } from "primevue";
import { useConfirm } from "primevue/useconfirm";
import { computed, defineAsyncComponent, onMounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import AccessCodeTable from "../../components/admin/challenge-mode/AccessCodeTable.vue";
import ChallengeLinksCard from "../../components/admin/challenge-mode/ChallengeLinksCard.vue";
import IssuedAccessCodeDialog from "../../components/admin/challenge-mode/IssuedAccessCodeDialog.vue";
import { useChallengeModeAdmin } from "../../composables/challenge-mode-admin.ts";
import { useWatchedReplay } from "../../composables/watched-replay.ts";
import { makeAccessCode } from "../../lib/access-code.ts";
import { makeChallenge } from "../../lib/challenge.ts";

// rrweb's player loads only once a Replay is watched
const ReplayDialog = defineAsyncComponent(
  () => import("../../components/admin/challenge-mode/ReplayDialog.vue"),
);

const { t, locale } = useI18n();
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
  deleteReplay,
} = useChallengeModeAdmin();
const { watched, close: closeReplay, leaveUnwatchableAddress } = useWatchedReplay(accessCodes);

const issuedChallenge = computed(() =>
  challenges.value.find((challenge) => challenge.id === issued.value?.challengeId),
);
const watchedChallengeTitle = computed(() => {
  const challenge = challenges.value.find((c) => c.id === watched.value?.challengeId);
  return challenge ? makeChallenge(challenge).titleIn(locale.value) : "";
});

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

function confirmDeleteReplay(accessCode: AccessCodeDto) {
  const session = accessCode.challengeSession;
  if (!session) return;
  confirm.require({
    header: t("challengeMode.admin.deleteReplay.header"),
    message: t("challengeMode.admin.deleteReplay.message", { name: session.participantName }),
    icon: "pi pi-info-circle",
    rejectProps: { label: t("common.cancel"), severity: "secondary", outlined: true },
    // outlined: a filled danger button falls below AA contrast, as the dock's deletion found
    acceptProps: {
      label: t("challengeMode.admin.deleteReplay.confirm"),
      severity: "danger",
      outlined: true,
    },
    accept: async () => {
      if (await deleteReplay(session.id)) closeReplay();
    },
  });
}

// once the list is there, an address naming nothing watchable leads back to the page
watch(watched, leaveUnwatchableAddress);
onMounted(async () => {
  await load();
  leaveUnwatchableAddress();
});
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
      @delete-replay="confirmDeleteReplay"
    />
    <IssuedAccessCodeDialog :issued="issued" :challenge="issuedChallenge" @close="closeIssued" />
    <ReplayDialog
      v-if="watched"
      :key="watched.challengeSession.id"
      :access-code="watched"
      :challenge-title="watchedChallengeTitle"
      @close="closeReplay"
      @delete-replay="confirmDeleteReplay(watched)"
    />
  </section>
</template>
