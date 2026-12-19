<script setup lang="ts">
// PROTOTYPE (wayfinder #1420), variant A "Dock at the bottom edge".
// The goal is never hidden: a docked bar along the bottom edge of every frame always shows the
// counter and the goal. It sits below overlays (drawers and dialogs cover it), like the top bar.
// Expanding opens a sheet above the bar with the scenario, the finished Tasks and every action.
import Button from "primevue/button";
import { onBeforeUnmount, onMounted } from "vue";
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
  activeTask,
  ratingPending,
  finished,
  label,
  text,
  markDone,
  setExpanded,
  doneCount,
  givenUpCount,
} = usePrototypeChallenge();

// the dock takes its height from the page instead of covering its last lines
onMounted(() => (document.body.style.paddingBottom = "4rem"));
onBeforeUnmount(() => (document.body.style.paddingBottom = ""));
</script>

<template>
  <div
    class="fixed inset-x-0 bottom-0 z-40"
    :class="{ 'lg:left-72': frame === 'back-office' }"
    data-prototype="challenge-dock"
  >
    <div
      v-if="state.expanded"
      id="challenge-dock-sheet"
      class="border-rule bg-surface max-h-[70vh] overflow-y-auto border-t shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]"
    >
      <div class="mx-auto grid max-w-4xl gap-6 px-4 py-6 sm:px-6 md:grid-cols-2 lg:px-8">
        <div class="flex flex-col gap-3">
          <PrototypeBrief :initially-open="state.outcomes.length === 0" />
          <PrototypeTaskHistory />
        </div>
        <div class="flex flex-col gap-4">
          <PrototypeRatingForm v-if="ratingPending" :key="state.outcomes.length" />
          <PrototypeFinished v-else-if="finished" />
          <PrototypeActiveTask v-else />
          <div class="border-rule flex flex-col gap-4 border-t pt-4">
            <PrototypeClock />
            <PrototypeRecordingLine />
          </div>
        </div>
      </div>
    </div>

    <div
      class="border-rule bg-surface flex h-16 items-center gap-3 border-t px-4 sm:gap-4 sm:px-6 lg:px-8"
      :class="{ 'shadow-[0_-1px_2px_0_rgba(0,0,0,0.05)]': !state.expanded }"
    >
      <div class="flex shrink-0 flex-col">
        <span
          class="text-ink-muted hidden text-xs font-semibold tracking-[0.08em] uppercase sm:block"
        >
          {{ text(challenge.title) }}
        </span>
        <span class="text-ink hidden text-sm font-semibold tabular-nums sm:block">
          {{ label("taskOf", { n: currentNumber, total }) }}
        </span>
        <span class="text-ink text-sm font-semibold tabular-nums sm:hidden">
          {{ currentNumber }}/{{ total }}
        </span>
      </div>
      <span class="bg-rule h-8 w-px shrink-0" aria-hidden="true" />
      <p class="text-ink line-clamp-2 min-w-0 flex-1 text-sm sm:line-clamp-1">
        <template v-if="ratingPending">
          <i class="pi pi-check-circle text-status-success mr-1" aria-hidden="true" />
          {{ label("taskDone", { n: currentNumber }) }}. {{ label("ratingQuestion") }}
        </template>
        <template v-else-if="finished">
          {{ label("allDoneTitle") }} ·
          {{ label("summary", { done: doneCount, givenUp: givenUpCount }) }}
        </template>
        <template v-else-if="activeTask">{{ text(activeTask.goal) }}</template>
      </p>
      <Button
        v-if="activeTask?.completedBy === 'participant'"
        :label="label('markDone')"
        icon="pi pi-check"
        size="small"
        class="hidden shrink-0 sm:inline-flex"
        @click="markDone"
      />
      <Button
        :icon="state.expanded ? 'pi pi-chevron-down' : 'pi pi-chevron-up'"
        :aria-label="state.expanded ? label('hideTasks') : label('showTasks')"
        v-tooltip.top="state.expanded ? label('hideTasks') : label('showTasks')"
        :aria-expanded="state.expanded"
        aria-controls="challenge-dock-sheet"
        severity="secondary"
        text
        class="shrink-0"
        @click="setExpanded(!state.expanded)"
      />
    </div>
  </div>
</template>
