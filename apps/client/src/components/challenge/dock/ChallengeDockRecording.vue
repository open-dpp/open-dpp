<script setup lang="ts">
// The recording: while the session runs a notice with "Stop and delete recording"; after the end
// when it will be deleted, with "Delete recording" and Close; after a deletion only Close.
import type { ChallengeProgressDto } from "@open-dpp/dto";
import Button from "primevue/button";
import { computed } from "vue";
import { I18nT, useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useChallengeDockWithdrawal } from "../../../composables/challenge-dock-withdrawal.ts";
import { makeChallengeProgress } from "../../../lib/challenge-progress.ts";
import { useChallengeSessionStore } from "../../../stores/challenge-session.ts";

const props = defineProps<{ progress: ChallengeProgressDto }>();

const { t, locale } = useI18n();
const router = useRouter();
const session = useChallengeSessionStore();
const { confirmWithdrawal } = useChallengeDockWithdrawal();

const progress = computed(() => makeChallengeProgress(props.progress));
const running = computed(() => progress.value.isRunning());
const deleted = computed(() => progress.value.endKind() === "withdrawn");
const deletionDate = computed(() =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: "long" }).format(
    new Date(props.progress.deletionDate),
  ),
);
const withdrawUrl = computed(
  () => new URL(router.resolve("/challenge/withdraw").href, window.location.origin).href,
);
</script>

<template>
  <div class="flex flex-col gap-2" data-testid="challenge-dock-recording">
    <div v-if="running" class="flex items-center justify-between gap-2">
      <span class="text-ink-muted flex items-center gap-2 text-xs">
        <span class="bg-status-danger size-2 shrink-0 rounded-full" aria-hidden="true" />
        {{ t("challengeMode.dock.recording") }}
      </span>
      <Button
        :label="t('challengeMode.dock.withdraw')"
        severity="secondary"
        text
        size="small"
        @click="confirmWithdrawal({ running: true })"
      />
    </div>
    <template v-else>
      <template v-if="!deleted">
        <p class="text-ink text-sm">
          {{ t("challengeMode.dock.recordingStopped", { date: deletionDate }) }}
        </p>
        <I18nT
          keypath="challengeMode.dock.deleteHint"
          tag="p"
          class="text-ink-muted text-sm"
          scope="global"
        >
          <template #withdrawUrl>
            <a :href="withdrawUrl" class="underline">{{ withdrawUrl }}</a>
          </template>
        </I18nT>
      </template>
      <div class="flex justify-end gap-2">
        <Button
          v-if="!deleted"
          :label="t('challengeMode.dock.deleteRecording')"
          severity="danger"
          outlined
          size="small"
          @click="confirmWithdrawal({ running: false })"
        />
        <Button
          :label="t('challengeMode.dock.close')"
          severity="secondary"
          size="small"
          @click="session.close()"
        />
      </div>
    </template>
  </div>
</template>
