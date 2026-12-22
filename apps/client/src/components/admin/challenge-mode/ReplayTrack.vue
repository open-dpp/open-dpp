<script lang="ts" setup>
import type { AccessCodeChallengeSessionDto } from "@open-dpp/dto";
import { computed, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { useChallengeSessionTaskTexts } from "../../../composables/challenge-session-task-texts.ts";
import type { ReplayPlayer } from "../../../composables/replay-player.ts";
import { makeListedChallengeSession } from "../../../lib/listed-challenge-session.ts";
import { formatClock, formatElapsed } from "../../../lib/replay-format.ts";
import type { ReplayTimeline } from "../../../lib/replay-timeline.ts";
import { CHALLENGE_SESSION_TASK_STATUS_LOOKS } from "./session-task-status.ts";

const { player, timeline, session } = defineProps<{
  player: ReplayPlayer;
  /** The player's timeline, once loaded. */
  timeline: ReplayTimeline;
  session: AccessCodeChallengeSessionDto;
}>();
const { t, locale } = useI18n();
const { tooltipOf } = useChallengeSessionTaskTexts();
const track = useTemplateRef<HTMLElement>("track");
const dragging = ref(false);

/** Arrow keys move the playhead by this much. */
const KEY_STEP_MS = 5_000;

function percent(ms: number): string {
  const duration = timeline.durationMs;
  return duration > 0 ? `${(Math.min(Math.max(ms, 0), duration) / duration) * 100}%` : "0%";
}

function clockAt(ms: number): string {
  return formatClock(locale.value, timeline.realTimeAt(ms));
}

const sections = computed(() => {
  const listed = makeListedChallengeSession(session);
  return timeline.sections.map((section) => ({
    ...section,
    look: CHALLENGE_SESSION_TASK_STATUS_LOOKS[listed.statusOf(section.task)],
    tooltip: tooltipOf(session, section.task, section.number),
  }));
});

/** The cut-off hatches the track and the lane of the tab whose batch it refused. */
const CUT_OFF_HATCHING =
  "bg-[repeating-linear-gradient(45deg,var(--rule)_0_4px,transparent_4px_8px)]";

function seekFrom(event: PointerEvent) {
  const rect = track.value?.getBoundingClientRect();
  if (!rect || rect.width === 0) return;
  const fraction = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
  player.seek(fraction * timeline.durationMs);
}

function press(event: PointerEvent) {
  dragging.value = true;
  track.value?.setPointerCapture?.(event.pointerId);
  seekFrom(event);
}

function drag(event: PointerEvent) {
  if (dragging.value) seekFrom(event);
}

function chooseLane(tabId: string) {
  player.chooseTab(player.chosenTabId.value === tabId ? null : tabId);
}
</script>

<template>
  <div class="select-none" data-testid="replay-track">
    <div
      ref="track"
      class="bg-surface-recessed ring-rule focus-visible:ring-primary-600 relative h-7 cursor-pointer rounded-md ring-1 focus-visible:ring-2 focus-visible:outline-none"
      role="slider"
      tabindex="0"
      :aria-label="t('challengeMode.admin.replay.timeline')"
      :aria-valuemin="0"
      :aria-valuemax="timeline.durationMs"
      :aria-valuenow="player.currentMs.value"
      :aria-valuetext="formatElapsed(player.currentMs.value)"
      @pointerdown="press"
      @pointermove="drag"
      @pointerup="dragging = false"
      @pointercancel="dragging = false"
      @keydown.left.prevent="player.seek(player.currentMs.value - KEY_STEP_MS)"
      @keydown.right.prevent="player.seek(player.currentMs.value + KEY_STEP_MS)"
    >
      <div
        v-for="section in sections"
        :key="section.number"
        v-tooltip.top="section.tooltip"
        class="text-ink absolute inset-y-0 flex items-center overflow-hidden border-x px-1 text-xs font-semibold"
        :class="section.look.section"
        :style="{
          left: percent(section.fromMs),
          width: `calc(${percent(section.toMs - section.fromMs)} - 1px)`,
        }"
        data-testid="task-section"
      >
        {{ section.number }}
      </div>
      <div
        v-if="timeline.cutOffMs !== null"
        class="pointer-events-none absolute inset-y-0 right-0 rounded-r-md"
        :class="CUT_OFF_HATCHING"
        :style="{ left: percent(timeline.cutOffMs) }"
      />
      <div
        class="bg-ink/10 pointer-events-none absolute inset-y-0 left-0 rounded-l-md"
        :style="{ width: percent(player.currentMs.value) }"
      />
      <div
        class="bg-ink pointer-events-none absolute -top-1.5 -bottom-1.5 w-0.5 -translate-x-1/2"
        :style="{ left: percent(player.currentMs.value) }"
      />
    </div>

    <div v-if="timeline.tabs.length" class="mt-2 space-y-1">
      <button
        v-for="tab in timeline.tabs"
        :key="tab.tabId"
        type="button"
        class="flex w-full items-center gap-2 text-left"
        :aria-pressed="player.chosenTabId.value === tab.tabId"
        data-testid="replay-lane"
        @click="chooseLane(tab.tabId)"
      >
        <span
          class="w-14 shrink-0 text-xs"
          :class="
            player.activeSegment.value?.tabId === tab.tabId
              ? 'text-ink font-semibold'
              : 'text-ink-muted'
          "
          >{{ t("challengeMode.admin.replay.tab", { n: tab.number }) }}</span
        >
        <span class="bg-surface-recessed ring-rule relative h-1.5 flex-1 rounded ring-1">
          <span
            v-for="segment in timeline.segments.filter((s) => s.tabId === tab.tabId)"
            :key="segment.id"
            class="absolute inset-y-0 rounded"
            :class="player.activeSegment.value?.id === segment.id ? 'bg-ink' : 'bg-ink-muted'"
            :style="{
              left: percent(segment.startMs),
              width: percent(segment.endMs - segment.startMs),
            }"
          />
          <span
            v-if="timeline.cutOffMs !== null && timeline.cutOffTabId === tab.tabId"
            class="absolute inset-y-0 right-0 rounded"
            :class="CUT_OFF_HATCHING"
            :style="{ left: percent(timeline.cutOffMs) }"
            data-testid="replay-lane-cut-off"
          />
        </span>
      </button>
    </div>

    <div class="text-ink-muted mt-1 flex justify-between text-xs tabular-nums">
      <span>{{ clockAt(0) }}</span>
      <span v-if="timeline.cutOffMs !== null" data-testid="replay-cut-off">
        {{ t("challengeMode.admin.replay.cutOffAt", { time: clockAt(timeline.cutOffMs) }) }}
      </span>
      <span>{{ clockAt(timeline.durationMs) }}</span>
    </div>
  </div>
</template>
