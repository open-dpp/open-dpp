<script setup lang="ts">
// PROTOTYPE (wayfinder #1420), variant D "In the top bar".
// Part of the product's own chrome: a button in the back office's top bar, next to the user name,
// shows the counter (and the goal from xl up) and opens a popover like the profile menu does. The
// sign-in pages and the public passport view have no such top bar; there the same button floats
// at the top right, below the passport's Menubar. The popover opens by itself when a Task ends.
import Button from "primevue/button";
import Popover from "primevue/popover";
import { nextTick, onMounted, useTemplateRef, watch } from "vue";
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";
import PrototypeActiveTask from "./PrototypeActiveTask.vue";
import PrototypeBrief from "./PrototypeBrief.vue";
import PrototypeClock from "./PrototypeClock.vue";
import PrototypeFinished from "./PrototypeFinished.vue";
import PrototypeRatingForm from "./PrototypeRatingForm.vue";
import PrototypeRecordingLine from "./PrototypeRecordingLine.vue";
import PrototypeTaskHistory from "./PrototypeTaskHistory.vue";
import type { PrototypeFrame } from "./prototype-frame.ts";

const { frame } = defineProps<{ frame: PrototypeFrame }>();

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
  setExpanded,
} = usePrototypeChallenge();

const popover = useTemplateRef<InstanceType<typeof Popover>>("popover");
const trigger = useTemplateRef<HTMLElement>("trigger");

function open() {
  if (trigger.value) popover.value?.show(new Event("click"), trigger.value);
}

onMounted(() => {
  if (state.value.expanded) nextTick(open);
});
watch(
  () => state.value.expanded,
  (expanded) => (expanded ? open() : popover.value?.hide()),
);
</script>

<template>
  <div
    data-prototype="challenge-topbar"
    :class="{
      'fixed top-4 right-4 z-[1200]': frame === 'auth',
      'fixed top-[4.75rem] right-4 z-[1200]': frame === 'passport',
    }"
  >
    <button
      ref="trigger"
      type="button"
      class="text-ink hover:bg-surface-recessed focus-visible:outline-primary-500 relative flex h-10 max-w-full items-center gap-2 rounded-md px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
      :class="
        frame === 'back-office'
          ? 'border-rule bg-surface-recessed border'
          : 'border-rule bg-surface border shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1),0_2px_4px_-2px_rgba(0,0,0,0.1)]'
      "
      :aria-label="`${text(challenge.title)}: ${label('taskOf', { n: currentNumber, total })}`"
      aria-haspopup="dialog"
      :aria-expanded="state.expanded"
      @click="setExpanded(!state.expanded)"
    >
      <i class="pi pi-flag text-primary-500" aria-hidden="true" />
      <span class="hidden tabular-nums sm:inline">{{
        label("taskOf", { n: currentNumber, total })
      }}</span>
      <span class="tabular-nums sm:hidden">{{ currentNumber }}/{{ total }}</span>
      <template v-if="frame === 'back-office' && activeTask">
        <span class="bg-rule hidden h-4 w-px xl:block" aria-hidden="true" />
        <span class="hidden max-w-[22rem] truncate font-normal xl:block">{{
          text(activeTask.goal)
        }}</span>
      </template>
      <i class="pi pi-chevron-down text-ink-muted text-xs" aria-hidden="true" />
      <span
        v-if="ratingPending"
        class="bg-primary-500 absolute -top-1 -right-1 size-2.5 rounded-full border-2 border-white"
        aria-hidden="true"
      />
    </button>

    <Popover ref="popover" @hide="setExpanded(false)">
      <section
        class="flex w-[min(24rem,calc(100vw-3rem))] flex-col gap-4"
        :aria-label="text(challenge.title)"
      >
        <div class="flex items-start gap-2">
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="text-ink-muted text-xs font-semibold tracking-[0.08em] uppercase">
              {{ text(challenge.title) }}
            </span>
            <span class="text-ink text-sm font-semibold tabular-nums">
              {{ label("taskOf", { n: currentNumber, total }) }}
            </span>
          </div>
          <Button
            icon="pi pi-times"
            :aria-label="label('hideTasks')"
            severity="secondary"
            text
            size="small"
            @click="setExpanded(false)"
          />
        </div>
        <div class="border-primary-500 border-l-[3px] pl-4">
          <PrototypeRatingForm v-if="ratingPending" :key="state.outcomes.length" />
          <PrototypeFinished v-else-if="finished" />
          <PrototypeActiveTask v-else />
        </div>
        <PrototypeBrief :initially-open="state.outcomes.length === 0" />
        <PrototypeTaskHistory />
        <div class="border-rule flex flex-col gap-3 border-t pt-3">
          <PrototypeClock />
          <PrototypeRecordingLine />
        </div>
      </section>
    </Popover>
  </div>
</template>
