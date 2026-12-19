<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: one pip per Task, in order.
import type { ProtoSession } from "./replay-prototype-data.ts";
import { taskSummaries, type TaskState } from "./replay-prototype-derive.ts";
import { useReplayLang } from "./use-replay-lang.ts";

const { session } = defineProps<{ session: ProtoSession }>();
const { rt } = useReplayLang();

const ICONS: Record<TaskState, string> = {
  done: "pi pi-check-circle text-green-700",
  "marked-done": "pi pi-flag text-green-700",
  "given-up": "pi pi-times-circle text-red-700",
  active: "pi pi-spinner text-gray-700",
  "not-reached": "pi pi-circle text-gray-300",
};
const LABELS: Record<TaskState, Parameters<typeof rt>[0]> = {
  done: "done",
  "marked-done": "markedDone",
  "given-up": "givenUp",
  active: "running",
  "not-reached": "notReached",
};
</script>

<template>
  <span class="inline-flex items-center gap-1">
    <i
      v-for="task in taskSummaries(session)"
      :key="task.task"
      v-tooltip.top="`${rt('taskN', { n: task.task })}: ${rt(LABELS[task.state])}`"
      :class="ICONS[task.state]"
      class="text-sm"
      :aria-label="`${rt('taskN', { n: task.task })}: ${rt(LABELS[task.state])}`"
    />
  </span>
</template>
