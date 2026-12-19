<script setup lang="ts">
// PROTOTYPE (wayfinder #1420). The Brief, folded away unless the variant shows it open.
import Button from "primevue/button";
import { ref, useId } from "vue";
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";

const { initiallyOpen = false, foldable = true } = defineProps<{
  initiallyOpen?: boolean;
  foldable?: boolean;
}>();

const { challenge, label, text } = usePrototypeChallenge();
const open = ref(initiallyOpen || !foldable);
const bodyId = useId();
</script>

<template>
  <div class="flex flex-col gap-1">
    <Button
      v-if="foldable"
      :label="open ? label('hideScenario') : label('readScenario')"
      :icon="open ? 'pi pi-chevron-up' : 'pi pi-chevron-down'"
      icon-pos="right"
      severity="secondary"
      text
      size="small"
      class="self-start !px-1"
      :aria-expanded="open"
      :aria-controls="bodyId"
      @click="open = !open"
    />
    <p v-else class="text-ink-muted text-xs font-semibold">{{ label("scenario") }}</p>
    <p v-show="open" :id="bodyId" class="text-ink-muted text-sm">{{ text(challenge.brief) }}</p>
  </div>
</template>
