<script setup lang="ts">
import type { PolicyKey } from "@open-dpp/dto";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { formatRenewalDate } from "../../lib/renewal-date";

const {
  policyKey: key,
  limit,
  usage,
  resetDate,
} = defineProps<{
  policyKey: PolicyKey;
  limit: number;
  usage: number;
  /** The date the usage starts over on. Missing for a limit that never resets. */
  resetDate?: string;
}>();

const { t, locale } = useI18n();

const value = computed(() => {
  if (limit === 0) {
    return 0;
  }

  return (usage / limit) * 100;
});

const unitKey = computed(() => `organizations.usage.policy.${key}.unit`);

const formatNumber = (num: number) => {
  return Number.isInteger(num) ? num.toString() : num.toFixed(2);
};

const usageText = computed(() => formatNumber(usage));

const limitText = computed(() => {
  if (limit === 0) {
    return "∞";
  }

  return formatNumber(limit);
});
</script>

<template>
  <div>
    <div class="mb-3 flex items-center justify-between text-sm">
      <span class="font-medium">
        {{ t(`organizations.usage.policy.${key}.title`) }}
      </span>
      <span
        >{{ usageText }} {{ t(unitKey, usage) }} / {{ limitText }}
        {{ t(unitKey, limit === 0 ? 10 : limit) }}</span
      >
    </div>
    <ProgressBar :value="value" :showValue="false" />
    <p v-if="resetDate" class="mt-2 text-sm text-gray-600" data-testid="policy-renewal">
      {{ t("organizations.usage.renewsOn", { date: formatRenewalDate(resetDate, locale) }) }}
    </p>
  </div>
</template>
