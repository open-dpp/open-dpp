<script setup lang="ts">
import { useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

defineProps<{ title: string; note: string | null }>();
const { t } = useI18n();

const heading = useTemplateRef<HTMLElement>("heading");
// Takes the focus when this card replaces the form the Participant was using.
defineExpose({ focus: () => heading.value?.focus() });
</script>

<template>
  <div class="flex flex-col gap-4 text-center">
    <h1 ref="heading" tabindex="-1" class="text-ink text-xl font-semibold tracking-tight">
      {{ title }}
    </h1>
    <p class="text-ink-muted text-sm">{{ t("challengeMode.start.unavailable.line") }}</p>
    <div
      v-if="note"
      class="border-rule bg-surface-recessed rounded-md border px-4 py-3 text-left"
      data-testid="challenge-interviewer-note"
    >
      <p class="text-ink-muted text-xs font-semibold">
        {{ t("challengeMode.start.unavailable.forInterviewer") }}
      </p>
      <p class="text-ink mt-1 text-sm">{{ note }}</p>
    </div>
  </div>
</template>
