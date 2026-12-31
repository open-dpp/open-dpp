<script lang="ts" setup>
import { CustomDomainHostnameSchema } from "@open-dpp/dto";
import InputText from "primevue/inputtext";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

/** The hostname in the form it is stored in, or null while the input is not a valid one. */
const hostname = defineModel<string | null>({ required: true });
defineProps<{ id: string; label: string }>();

const { t } = useI18n();

const text = ref("");
const leftField = ref(false);
const isInvalid = computed(
  () => leftField.value && text.value.trim() !== "" && hostname.value === null,
);

watch(text, (value) => {
  const parsed = CustomDomainHostnameSchema.safeParse(value);
  hostname.value = parsed.success ? parsed.data : null;
});
</script>

<template>
  <div class="flex flex-col gap-2">
    <label :for="id" class="text-ink text-sm leading-snug font-medium">{{ label }}</label>
    <InputText
      :id="id"
      v-model="text"
      placeholder="passports.example.com"
      inputmode="url"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      :invalid="isInvalid"
      :aria-describedby="`${id}-hint`"
      data-testid="custom-domain-hostname"
      @blur="leftField = true"
    />
    <small :id="`${id}-hint`" :class="isInvalid ? 'text-status-danger' : 'text-ink-muted'">
      {{ t("organizations.customDomain.hostnameHint") }}
    </small>
  </div>
</template>
