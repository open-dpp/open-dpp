<script setup lang="ts">
// The sheet above the bar: the Brief and the finished Tasks on the left, the active Task, the
// Simulated Clock and the recording on the right.
import type { ChallengeProgressDto } from "@open-dpp/dto";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useChallengeLanguage } from "../../../composables/challenge-language.ts";
import { makeChallengeProgress } from "../../../lib/challenge-progress.ts";
import { useChallengeSessionStore } from "../../../stores/challenge-session.ts";
import ChallengeDockActiveTask from "./ChallengeDockActiveTask.vue";
import ChallengeDockBrief from "./ChallengeDockBrief.vue";
import ChallengeDockClock from "./ChallengeDockClock.vue";
import ChallengeDockEnd from "./ChallengeDockEnd.vue";
import ChallengeDockRating from "./ChallengeDockRating.vue";
import ChallengeDockRecording from "./ChallengeDockRecording.vue";
import ChallengeDockTaskHistory from "./ChallengeDockTaskHistory.vue";

const props = defineProps<{ progress: ChallengeProgressDto }>();

const { t } = useI18n();
const language = useChallengeLanguage();
const session = useChallengeSessionStore();

const progress = computed(() => makeChallengeProgress(props.progress));
const currentTask = computed(() => progress.value.currentTask());
</script>

<template>
  <div class="mx-auto grid max-w-4xl gap-6 px-4 py-6 sm:px-6 md:grid-cols-2 lg:px-8">
    <div class="flex flex-col gap-3">
      <ChallengeDockBrief
        :key="progress.sessionKey()"
        :brief="progress.briefIn(language)"
        :initially-open="progress.isAtTheStart()"
      />
      <ChallengeDockTaskHistory :progress="props.progress" />
    </div>
    <div class="flex flex-col gap-4">
      <ChallengeDockRating
        v-if="currentTask?.state === 'awaiting-rating'"
        :key="currentTask.id"
        :task-id="currentTask.id"
        :number="progress.numberOf(currentTask)"
      />
      <ChallengeDockActiveTask
        v-else-if="currentTask"
        :key="currentTask.id"
        :task="currentTask"
        :goal="progress.goalIn(currentTask, language)"
      />
      <ChallengeDockEnd v-else :progress="props.progress" />
      <p
        v-if="session.failed"
        class="text-status-danger text-sm"
        role="alert"
        data-testid="challenge-dock-failed"
      >
        {{ t("challengeMode.dock.failed") }}
      </p>
      <div class="border-rule flex flex-col gap-4 border-t pt-4">
        <!-- a moved clock means nothing after the end: the offset is back to 0 and moves get 409 -->
        <ChallengeDockClock v-if="progress.isRunning()" />
        <ChallengeDockRecording :progress="props.progress" />
      </div>
    </div>
  </div>
</template>
