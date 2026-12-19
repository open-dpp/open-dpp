<script setup lang="ts">
import { ProgressBar } from "primevue";
import { useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

defineProps<{ hint: string }>();
const { t } = useI18n();

const root = useTemplateRef<HTMLElement>("root");
// The start button gives way to the wait, so the wait takes the focus.
defineExpose({ focus: () => root.value?.focus() });
</script>

<template>
  <div ref="root" role="status" aria-live="polite" tabindex="-1" class="flex flex-col gap-3">
    <ProgressBar mode="indeterminate" class="h-1.5!" />
    <div>
      <p class="text-ink text-sm font-semibold">{{ t("challengeMode.start.busy.title") }}</p>
      <p class="text-ink-muted text-sm">{{ hint }}</p>
    </div>
  </div>
</template>
