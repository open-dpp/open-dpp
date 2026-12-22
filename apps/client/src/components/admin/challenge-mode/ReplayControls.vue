<script lang="ts" setup>
import { Button, Checkbox, Select, SelectButton } from "primevue";
import { computed, useId } from "vue";
import { useI18n } from "vue-i18n";
import { REPLAY_SPEEDS, type ReplayPlayer } from "../../../composables/replay-player.ts";
import { formatClock, formatElapsed } from "../../../lib/replay-format.ts";
import type { ReplayTimeline } from "../../../lib/replay-timeline.ts";

const { player, timeline } = defineProps<{
  player: ReplayPlayer;
  /** The player's timeline, once loaded. */
  timeline: ReplayTimeline;
}>();
const { t, locale } = useI18n();
const skipIdleId = useId();

const HOUR_MS = 3_600_000;

/** PrimeVue's SelectButton shows a null value as no choice at all, so following has its own. */
const FOLLOW_NEWEST_TAB = "follow-newest-tab";

const speeds = REPLAY_SPEEDS.map((value) => ({ label: `${value}×`, value }));
const tabOptions = computed(() => [
  { label: t("challengeMode.admin.replay.followNewestTab"), value: FOLLOW_NEWEST_TAB },
  ...timeline.tabs.map((tab) => ({
    label: t("challengeMode.admin.replay.tab", { n: tab.number }),
    value: tab.tabId,
  })),
]);
const wallClock = computed(() =>
  formatClock(locale.value, timeline.realTimeAt(player.currentMs.value)),
);
const playLabel = computed(() =>
  player.playing.value
    ? t("challengeMode.admin.replay.pause")
    : t("challengeMode.admin.replay.play"),
);
/** The timeline and every time stay real; the Simulated Clock shows only as this badge. */
const simulatedHours = computed(() => timeline.simulatedOffsetAt(player.currentMs.value) / HOUR_MS);
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
    <Button
      v-tooltip.top="playLabel"
      :icon="player.playing.value ? 'pi pi-pause' : 'pi pi-play'"
      :aria-label="playLabel"
      rounded
      :disabled="timeline.segments.length === 0"
      data-testid="replay-play"
      @click="player.toggle()"
    />
    <span class="font-mono tabular-nums" data-testid="replay-elapsed"
      >{{ formatElapsed(player.currentMs.value) }} / {{ formatElapsed(timeline.durationMs) }}</span
    >
    <span class="text-ink-muted tabular-nums">{{ wallClock }}</span>
    <span
      v-if="simulatedHours > 0"
      class="border-status-warning/40 bg-status-warning/10 text-ink rounded-full border px-2 py-0.5 text-xs font-semibold"
      data-testid="replay-simulated"
      >{{ t("challengeMode.admin.replay.simulated", { h: simulatedHours }) }}</span
    >
    <div class="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
      <SelectButton
        v-if="timeline.tabs.length > 1"
        :model-value="player.chosenTabId.value ?? FOLLOW_NEWEST_TAB"
        :options="tabOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        size="small"
        @update:model-value="
          (value: string) => player.chooseTab(value === FOLLOW_NEWEST_TAB ? null : value)
        "
      />
      <label :for="skipIdleId" class="flex items-center gap-2">
        <Checkbox v-model="player.skipIdle.value" :input-id="skipIdleId" binary />
        {{ t("challengeMode.admin.replay.skipIdle") }}
      </label>
      <Select
        :model-value="player.speed.value"
        :options="speeds"
        option-label="label"
        option-value="value"
        size="small"
        :aria-label="t('challengeMode.admin.replay.speed')"
        @update:model-value="player.setSpeed($event)"
      />
    </div>
  </div>
</template>
