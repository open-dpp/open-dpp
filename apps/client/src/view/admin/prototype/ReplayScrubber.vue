<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: the session timeline. Marks come from the
// Challenge Session's outcome entries, merged at playback (#1425), never stored in the Replay.
// mode "pins": icons above the track; "ticks": thin ticks only; "chapters": one band per Task.
// lanes: one row per tab with its segments, gaps and cut-off; a click on a lane pins that tab.
import { computed, ref, useTemplateRef } from "vue";
import type { ProtoSession } from "./replay-prototype-data.ts";
import {
  formatClock,
  formatElapsed,
  taskSummaries,
  timelineMarks,
  toneClass,
  type TaskSummary,
} from "./replay-prototype-derive.ts";
import { TASK_GOALS } from "./replay-prototype-texts.ts";
import type { ReplayPlayer } from "./use-replay-player.ts";
import { useReplayLang } from "./use-replay-lang.ts";

const {
  player,
  session,
  mode,
  lanes = true,
} = defineProps<{
  player: ReplayPlayer;
  session: ProtoSession;
  mode: "pins" | "ticks" | "chapters";
  lanes?: boolean;
}>();
const { lang, rt } = useReplayLang();
const track = useTemplateRef<HTMLElement>("track");
const dragging = ref(false);

const pct = (ms: number) => `${(Math.min(ms, player.duration.value) / player.duration.value) * 100}%`;
const marks = computed(() =>
  timelineMarks(lang.value, session).filter(
    (m) => m.kind !== "session-started" && m.kind !== "session-ended",
  ),
);
const pinMarks = computed(() =>
  marks.value.filter((m) => m.kind !== "rating-skipped" && m.kind !== "rated"),
);

function chapterEnd(task: TaskSummary): number {
  return task.ratedAtMs ?? task.endMs ?? player.duration.value;
}
const chapters = computed(() =>
  taskSummaries(session).filter((t) => t.startMs !== null && t.state !== "not-reached"),
);
function chapterClass(task: TaskSummary): string {
  if (task.state === "given-up") return "bg-red-100 border-red-300 text-red-800";
  if (task.state === "active") return "bg-gray-200 border-gray-300 text-gray-700";
  return "bg-green-100 border-green-300 text-green-800";
}
function chapterTitle(task: TaskSummary): string {
  const goal = TASK_GOALS[session.slug]?.[task.task - 1]?.[lang.value] ?? "";
  const state = rt(
    task.state === "given-up"
      ? "givenUp"
      : task.state === "marked-done"
        ? "markedDone"
        : task.state === "active"
          ? "running"
          : "done",
  );
  return `${rt("taskN", { n: task.task })} · ${state}\n${goal}`;
}

function seekFrom(event: PointerEvent) {
  const rect = track.value?.getBoundingClientRect();
  if (!rect) return;
  const fraction = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
  player.seek(fraction * player.duration.value);
}
function down(event: PointerEvent) {
  dragging.value = true;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  seekFrom(event);
}
function move(event: PointerEvent) {
  if (dragging.value) seekFrom(event);
}

const startClock = computed(() => formatClock(lang.value, session.startedAt));
const endClock = computed(() =>
  formatClock(lang.value, new Date(session.startedAt.getTime() + player.duration.value)),
);
const cutOff = computed(() => player.recording.value.cutOffMs);
</script>

<template>
  <div class="select-none" data-testid="replay-scrubber">
    <div v-if="mode === 'pins'" class="relative mb-1 h-6">
      <button
        v-for="(mark, index) in pinMarks"
        :key="index"
        v-tooltip.top="mark.detail ? `${mark.label}\n“${mark.detail}”` : mark.label"
        type="button"
        class="absolute top-0 -translate-x-1/2 rounded-full bg-white px-0.5 leading-none"
        :class="toneClass(mark.tone)"
        :style="{ left: pct(mark.atMs) }"
        :aria-label="`${mark.label}, ${formatElapsed(mark.atMs)}`"
        @click="player.seek(mark.atMs - 2_000)"
      >
        <i :class="mark.icon" class="text-base" />
      </button>
    </div>

    <div
      ref="track"
      class="relative cursor-pointer rounded-md bg-gray-100 ring-1 ring-gray-200"
      :class="mode === 'chapters' ? 'h-7' : 'h-2.5'"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="dragging = false"
    >
      <template v-if="mode === 'chapters'">
        <div
          v-for="task in chapters"
          :key="task.task"
          v-tooltip.top="chapterTitle(task)"
          class="absolute inset-y-0 flex items-center overflow-hidden border-x px-1 text-xs font-semibold"
          :class="chapterClass(task)"
          :style="{
            left: pct(task.startMs ?? 0),
            width: `calc(${pct(chapterEnd(task) - (task.startMs ?? 0))} - 1px)`,
          }"
        >
          {{ task.task }}
        </div>
      </template>
      <template v-if="mode === 'ticks'">
        <span
          v-for="(mark, index) in marks"
          :key="index"
          class="absolute -top-1 -bottom-1 w-0.5 rounded"
          :class="mark.tone === 'danger' ? 'bg-red-600' : mark.tone === 'success' ? 'bg-green-600' : 'bg-gray-400'"
          :style="{ left: pct(mark.atMs) }"
        />
      </template>
      <div
        class="pointer-events-none absolute inset-y-0 left-0 rounded-l-md bg-gray-900/15"
        :style="{ width: pct(player.currentMs.value) }"
      />
      <div
        class="pointer-events-none absolute -top-1.5 -bottom-1.5 w-0.5 -translate-x-1/2 bg-gray-900"
        :style="{ left: pct(player.currentMs.value) }"
      />
    </div>

    <div v-if="lanes && player.tabs.value.length" class="mt-2 space-y-1">
      <button
        v-for="tab in player.tabs.value"
        :key="tab"
        type="button"
        class="flex w-full items-center gap-2 text-left"
        :aria-pressed="player.pinnedTab.value === tab"
        @click="player.pinTab(player.pinnedTab.value === tab ? null : tab)"
      >
        <span
          class="w-12 shrink-0 text-xs"
          :class="player.activeSegment.value?.tab === tab ? 'font-semibold text-gray-900' : 'text-gray-500'"
        >
          {{ rt("tab", { n: tab }) }}
        </span>
        <span class="relative h-1.5 flex-1 rounded bg-gray-100">
          <span
            v-for="segment in player.segments.value.filter((s) => s.tab === tab)"
            :key="segment.id"
            class="absolute inset-y-0 rounded"
            :class="player.activeSegment.value?.id === segment.id ? 'bg-gray-700' : 'bg-gray-400'"
            :style="{ left: pct(segment.startMs), width: pct(segment.endMs - segment.startMs) }"
          />
          <span
            v-if="cutOff !== null"
            class="absolute inset-y-0 right-0 rounded bg-[repeating-linear-gradient(45deg,#e5e7eb_0_4px,#f9fafb_4px_8px)]"
            :style="{ left: pct(cutOff) }"
          />
        </span>
      </button>
    </div>

    <div class="mt-1 flex justify-between text-xs text-gray-500 tabular-nums">
      <span>{{ startClock }}</span>
      <span v-if="cutOff !== null">{{ rt("cutOffAt", { time: formatElapsed(cutOff) }) }}</span>
      <span>{{ endClock }}</span>
    </div>
  </div>
</template>
