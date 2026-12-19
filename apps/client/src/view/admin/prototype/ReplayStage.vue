<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: the replay surface. The Participant's viewport is
// scaled to the width it gets; states without a picture (gap, none, cut off) cover it with one line.
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from "vue";
import type { ProtoSession } from "./replay-prototype-data.ts";
import { formatClock, formatElapsed } from "./replay-prototype-derive.ts";
import type { ReplayPlayer } from "./use-replay-player.ts";
import { useReplayLang } from "./use-replay-lang.ts";

const {
  player,
  session,
  maxHeight = "calc(100vh - 20rem)",
} = defineProps<{ player: ReplayPlayer; session: ProtoSession; maxHeight?: string }>();
const host = useTemplateRef<HTMLElement>("host");
const { lang, rt } = useReplayLang();

onMounted(() => {
  if (host.value) player.attach(host.value);
});
onBeforeUnmount(() => player.detach());

function clockAt(ms: number) {
  return formatClock(lang.value, new Date(session.startedAt.getTime() + ms));
}

const overlay = computed(() => {
  const c = player.coverage.value;
  if (!player.ready.value) return "…";
  switch (c.kind) {
    case "playing":
      return null;
    case "none":
      return rt("noRecordingArrived");
    case "cut-off":
      return rt("cutOffNote", { time: formatElapsed(c.atMs) });
    case "gap":
      return rt("gap", { from: clockAt(c.fromMs), to: clockAt(c.toMs) });
    case "after-last":
      return rt("gapAfterEnd", { from: clockAt(c.fromMs), to: clockAt(c.toMs) });
  }
  return null;
});

const tabLabel = computed(() => {
  const segment = player.activeSegment.value;
  return segment && player.tabs.value.length > 1 ? rt("tab", { n: segment.tab }) : null;
});
</script>

<template>
  <div
    class="relative mx-auto overflow-hidden rounded-md border border-gray-200 bg-gray-100"
    :style="{
      aspectRatio: `${player.viewport.value.width} / ${player.viewport.value.height}`,
      width: `min(100%, calc(${maxHeight} * ${player.viewport.value.width / player.viewport.value.height}))`,
    }"
    data-testid="replay-stage"
  >
    <div ref="host" class="pointer-events-none absolute inset-0" />
    <div
      v-if="overlay"
      class="absolute inset-0 flex items-center justify-center bg-gray-100 p-6 text-center text-sm text-gray-600"
    >
      <span class="max-w-md">{{ overlay }}</span>
    </div>
    <span
      v-if="tabLabel && !overlay"
      class="absolute top-2 left-2 rounded-full bg-gray-900/80 px-2 py-0.5 text-xs font-semibold text-white"
    >
      {{ tabLabel }}
    </span>
    <span
      v-if="player.skippedMs.value"
      class="absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-gray-900/80 px-3 py-0.5 text-xs text-white"
      role="status"
    >
      {{ rt("skipped", { d: formatElapsed(player.skippedMs.value) }) }}
    </span>
  </div>
</template>
