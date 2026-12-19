<script setup lang="ts">
// PROTOTYPE (wayfinder #1428). The first layer of the consent text of #1424, as a list.
import { computed } from "vue";
import { PROTOTYPE_PRIVACY_NOTICE_URL } from "./start-prototype-texts.ts";
import { useStartPrototype } from "./start-prototype-state.ts";

const { headingLevel = 2 } = defineProps<{ headingLevel?: 2 | 3 }>();
const page = useStartPrototype();

const items = computed(() => [
  { label: page.t("consentRecordedLabel"), text: page.t("consentRecorded") },
  { label: page.t("consentHiddenLabel"), text: page.t("consentHidden") },
  { label: page.t("consentDeletedLabel"), text: page.t("consentDeleted") },
  { label: page.t("consentWithdrawLabel"), text: page.t("consentWithdraw") },
]);
</script>

<template>
  <div class="text-ink flex flex-col gap-3 text-sm" data-prototype-part="consent">
    <component :is="`h${headingLevel}`" class="text-ink text-base font-semibold">
      {{ page.t("consentTitle") }}
    </component>
    <p>{{ page.t("consentIntro") }}</p>
    <ul class="flex list-disc flex-col gap-2 pl-5">
      <li v-for="item in items" :key="item.label">
        <strong class="font-semibold">{{ item.label }}:</strong> {{ item.text }}
      </li>
    </ul>
    <a
      :href="PROTOTYPE_PRIVACY_NOTICE_URL"
      target="_blank"
      rel="noopener noreferrer"
      class="text-primary-600 self-start font-medium underline-offset-2 hover:underline"
      >{{ page.t("consentNoticeLink") }}</a
    >
  </div>
</template>
