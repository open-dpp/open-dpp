<script setup lang="ts">
// PROTOTYPE (wayfinder #1420). The ease rating after a completed Task (Single Ease Question, 1-5).
import Button from "primevue/button";
import SelectButton from "primevue/selectbutton";
import Textarea from "primevue/textarea";
import { computed, ref, useId } from "vue";
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";

const { label, rate, ratingIndex } = usePrototypeChallenge();
const score = ref<number | null>(null);
const comment = ref("");
const questionId = useId();
const commentId = useId();
const SCORES = [1, 2, 3, 4, 5];
const canSend = computed(() => score.value !== null || comment.value.trim() !== "");
</script>

<template>
  <section class="flex flex-col gap-3" :aria-labelledby="questionId">
    <p class="text-ink flex items-center gap-2 text-sm font-semibold">
      <i class="pi pi-check-circle text-status-success" aria-hidden="true" />
      {{ label("taskDone", { n: ratingIndex + 1 }) }}
    </p>
    <p :id="questionId" class="text-ink text-sm">{{ label("ratingQuestion") }}</p>
    <div class="flex flex-col gap-1">
      <SelectButton
        v-model="score"
        :options="SCORES"
        :aria-labelledby="questionId"
        size="small"
        class="w-full tabular-nums [&_.p-togglebutton]:flex-1"
      />
      <div class="text-ink-muted flex justify-between text-xs">
        <span>1 = {{ label("ratingLow") }}</span>
        <span>5 = {{ label("ratingHigh") }}</span>
      </div>
    </div>
    <div class="flex flex-col gap-1">
      <label :for="commentId" class="text-ink-muted text-xs font-semibold">
        {{ label("ratingComment") }}
      </label>
      <Textarea :id="commentId" v-model="comment" rows="2" auto-resize class="w-full text-sm" />
    </div>
    <div class="flex items-center justify-end gap-2">
      <Button
        :label="label('skipRating')"
        severity="secondary"
        text
        size="small"
        @click="rate(null)"
      />
      <Button
        :label="label('send')"
        size="small"
        :disabled="!canSend"
        @click="rate({ score, comment: comment.trim() })"
      />
    </div>
  </section>
</template>
