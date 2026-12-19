<script setup lang="ts">
// PROTOTYPE (wayfinder #1420). A recording notice with a way to withdraw inside the product. What
// withdrawing does and its wording belong to the consent ticket (#1424); this only places it.
import Button from "primevue/button";
import { ref } from "vue";
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";

const { label } = usePrototypeChallenge();
const clicked = ref(false);
</script>

<template>
  <div class="flex flex-col gap-1">
    <div class="text-ink-muted flex items-center justify-between gap-2 text-xs">
      <span class="flex items-center gap-2">
        <span class="bg-status-danger size-2 shrink-0 rounded-full" aria-hidden="true" />
        {{ label("recording") }}
      </span>
      <Button
        :label="label('withdraw')"
        severity="secondary"
        text
        size="small"
        class="!px-1 !py-0 !text-xs"
        @click="clicked = !clicked"
      />
    </div>
    <p v-if="clicked" class="text-ink-muted text-xs italic">{{ label("withdrawPlaceholder") }}</p>
  </div>
</template>
