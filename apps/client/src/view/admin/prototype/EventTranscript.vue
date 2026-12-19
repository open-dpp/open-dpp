<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Variant C: everything the session's outcome entries say,
// in time order, following the playhead. Ratings carry their comment inline; a click seeks.
import { computed, nextTick, useTemplateRef, watch } from "vue";
import type { ProtoSession } from "./replay-prototype-data.ts";
import { formatElapsed, timelineMarks, toneClass } from "./replay-prototype-derive.ts";
import { TASK_GOALS } from "./replay-prototype-texts.ts";
import type { ReplayPlayer } from "./use-replay-player.ts";
import { useReplayLang } from "./use-replay-lang.ts";

const { player, session } = defineProps<{ player: ReplayPlayer; session: ProtoSession }>();
const { lang, rt } = useReplayLang();
const list = useTemplateRef<HTMLElement>("list");

const entries = computed(() => {
  const marks = timelineMarks(lang.value, session);
  // the moment each Task came up: after the rating (or its skip) of the one before
  const shown = marks
    .filter((m) => m.kind === "rated" || m.kind === "rating-skipped")
    .map((m) => ({ atMs: m.atMs, task: (m.task ?? 0) + 1 }))
    .filter((s) => s.task <= (TASK_GOALS[session.slug]?.length ?? 0))
    .map((s) => ({
      atMs: s.atMs + 1,
      kind: "task-shown" as const,
      task: s.task,
      label: rt("taskShown", { n: s.task }),
      detail: TASK_GOALS[session.slug]?.[s.task - 1]?.[lang.value] ?? null,
      icon: "pi pi-arrow-right",
      tone: "muted" as const,
    }));
  const first = {
    atMs: 1,
    kind: "task-shown" as const,
    task: 1,
    label: rt("taskShown", { n: 1 }),
    detail: TASK_GOALS[session.slug]?.[0]?.[lang.value] ?? null,
    icon: "pi pi-arrow-right",
    tone: "muted" as const,
  };
  return [...marks, first, ...shown].sort((a, b) => a.atMs - b.atMs);
});

const currentIndex = computed(() =>
  entries.value.findLastIndex((e) => e.atMs <= player.currentMs.value),
);

watch(currentIndex, async (index) => {
  await nextTick();
  list.value
    ?.querySelector(`[data-index="${index}"]`)
    ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
});
</script>

<template>
  <section class="flex min-h-0 flex-col">
    <h2 class="mb-2 text-sm font-semibold text-gray-500">{{ rt("events") }}</h2>
    <ol ref="list" class="min-h-0 flex-1 overflow-y-auto rounded-md border border-gray-200">
      <li
        v-for="(entry, index) in entries"
        :key="index"
        :data-index="index"
        class="flex cursor-pointer gap-3 border-b border-gray-100 px-3 py-2 text-sm last:border-b-0 hover:bg-gray-50"
        :class="[
          index === currentIndex ? 'bg-gray-100' : '',
          entry.atMs > player.currentMs.value ? 'opacity-60' : '',
        ]"
        @click="player.seek(entry.atMs - 1_500)"
      >
        <span class="w-14 shrink-0 font-mono text-xs text-gray-500 tabular-nums">
          {{ formatElapsed(entry.atMs) }}
        </span>
        <i :class="[entry.icon, toneClass(entry.tone)]" class="mt-0.5" />
        <div class="min-w-0 flex-1">
          <p :class="entry.kind === 'task-shown' ? 'font-semibold' : ''">{{ entry.label }}</p>
          <p
            v-if="entry.detail"
            :class="entry.kind === 'rated' ? 'border-l-2 border-gray-300 pl-2 italic' : 'text-gray-600'"
          >
            {{ entry.kind === "rated" ? `“${entry.detail}”` : entry.detail }}
          </p>
        </div>
      </li>
    </ol>
  </section>
</template>
