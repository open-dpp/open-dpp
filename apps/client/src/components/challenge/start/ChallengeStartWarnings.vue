<script setup lang="ts">
import { Message } from "primevue";
import { useI18n } from "vue-i18n";

defineProps<{ warnings: string[]; hasRunningSession: boolean }>();
const { t } = useI18n();
</script>

<template>
  <Message severity="warn" data-testid="challenge-start-warnings">
    <div class="flex flex-col gap-1 text-sm">
      <p v-for="warning in warnings" :key="warning">{{ warning }}</p>
      <RouterLink
        v-if="hasRunningSession"
        to="/"
        class="self-start font-medium underline underline-offset-2"
        >{{ t("challengeMode.start.backToRunning") }}</RouterLink
      >
    </div>
  </Message>
</template>
