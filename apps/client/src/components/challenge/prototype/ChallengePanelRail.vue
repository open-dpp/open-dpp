<script setup lang="ts">
// PROTOTYPE (wayfinder #1420), variant C "Rail on the right".
// A second sidebar, mirroring the navigation on the left: from lg up a docked column on the right
// edge that narrows the page instead of covering it. It holds the scenario, the Tasks as a
// numbered list (later Tasks as blank, numbered rows) and the clock. Collapsed, it shrinks to a
// slim rail of progress marks. It sits below overlays, so a drawer covers it. Below lg it is a
// drawer opened from a tab on the right edge.
import { useMediaQuery } from "@vueuse/core";
import Button from "primevue/button";
import Drawer from "primevue/drawer";
import { computed, onBeforeUnmount, watchEffect } from "vue";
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
  activeIndex,
  ratingPending,
  finished,
  label,
  text,
  setExpanded,
} = usePrototypeChallenge();

const isLarge = useMediaQuery("(min-width: 1024px)");
const drawerVisible = computed({
  get: () => !isLarge.value && state.value.expanded,
  set: (value: boolean) => setExpanded(value),
});

// one mark per Task: done, given up, active, or still hidden
const marks = computed(() =>
  challenge.value.tasks.map((_, index) => {
    const outcome = state.value.outcomes[index];
    if (outcome) return outcome.state;
    return index === activeIndex.value ? "active" : "hidden";
  }),
);

// the rail narrows the page from lg up
watchEffect(() => {
  document.body.style.paddingRight = isLarge.value
    ? state.value.expanded
      ? "20rem"
      : "3.5rem"
    : "";
});
onBeforeUnmount(() => (document.body.style.paddingRight = ""));
</script>

<template>
  <div data-prototype="challenge-rail">
    <template v-if="isLarge">
      <aside
        v-if="state.expanded"
        class="border-rule bg-surface fixed inset-y-0 right-0 z-40 flex w-80 flex-col border-l"
        :aria-label="text(challenge.title)"
      >
        <div class="border-rule flex h-16 shrink-0 items-center gap-2 border-b px-5">
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="text-ink-muted truncate text-xs font-semibold tracking-[0.08em] uppercase">
              {{ text(challenge.title) }}
            </span>
            <span class="text-ink text-sm font-semibold tabular-nums">
              {{ label("taskOf", { n: currentNumber, total }) }}
            </span>
          </div>
          <Button
            icon="pi pi-angle-double-right"
            :aria-label="label('hideTasks')"
            v-tooltip.left="label('hideTasks')"
            severity="secondary"
            text
            size="small"
            @click="setExpanded(false)"
          />
        </div>
        <div class="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          <PrototypeBrief initially-open />
          <PrototypeTaskHistory show-placeholders>
            <template #active>
              <li v-if="!finished" class="border-primary-500 my-2 border-l-[3px] py-1 pl-4">
                <PrototypeRatingForm v-if="ratingPending" :key="state.outcomes.length" />
                <PrototypeActiveTask v-else />
              </li>
            </template>
          </PrototypeTaskHistory>
          <PrototypeFinished v-if="finished" />
        </div>
        <div class="border-rule flex shrink-0 flex-col gap-3 border-t px-5 py-4">
          <PrototypeClock />
          <PrototypeRecordingLine />
        </div>
      </aside>

      <aside
        v-else
        class="border-rule bg-surface fixed inset-y-0 right-0 z-40 flex w-14 flex-col items-center gap-3 border-l py-3"
        :aria-label="text(challenge.title)"
      >
        <Button
          icon="pi pi-angle-double-left"
          :aria-label="label('showTasks')"
          v-tooltip.left="label('showTasks')"
          severity="secondary"
          text
          size="small"
          @click="setExpanded(true)"
        />
        <span class="text-ink text-xs font-semibold tabular-nums">
          {{ currentNumber }}/{{ total }}
        </span>
        <ol class="flex flex-col items-center gap-2" aria-hidden="true">
          <li v-for="(mark, index) in marks" :key="index">
            <i v-if="mark === 'done'" class="pi pi-check-circle text-status-success text-sm" />
            <i v-else-if="mark === 'given-up'" class="pi pi-minus-circle text-ink-muted text-sm" />
            <span
              v-else
              class="block size-3.5 rounded-full border-2"
              :class="mark === 'active' ? 'border-primary-500' : 'border-rule'"
            />
          </li>
        </ol>
        <span
          v-if="ratingPending"
          class="bg-primary-500 mt-1 size-2 rounded-full"
          :title="label('ratingQuestion')"
        />
      </aside>
    </template>

    <template v-else>
      <button
        v-if="!state.expanded"
        type="button"
        class="border-rule bg-surface text-ink fixed top-1/2 right-0 z-40 flex -translate-y-1/2 flex-col items-center gap-1 rounded-l-md border border-r-0 px-2 py-3 text-xs font-semibold shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1),0_2px_4px_-2px_rgba(0,0,0,0.1)]"
        :aria-label="`${label('taskOf', { n: currentNumber, total })}. ${label('showTasks')}`"
        @click="setExpanded(true)"
      >
        <i class="pi pi-flag text-primary-500" aria-hidden="true" />
        <span class="tabular-nums">{{ currentNumber }}/{{ total }}</span>
      </button>
      <Drawer
        v-model:visible="drawerVisible"
        position="right"
        :header="text(challenge.title)"
        class="!w-[min(20rem,100vw)]"
      >
        <div class="flex flex-col gap-4">
          <p class="text-ink text-sm font-semibold tabular-nums">
            {{ label("taskOf", { n: currentNumber, total }) }}
          </p>
          <PrototypeBrief />
          <PrototypeTaskHistory show-placeholders>
            <template #active>
              <li v-if="!finished" class="border-primary-500 my-2 border-l-[3px] py-1 pl-4">
                <PrototypeRatingForm v-if="ratingPending" :key="state.outcomes.length" />
                <PrototypeActiveTask v-else />
              </li>
            </template>
          </PrototypeTaskHistory>
          <PrototypeFinished v-if="finished" />
          <div class="border-rule flex flex-col gap-3 border-t pt-4">
            <PrototypeClock />
            <PrototypeRecordingLine />
          </div>
        </div>
      </Drawer>
    </template>
  </div>
</template>
