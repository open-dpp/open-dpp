<script setup lang="ts">
// PROTOTYPE (wayfinder #1428). The Access Code: typed in, never part of the link. Lower case,
// spaces and a missing hyphen are forgiven; the field shows it the way the admin page prints it.
import { useStartPrototype } from "./start-prototype-state.ts";

const page = useStartPrototype();
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label for="challenge-code" class="text-ink text-sm font-medium">{{
      page.t("codeLabel")
    }}</label>
    <InputText
      id="challenge-code"
      :model-value="page.code.value"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      placeholder="XXXX-XXXX"
      maxlength="12"
      class="font-mono tracking-widest uppercase"
      :disabled="page.phase.value === 'busy'"
      :invalid="!!page.errors.value.code"
      aria-describedby="challenge-code-hint"
      fluid
      @update:model-value="(value) => page.setCode(value ?? '')"
    />
    <Message v-if="page.errors.value.code" size="small" severity="error" variant="simple">
      {{ page.errors.value.code }}
    </Message>
    <p v-else id="challenge-code-hint" class="text-ink-muted text-xs">{{ page.t("codeHint") }}</p>
  </div>
</template>
