<script setup lang="ts" generic="T extends string | number">
import type { z } from "zod";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { LockClosedIcon } from "@heroicons/vue/24/outline";

type ParsedDraft = { valid: true; value: T | null } | { valid: false };

const props = defineProps<{
  /** The setting as the server reports it. A new object puts what the field shows back to it. */
  setting: { value: T | null; locked?: boolean };
  loading: boolean;
  isSaving: boolean;
  translationKey: string;
  /** Reads what the admin typed, trimmed and never empty, into the setting's value. */
  schema: z.ZodType<T, string>;
  /** Whether an empty field clears the setting. Without it an empty field is invalid. */
  clearable?: boolean;
  inputmode?: "text" | "url" | "numeric";
}>();
const emit = defineEmits<{
  (e: "commit", value: T | null): void;
}>();

const { t } = useI18n();

const draft = ref(asText(props.setting.value));

watch(
  () => props.setting,
  (next) => {
    draft.value = asText(next.value);
  },
);

function asText(value: T | null): string {
  return value === null ? "" : String(value);
}

const parsed = computed<ParsedDraft>(() => {
  const trimmed = draft.value.trim();
  if (trimmed.length === 0) {
    return props.clearable ? { valid: true, value: null } : { valid: false };
  }
  const result = props.schema.safeParse(trimmed);
  return result.success ? { valid: true, value: result.data } : { valid: false };
});

const validationError = computed<string | null>(() =>
  parsed.value.valid
    ? null
    : t(`organizations.admin.instanceSettings.${props.translationKey}.invalid`),
);

function commit() {
  if (props.setting.locked || props.isSaving || !parsed.value.valid) {
    return;
  }
  if (parsed.value.value === props.setting.value) {
    return;
  }
  emit("commit", parsed.value.value);
}
</script>

<template>
  <Card v-if="!loading">
    <template #content>
      <div class="flex flex-col gap-3">
        <div class="flex flex-col">
          <span class="font-medium">
            {{ t(`organizations.admin.instanceSettings.${translationKey}.title`) }}
          </span>
          <span class="text-sm text-gray-500">
            {{ t(`organizations.admin.instanceSettings.${translationKey}.description`) }}
          </span>
        </div>
        <InputText
          v-model="draft"
          :placeholder="t(`organizations.admin.instanceSettings.${translationKey}.placeholder`)"
          :disabled="setting.locked || isSaving"
          :invalid="!!validationError"
          :inputmode="inputmode ?? 'text'"
          autocomplete="off"
          @blur="commit"
          @keyup.enter="commit"
        />
        <small v-if="validationError" class="text-red-500">{{ validationError }}</small>
        <span v-if="setting.locked" class="mt-1 flex items-center gap-1 text-sm text-amber-600">
          <LockClosedIcon class="size-4" />
          {{ t("organizations.admin.instanceSettings.lockedByEnv") }}
        </span>
      </div>
    </template>
  </Card>
</template>
