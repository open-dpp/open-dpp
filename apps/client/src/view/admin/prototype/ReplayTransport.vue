<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: play, time, speed, idle skipping and the tab
// choice. The time shows the session's real clock; the simulated clock only as a badge (#1426).
import { Button, Checkbox, Select, SelectButton } from "primevue";
import { computed } from "vue";
import type { ProtoSession } from "./replay-prototype-data.ts";
import { clockOffsetAt, formatClock, formatElapsed } from "./replay-prototype-derive.ts";
import type { ReplayPlayer } from "./use-replay-player.ts";
import { useReplayLang } from "./use-replay-lang.ts";

const { player, session, compact = false } = defineProps<{
  player: ReplayPlayer;
  session: ProtoSession;
  compact?: boolean;
}>();
const { lang, rt } = useReplayLang();

const speeds = [1, 2, 4, 8].map((value) => ({ label: `${value}×`, value }));
const offsetH = computed(() => clockOffsetAt(session, player.currentMs.value));
const wallClock = computed(() =>
  formatClock(lang.value, new Date(session.startedAt.getTime() + player.currentMs.value)),
);
const tabOptions = computed(() => [
  { label: rt("followTabs"), value: null },
  ...player.tabs.value.map((tab) => ({ label: rt("tab", { n: tab }), value: tab })),
]);
const skipId = `skip-idle-${Math.random().toString(36).slice(2)}`;
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
    <Button
      :icon="player.playing.value ? 'pi pi-pause' : 'pi pi-play'"
      :aria-label="player.playing.value ? rt('pause') : rt('play')"
      rounded
      :disabled="!player.segments.value.length"
      @click="player.toggle()"
    />
    <span class="font-mono text-sm tabular-nums">
      {{ formatElapsed(player.currentMs.value) }} / {{ formatElapsed(player.duration.value) }}
    </span>
    <span v-if="!compact" class="text-gray-500 tabular-nums">{{ wallClock }}</span>
    <span
      v-if="offsetH"
      class="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800"
    >
      {{ rt("simulated", { h: offsetH }) }}
    </span>
    <div class="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
      <SelectButton
        v-if="player.tabs.value.length > 1 && !compact"
        :model-value="player.pinnedTab.value"
        :options="tabOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        size="small"
        @update:model-value="player.pinTab($event)"
      />
      <Select
        v-else-if="player.tabs.value.length > 1"
        :model-value="player.pinnedTab.value"
        :options="tabOptions"
        option-label="label"
        option-value="value"
        size="small"
        @update:model-value="player.pinTab($event)"
      />
      <label :for="skipId" class="flex items-center gap-2">
        <Checkbox v-model="player.skipIdle.value" :input-id="skipId" binary />
        {{ rt("skipIdle") }}
      </label>
      <Select
        :model-value="player.speed.value"
        :options="speeds"
        option-label="label"
        option-value="value"
        size="small"
        @update:model-value="player.setSpeed($event)"
      />
    </div>
  </div>
</template>
