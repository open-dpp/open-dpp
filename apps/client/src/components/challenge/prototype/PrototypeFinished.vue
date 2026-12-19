<script setup lang="ts">
// PROTOTYPE (wayfinder #1420). The closing state once every Task is done or given up.
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";

const { doneCount, givenUpCount, label } = usePrototypeChallenge();
</script>

<template>
  <div class="flex flex-col gap-1">
    <p class="text-ink flex items-center gap-2 text-sm font-semibold">
      <i class="pi pi-flag-fill text-primary-500" aria-hidden="true" />
      {{ label("allDoneTitle") }}
    </p>
    <p class="text-ink text-sm">{{ label("allDoneText") }}</p>
    <p class="text-ink-muted text-xs tabular-nums">
      {{ label("summary", { done: doneCount, givenUp: givenUpCount }) }}
    </p>
  </div>
</template>
