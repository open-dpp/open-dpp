<script setup lang="ts">
// What the bar says next to the counter: the goal, the rating question, or how the session ended.
import type { ChallengeProgressDto } from "@open-dpp/dto";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useChallengeLanguage } from "../../../composables/challenge-language.ts";
import { makeChallengeProgress } from "../../../lib/challenge-progress.ts";

const props = defineProps<{ progress: ChallengeProgressDto }>();

const { t } = useI18n();
const language = useChallengeLanguage();

const progress = computed(() => makeChallengeProgress(props.progress));
const currentTask = computed(() => progress.value.currentTask());
const endLine = computed(() => {
  switch (progress.value.endKind()) {
    case "withdrawn":
      return t("challengeMode.dock.withdrawn");
    case "finished": {
      const summary = t("challengeMode.dock.summary", progress.value.outcomeCounts());
      return `${t("challengeMode.dock.lastTask")} · ${summary}`;
    }
    case "ended":
      return t("challengeMode.dock.ended");
    default:
      return undefined;
  }
});
</script>

<template>
  <p class="text-ink line-clamp-2 min-w-0 flex-1 text-sm sm:line-clamp-1">
    <template v-if="endLine">{{ endLine }}</template>
    <template v-else-if="currentTask?.state === 'awaiting-rating'">
      <i class="pi pi-check-circle text-status-success mr-1" aria-hidden="true" />
      {{ t("challengeMode.dock.taskDone", { n: progress.numberOf(currentTask) }) }}.
      {{ t("challengeMode.dock.ratingQuestion") }}
    </template>
    <template v-else-if="currentTask">{{ progress.goalIn(currentTask, language) }}</template>
  </p>
</template>
