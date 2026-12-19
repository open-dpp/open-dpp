<script setup lang="ts">
import type { DisplayLanguageType } from "@open-dpp/dto";
import { SelectButton } from "primevue";

const { disabled = false } = defineProps<{ disabled?: boolean }>();
const language = defineModel<DisplayLanguageType>({ required: true });

// Each language is named in itself, so a Participant finds theirs whatever the page shows.
const OPTIONS: { value: DisplayLanguageType; label: string }[] = [
  { value: "en", label: "English" },
  { value: "de", label: "Deutsch" },
];
</script>

<template>
  <SelectButton
    v-model="language"
    :options="OPTIONS"
    option-label="label"
    option-value="value"
    :allow-empty="false"
    :disabled="disabled"
    size="small"
    aria-label="Language / Sprache"
  />
</template>
