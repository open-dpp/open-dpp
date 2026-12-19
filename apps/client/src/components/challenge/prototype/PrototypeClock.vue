<script setup lang="ts">
// PROTOTYPE (wayfinder #1420). Controls of the simulated clock: forward only. No Challenge at the
// destination uses the clock, so a Challenge would have to switch these on.
import Button from "primevue/button";
import { computed } from "vue";
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";

const HOUR = 3_600_000;
const STEPS = [
  { key: "plusHour", ms: HOUR },
  { key: "plusDay", ms: 24 * HOUR },
  { key: "plusWeek", ms: 7 * 24 * HOUR },
] as const;

const { state, simulatedNow, lang, label, advanceClock } = usePrototypeChallenge();

const formatted = computed(() =>
  new Intl.DateTimeFormat(lang.value === "de" ? "de-DE" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(simulatedNow.value),
);
const offsetDays = computed(() => Math.round((state.value.clockOffsetMs / (24 * HOUR)) * 10) / 10);
</script>

<template>
  <section v-if="state.clockShown" class="flex flex-col gap-2">
    <div class="flex items-baseline justify-between gap-2">
      <span class="text-ink-muted text-xs font-semibold">{{ label("simulatedTime") }}</span>
      <span class="text-ink text-sm tabular-nums">
        {{ formatted }}
        <span v-if="offsetDays > 0" class="text-ink-muted text-xs">(+{{ offsetDays }} d)</span>
      </span>
    </div>
    <div class="flex gap-2" role="group" :aria-label="label('moveTimeForward')">
      <Button
        v-for="step in STEPS"
        :key="step.key"
        :label="label(step.key)"
        severity="secondary"
        size="small"
        class="flex-1"
        @click="advanceClock(step.ms)"
      />
    </div>
  </section>
</template>
