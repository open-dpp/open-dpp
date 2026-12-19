<script setup lang="ts">
// PROTOTYPE (wayfinder #1420), variant B "Corner card".
// Out of the way until needed: a small launcher in the bottom-right corner shows only the counter.
// It opens into a floating card (above overlays) with the active Task first, set like a dossier
// section with the 3px accent rule. The card opens by itself at the start and when a Task ends.
// On small screens the card becomes a bottom sheet.
import Button from "primevue/button";
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";
import PrototypeActiveTask from "./PrototypeActiveTask.vue";
import PrototypeBrief from "./PrototypeBrief.vue";
import PrototypeClock from "./PrototypeClock.vue";
import PrototypeFinished from "./PrototypeFinished.vue";
import PrototypeRatingForm from "./PrototypeRatingForm.vue";
import PrototypeRecordingLine from "./PrototypeRecordingLine.vue";
import PrototypeTaskHistory from "./PrototypeTaskHistory.vue";
import type { PrototypeFrame } from "./prototype-frame.ts";

defineProps<{ frame: PrototypeFrame }>();

const {
  state,
  challenge,
  total,
  currentNumber,
  ratingPending,
  finished,
  label,
  text,
  setExpanded,
} = usePrototypeChallenge();
</script>

<template>
  <div data-prototype="challenge-corner">
    <button
      v-if="!state.expanded"
      type="button"
      class="border-rule bg-surface text-ink hover:bg-surface-recessed focus-visible:outline-primary-500 fixed right-4 bottom-4 z-[1200] flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-semibold shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1),0_2px_4px_-2px_rgba(0,0,0,0.1)] focus-visible:outline-2 focus-visible:outline-offset-2"
      :aria-label="`${text(challenge.title)}: ${label('taskOf', { n: currentNumber, total })}. ${label('showTasks')}`"
      aria-expanded="false"
      @click="setExpanded(true)"
    >
      <i class="pi pi-flag text-primary-500" aria-hidden="true" />
      <span class="tabular-nums">{{ label("taskOf", { n: currentNumber, total }) }}</span>
      <i class="pi pi-chevron-up text-ink-muted text-xs" aria-hidden="true" />
    </button>

    <section
      v-else
      class="border-rule bg-surface fixed inset-x-0 bottom-0 z-[1200] flex max-h-[80vh] flex-col rounded-t-xl border shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1),0_2px_4px_-2px_rgba(0,0,0,0.1)] sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-h-[calc(100vh-6rem)] sm:w-[24rem] sm:rounded-xl"
      :aria-label="text(challenge.title)"
    >
      <header class="border-rule flex items-center gap-2 border-b px-5 py-3">
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-ink-muted truncate text-xs font-semibold tracking-[0.08em] uppercase">
            {{ text(challenge.title) }}
          </span>
          <span class="text-ink text-sm font-semibold tabular-nums">
            {{ label("taskOf", { n: currentNumber, total }) }}
          </span>
        </div>
        <Button
          icon="pi pi-minus"
          :aria-label="label('hideTasks')"
          v-tooltip.left="label('hideTasks')"
          severity="secondary"
          text
          size="small"
          @click="setExpanded(false)"
        />
      </header>

      <div class="flex flex-col gap-4 overflow-y-auto px-5 py-4">
        <div class="border-primary-500 border-l-[3px] pl-4">
          <PrototypeRatingForm v-if="ratingPending" :key="state.outcomes.length" />
          <PrototypeFinished v-else-if="finished" />
          <PrototypeActiveTask v-else />
        </div>
        <PrototypeBrief :initially-open="state.outcomes.length === 0" />
        <PrototypeTaskHistory v-if="state.outcomes.length > 0 || !finished" />
      </div>

      <footer
        class="border-rule bg-surface-recessed flex flex-col gap-3 border-t px-5 py-3 sm:rounded-b-xl"
      >
        <PrototypeClock />
        <PrototypeRecordingLine />
      </footer>
    </section>
  </div>
</template>
