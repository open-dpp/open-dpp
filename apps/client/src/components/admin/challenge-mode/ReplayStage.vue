<script lang="ts" setup>
import { computed, onMounted, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import type { ReplayPlayer } from "../../../composables/replay-player.ts";
import { formatClock, formatElapsed } from "../../../lib/replay-format.ts";

const { player, state } = defineProps<{
  player: ReplayPlayer;
  state: "loading" | "failed" | "ready";
}>();
const { t, locale } = useI18n();
const host = useTemplateRef<HTMLElement>("host");

onMounted(() => {
  if (host.value) player.attach(host.value);
});

function clockAt(ms: number): string {
  const time = player.timeline.value?.realTimeAt(ms);
  return time ? formatClock(locale.value, time) : "";
}

/** One line over the replay wherever there is no picture to show. */
const line = computed((): string | null => {
  if (state === "loading") return t("challengeMode.admin.replay.loading");
  if (state === "failed") return t("challengeMode.admin.replay.loadError");
  const coverage = player.coverage.value;
  switch (coverage?.kind) {
    case "none":
      return t("challengeMode.admin.replay.noRecording");
    case "gap":
      return t("challengeMode.admin.replay.gap", {
        from: clockAt(coverage.fromMs),
        to: clockAt(coverage.toMs),
      });
    case "after-last":
      return t("challengeMode.admin.replay.gapAtEnd", {
        from: clockAt(coverage.fromMs),
        to: clockAt(coverage.toMs),
      });
    case "cut-off":
      return t("challengeMode.admin.replay.cutOff", { time: clockAt(coverage.atMs) });
    default:
      return null;
  }
});

const tabBadge = computed(() => {
  const segment = player.activeSegment.value;
  return segment ? t("challengeMode.admin.replay.tab", { n: segment.tabNumber }) : null;
});

const aspect = computed(() => player.viewport.value.width / player.viewport.value.height);
</script>

<template>
  <!-- the height is capped so the timeline and the controls stay in view -->
  <div
    class="border-rule bg-surface-recessed relative mx-auto w-full overflow-hidden rounded-md border"
    :style="{
      aspectRatio: `${player.viewport.value.width} / ${player.viewport.value.height}`,
      maxWidth: `calc((100vh - 22rem) * ${aspect})`,
    }"
    data-testid="replay-stage"
  >
    <div ref="host" class="pointer-events-none absolute inset-0" />
    <div
      v-if="line"
      class="bg-surface-recessed text-ink-muted absolute inset-0 flex items-center justify-center p-6 text-center text-sm"
    >
      <span class="max-w-md" data-testid="replay-stage-line">{{ line }}</span>
    </div>
    <span
      v-if="tabBadge && !line"
      class="bg-ink/80 absolute top-2 left-2 rounded-full px-2 py-0.5 text-xs font-semibold text-white"
      data-testid="replay-tab-badge"
    >
      {{ tabBadge }}
    </span>
    <span
      v-if="player.skippedMs.value"
      class="bg-ink/80 absolute top-2 left-1/2 -translate-x-1/2 rounded-full px-3 py-0.5 text-xs text-white"
      role="status"
    >
      {{ t("challengeMode.admin.replay.skipped", { d: formatElapsed(player.skippedMs.value) }) }}
    </span>
  </div>
</template>
