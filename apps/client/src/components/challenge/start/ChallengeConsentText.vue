<script setup lang="ts">
import type { ConsentTextDto } from "@open-dpp/dto";

defineProps<{ consent: ConsentTextDto }>();
</script>

<template>
  <div class="text-ink flex flex-col gap-3 text-sm" data-testid="challenge-consent-text">
    <h2 class="text-ink text-base font-semibold">{{ consent.title }}</h2>
    <p>{{ consent.purpose }}</p>
    <ul class="flex list-disc flex-col gap-2 pl-5">
      <li v-for="item in consent.items" :key="item.label">
        <strong class="font-semibold">{{ item.label }}:</strong> {{ item.text }}
      </li>
    </ul>
    <a
      :href="consent.privacyNotice.url"
      target="_blank"
      rel="noopener noreferrer"
      class="text-primary-600 self-start font-medium underline-offset-2 hover:underline"
      >{{ consent.privacyNotice.label }}</a
    >
  </div>
</template>
