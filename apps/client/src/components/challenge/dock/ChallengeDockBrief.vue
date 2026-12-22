<script setup lang="ts">
// The Brief: unfolded at the start, folded away once a Task has ended.
import Button from "primevue/button";
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";

const { brief, initiallyOpen } = defineProps<{ brief: string; initiallyOpen: boolean }>();

const { t } = useI18n();
const open = ref(initiallyOpen);
const bodyId = useId();
</script>

<template>
  <div class="flex flex-col gap-1">
    <Button
      :label="open ? t('challengeMode.dock.hideScenario') : t('challengeMode.dock.readScenario')"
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
    <p v-show="open" :id="bodyId" class="text-ink-muted text-sm" data-testid="challenge-dock-brief">
      {{ brief }}
    </p>
  </div>
</template>
