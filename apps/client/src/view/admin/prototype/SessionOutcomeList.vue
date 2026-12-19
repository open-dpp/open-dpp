<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: the Tasks of one session as chapters, each with
// its goal, how it ended, the rating and the comment. With a player, a chapter seeks on click and
// the one under the playhead is highlighted.
import { computed } from "vue";
import type { ProtoSession } from "./replay-prototype-data.ts";
import { formatElapsed, taskSummaries, type TaskSummary } from "./replay-prototype-derive.ts";
import { TASK_GOALS } from "./replay-prototype-texts.ts";
import type { ReplayPlayer } from "./use-replay-player.ts";
import { useReplayLang } from "./use-replay-lang.ts";

const { session, player, dense = false } = defineProps<{
  session: ProtoSession;
  player?: ReplayPlayer;
  dense?: boolean;
}>();
const { lang, rt } = useReplayLang();

const tasks = computed(() => taskSummaries(session));
const current = computed(() => {
  const now = player?.currentMs.value;
  if (now === undefined) return null;
  return (
    tasks.value.findLast((t) => t.startMs !== null && t.startMs <= now && t.state !== "not-reached")
      ?.task ?? null
  );
});

function outcome(task: TaskSummary): { text: string; icon: string } {
  switch (task.state) {
    case "done":
      return {
        text: `${rt(task.alreadyMet ? "alreadyMet" : "done")} · ${formatElapsed(task.endMs ?? 0)}`,
        icon: "pi pi-check-circle text-green-700",
      };
    case "marked-done":
      return { text: `${rt("markedDone")} · ${formatElapsed(task.endMs ?? 0)}`, icon: "pi pi-flag text-green-700" };
    case "given-up":
      return { text: `${rt("givenUp")} · ${formatElapsed(task.endMs ?? 0)}`, icon: "pi pi-times-circle text-red-700" };
    case "active":
      return { text: rt("running"), icon: "pi pi-spinner text-gray-600" };
    case "not-reached":
      return { text: rt("notReached"), icon: "pi pi-circle text-gray-300" };
  }
  return { text: "", icon: "" };
}

function seek(task: TaskSummary) {
  if (player && task.startMs !== null) player.seek(task.startMs);
}
</script>

<template>
  <ol class="flex flex-col" :class="dense ? 'gap-1' : 'gap-2'">
    <li
      v-for="task in tasks"
      :key="task.task"
      class="rounded-md border px-3"
      :class="[
        dense ? 'py-1.5' : 'py-2.5',
        current === task.task ? 'border-gray-900 bg-gray-50' : 'border-gray-200 bg-white',
        player && task.startMs !== null ? 'cursor-pointer hover:bg-gray-50' : '',
      ]"
      @click="seek(task)"
    >
      <div class="flex items-start gap-2 text-sm">
        <i :class="outcome(task).icon" class="mt-1" />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3">
            <span class="font-semibold">{{ rt("taskN", { n: task.task }) }}</span>
            <span class="text-xs text-gray-600 tabular-nums">{{ outcome(task).text }}</span>
          </div>
          <p class="text-gray-700" :class="dense ? 'truncate' : ''">
            {{ TASK_GOALS[session.slug]?.[task.task - 1]?.[lang] }}
          </p>
          <p v-if="task.score !== null || task.ratingSkipped" class="mt-1 text-xs text-gray-600">
            <span v-if="task.score !== null" class="font-semibold text-amber-700">
              <i v-for="n in 5" :key="n" :class="n <= (task.score ?? 0) ? 'pi pi-star-fill' : 'pi pi-star'" class="text-xs" />
              {{ rt("easeOf5", { s: task.score ?? 0 }) }}
            </span>
            <span v-else>{{ rt("ratingSkipped") }}</span>
          </p>
          <blockquote
            v-if="task.comment"
            class="mt-1 border-l-2 border-gray-300 pl-2 text-sm text-gray-800 italic"
          >
            {{ task.comment }}
          </blockquote>
        </div>
      </div>
    </li>
  </ol>
</template>
