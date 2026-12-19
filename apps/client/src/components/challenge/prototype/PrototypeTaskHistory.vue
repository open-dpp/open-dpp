<script setup lang="ts">
// PROTOTYPE (wayfinder #1420). Finished Tasks stay visible; later Tasks are only counted.
import { computed } from "vue";
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";

const { showPlaceholders = false } = defineProps<{ showPlaceholders?: boolean }>();

const { state, challenge, hiddenCount, activeIndex, label, text } = usePrototypeChallenge();

const finished = computed(() =>
  state.value.outcomes.map((outcome, index) => ({
    number: index + 1,
    goal: text(challenge.value.tasks[index]!.goal),
    outcome,
  })),
);
const firstHiddenNumber = computed(
  () => state.value.outcomes.length + (activeIndex.value >= 0 ? 2 : 1),
);
</script>

<template>
  <ol class="flex flex-col">
    <li
      v-for="item in finished"
      :key="item.number"
      class="border-rule flex gap-2 border-b py-2 text-sm last:border-b-0"
    >
      <i
        :class="
          item.outcome.state === 'done'
            ? 'pi pi-check-circle text-status-success'
            : 'pi pi-minus-circle text-ink-muted'
        "
        class="mt-1 text-sm"
        aria-hidden="true"
      />
      <div class="flex min-w-0 flex-col">
        <span class="text-ink-muted">{{ item.goal }}</span>
        <span class="text-ink-muted text-xs">
          <span class="font-semibold">{{
            item.outcome.state === "done" ? label("done") : label("givenUp")
          }}</span>
          <template v-if="item.outcome.rating?.score">
            · {{ label("ease", { score: item.outcome.rating.score }) }}</template
          >
        </span>
      </div>
    </li>
    <slot name="active" />
    <template v-if="showPlaceholders">
      <li
        v-for="offset in hiddenCount"
        :key="`hidden-${offset}`"
        class="text-ink-muted flex items-center gap-2 py-2 text-sm"
        aria-hidden="true"
      >
        <span
          class="border-rule flex size-5 items-center justify-center rounded-full border text-xs tabular-nums"
          >{{ firstHiddenNumber + offset - 1 }}</span
        >
        <span class="bg-surface-recessed h-2 flex-1 rounded-full" />
      </li>
    </template>
  </ol>
  <p v-if="hiddenCount > 0" class="text-ink-muted text-xs" :class="{ 'sr-only': showPlaceholders }">
    {{ hiddenCount === 1 ? label("oneMoreTask") : label("moreTasks", { count: hiddenCount }) }}
  </p>
</template>
