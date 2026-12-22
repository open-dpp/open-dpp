<script setup lang="ts">
// The ease rating of a completed Task (Single Ease Question, 1-5), before the next goal.
import type { TaskRatingRequestDto } from "@open-dpp/dto";
import Button from "primevue/button";
import SelectButton from "primevue/selectbutton";
import Textarea from "primevue/textarea";
import { computed, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useChallengeSessionStore } from "../../../stores/challenge-session.ts";

const { taskId, number } = defineProps<{ taskId: string; number: number }>();

const SCORES = [1, 2, 3, 4, 5];

const { t } = useI18n();
const session = useChallengeSessionStore();
const score = ref<number | null>(null);
const comment = ref("");
const questionId = useId();
const commentId = useId();
const trimmedComment = computed(() => comment.value.trim());
const canSend = computed(() => score.value !== null || trimmedComment.value !== "");

function send() {
  const rating: TaskRatingRequestDto = {
    outcome: "sent",
    ...(score.value === null ? {} : { score: score.value }),
    ...(trimmedComment.value === "" ? {} : { comment: trimmedComment.value }),
  };
  return session.rate(taskId, rating);
}
</script>

<template>
  <section
    class="flex flex-col gap-3"
    :aria-labelledby="questionId"
    data-testid="challenge-dock-rating"
  >
    <p class="text-ink flex items-center gap-2 text-sm font-semibold">
      <i class="pi pi-check-circle text-status-success" aria-hidden="true" />
      {{ t("challengeMode.dock.taskDone", { n: number }) }}
    </p>
    <p :id="questionId" class="text-ink text-sm">{{ t("challengeMode.dock.ratingQuestion") }}</p>
    <div class="flex flex-col gap-1">
      <SelectButton
        v-model="score"
        :options="SCORES"
        :aria-labelledby="questionId"
        size="small"
        class="w-full tabular-nums [&_.p-togglebutton]:flex-1"
      />
      <div class="text-ink-muted flex justify-between text-xs">
        <span>1 = {{ t("challengeMode.dock.ratingLow") }}</span>
        <span>5 = {{ t("challengeMode.dock.ratingHigh") }}</span>
      </div>
    </div>
    <div class="flex flex-col gap-1">
      <label :for="commentId" class="text-ink-muted text-xs font-semibold">
        {{ t("challengeMode.dock.ratingComment") }}
      </label>
      <Textarea :id="commentId" v-model="comment" rows="2" auto-resize class="w-full text-sm" />
    </div>
    <div class="flex items-center justify-end gap-2">
      <Button
        :label="t('challengeMode.dock.skip')"
        severity="secondary"
        text
        size="small"
        @click="session.rate(taskId, { outcome: 'skipped' })"
      />
      <Button
        :label="t('challengeMode.dock.send')"
        size="small"
        :disabled="!canSend"
        @click="send"
      />
    </div>
  </section>
</template>
