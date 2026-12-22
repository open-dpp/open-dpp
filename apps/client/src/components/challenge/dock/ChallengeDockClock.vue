<script setup lang="ts">
// The Simulated Clock: the time it shows, ticking, and its forward-only steps.
import type { ClockStepDtoType } from "@open-dpp/dto";
import { useNow } from "@vueuse/core";
import Button from "primevue/button";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useSimulatedClockMove } from "../../../composables/challenge-clock-move.ts";
import { Clock } from "../../../lib/clock.ts";

const STEPS: readonly { step: ClockStepDtoType; label: string }[] = [
  { step: "hour", label: "challengeMode.dock.plusHour" },
  { step: "day", label: "challengeMode.dock.plusDay" },
  { step: "week", label: "challengeMode.dock.plusWeek" },
];

const { t, locale } = useI18n();
const { movingStep, move } = useSimulatedClockMove();
const tick = useNow({ interval: 1_000 });

/** Read on each tick: `Clock.now()` moves with the clock, but a computed alone would not tick. */
const shown = computed(() => {
  void tick.value;
  return Clock.now();
});
const formatted = computed(() =>
  new Intl.DateTimeFormat(locale.value, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(shown.value),
);
</script>

<template>
  <section class="flex flex-col gap-2" data-testid="challenge-dock-clock">
    <div class="flex items-baseline justify-between gap-2">
      <span class="text-ink-muted text-xs font-semibold">
        {{ t("challengeMode.dock.simulatedTime") }}
      </span>
      <time :datetime="shown.toISOString()" class="text-ink text-sm tabular-nums">
        {{ formatted }}
      </time>
    </div>
    <div class="flex gap-2" role="group" :aria-label="t('challengeMode.dock.moveTimeForward')">
      <!-- busy without `loading`, which disables the button and drops its focus -->
      <Button
        v-for="{ step, label } in STEPS"
        :key="step"
        :label="t(label)"
        :icon="movingStep === step ? 'pi pi-spin pi-spinner' : undefined"
        :aria-busy="movingStep === step ? true : undefined"
        severity="secondary"
        size="small"
        class="flex-1"
        @click="move(step)"
      />
    </div>
  </section>
</template>
