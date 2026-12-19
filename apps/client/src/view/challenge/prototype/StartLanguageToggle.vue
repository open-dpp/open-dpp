<script setup lang="ts">
// PROTOTYPE (wayfinder #1428). The start page's own language switch: the language chosen here is
// the session's language (dock, consent text stored, the throwaway User's preferred language).
import type { PrototypeLang } from "../../../components/challenge/prototype/prototype-challenge-data.ts";
import { useStartPrototype } from "./start-prototype-state.ts";

const page = useStartPrototype();
const options: { value: PrototypeLang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "de", label: "Deutsch" },
];
</script>

<template>
  <SelectButton
    :model-value="page.lang.value"
    :options="options"
    option-label="label"
    option-value="value"
    :allow-empty="false"
    size="small"
    aria-label="Language / Sprache"
    @update:model-value="(value: PrototypeLang) => page.setLang(value)"
  />
</template>
