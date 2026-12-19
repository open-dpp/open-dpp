<script setup lang="ts">
// PROTOTYPE (wayfinder #1428). The wait on the one synchronous start request: no phases, no
// progress figure, because the backend reports none (#1421).
import { useStartPrototype } from "./start-prototype-state.ts";

const page = useStartPrototype();
</script>

<template>
  <div role="status" aria-live="polite" class="flex flex-col gap-3" data-prototype-part="busy">
    <ProgressBar mode="indeterminate" class="h-1.5!" />
    <div>
      <p class="text-ink text-sm font-semibold">{{ page.t("busyTitle") }}</p>
      <p class="text-ink-muted text-sm">
        {{ page.slug.value === "first-passport" ? page.t("busyLong") : page.t("busyShort") }}
      </p>
    </div>
  </div>
</template>
