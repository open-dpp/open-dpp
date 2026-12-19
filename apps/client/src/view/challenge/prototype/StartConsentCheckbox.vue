<script setup lang="ts">
// PROTOTYPE (wayfinder #1428). Unticked, required; one click gives both consents (#1424).
import { useStartPrototype } from "./start-prototype-state.ts";

const page = useStartPrototype();
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div class="flex items-start gap-3">
      <Checkbox
        v-model="page.consent.value"
        input-id="challenge-consent"
        binary
        class="mt-0.5"
        :disabled="page.phase.value === 'busy'"
        :invalid="!!page.errors.value.consent"
      />
      <label for="challenge-consent" class="text-ink text-sm">{{
        page.t("consentCheckbox")
      }}</label>
    </div>
    <Message v-if="page.errors.value.consent" size="small" severity="error" variant="simple">
      {{ page.errors.value.consent }}
    </Message>
  </div>
</template>
