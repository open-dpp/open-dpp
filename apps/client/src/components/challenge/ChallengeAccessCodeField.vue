<script setup lang="ts">
import { InputText, Message } from "primevue";
import { type ComponentPublicInstance, nextTick, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

const {
  id,
  error = null,
  disabled = false,
} = defineProps<{
  id: string;
  /** Shown in place of the hint. */
  error?: string | null;
  disabled?: boolean;
}>();
/** The code as shown: upper case, a hyphen after the fourth character. */
const code = defineModel<string>({ required: true });

const { t } = useI18n();
const input = useTemplateRef<ComponentPublicInstance>("input");

// A character the code drops leaves the code unchanged, so the field would keep showing it.
async function type(typed: string | undefined) {
  code.value = typed ?? "";
  await nextTick();
  const element = input.value?.$el as HTMLInputElement | undefined;
  if (element && element.value !== code.value) element.value = code.value;
}

defineExpose({ focus: () => (input.value?.$el as HTMLElement | undefined)?.focus() });
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="id" class="text-ink text-sm font-medium">
      {{ t("challengeMode.accessCode.label") }}
    </label>
    <!-- room for a code typed with spaces and hyphens; it keeps 8 characters -->
    <InputText
      :id="id"
      ref="input"
      :model-value="code"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      :placeholder="t('challengeMode.accessCode.placeholder')"
      maxlength="16"
      class="font-mono tracking-widest uppercase"
      :disabled="disabled"
      :invalid="!!error"
      :aria-describedby="error ? `${id}-error` : `${id}-hint`"
      fluid
      @update:model-value="type"
    />
    <Message
      v-if="error"
      :id="`${id}-error`"
      size="small"
      severity="error"
      variant="simple"
      :data-testid="`${id}-error`"
    >
      {{ error }}
    </Message>
    <p v-else :id="`${id}-hint`" class="text-ink-muted text-xs">
      {{ t("challengeMode.accessCode.hint") }}
    </p>
  </div>
</template>
