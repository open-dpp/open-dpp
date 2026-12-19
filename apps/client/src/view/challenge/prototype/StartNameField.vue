<script setup lang="ts">
// PROTOTYPE (wayfinder #1428). Any name or alias, 1–60 characters.
import { useStartPrototype } from "./start-prototype-state.ts";

const page = useStartPrototype();
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label for="challenge-name" class="text-ink text-sm font-medium">{{
      page.t("nameLabel")
    }}</label>
    <InputText
      id="challenge-name"
      v-model="page.name.value"
      autocomplete="off"
      maxlength="80"
      :disabled="page.phase.value === 'busy'"
      :invalid="!!page.errors.value.name"
      aria-describedby="challenge-name-hint"
      fluid
    />
    <Message v-if="page.errors.value.name" size="small" severity="error" variant="simple">
      {{ page.errors.value.name }}
    </Message>
    <p v-else id="challenge-name-hint" class="text-ink-muted text-xs">{{ page.t("nameHint") }}</p>
  </div>
</template>
