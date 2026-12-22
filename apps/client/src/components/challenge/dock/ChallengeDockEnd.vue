<script setup lang="ts">
// How the Challenge Session ended: the closing line after the last Task, else one line.
import type { ChallengeProgressDto } from "@open-dpp/dto";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { makeChallengeProgress } from "../../../lib/challenge-progress.ts";

const props = defineProps<{ progress: ChallengeProgressDto }>();

const { t } = useI18n();
const progress = computed(() => makeChallengeProgress(props.progress));
</script>

<template>
  <div class="flex flex-col gap-1" data-testid="challenge-dock-end">
    <template v-if="progress.endKind() === 'finished'">
      <p class="text-ink flex items-center gap-2 text-sm font-semibold">
        <i class="pi pi-flag-fill text-primary-500" aria-hidden="true" />
        {{ t("challengeMode.dock.lastTask") }}
      </p>
      <p class="text-ink text-sm">{{ t("challengeMode.dock.thanks") }}</p>
      <p class="text-ink-muted text-xs tabular-nums">
        {{ t("challengeMode.dock.summary", progress.outcomeCounts()) }}
      </p>
    </template>
    <p v-else-if="progress.endKind() === 'withdrawn'" class="text-ink text-sm">
      {{ t("challengeMode.dock.withdrawn") }}
    </p>
    <p v-else class="text-ink text-sm">{{ t("challengeMode.dock.ended") }}</p>
  </div>
</template>
