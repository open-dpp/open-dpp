<script lang="ts" setup>
import { useI18n } from "vue-i18n";

const props = defineProps<{
  disabled?: boolean;
  /** Offers to take the file out of the field. Off while the field is empty. */
  removable?: boolean;
  /** Puts the buttons one above the other, beside the tall preview of a chosen file. */
  stacked?: boolean;
}>();
const emit = defineEmits<{ edit: []; remove: [] }>();
const { t } = useI18n();
</script>

<template>
  <div class="my-auto flex shrink gap-2" :class="props.stacked ? 'flex-col' : 'flex-row'">
    <Button
      v-tooltip.top="t('common.edit')"
      size="small"
      icon="icon-[mingcute--pencil-line]"
      :aria-label="t('common.edit')"
      :disabled="props.disabled"
      @click.prevent="emit('edit')"
    />
    <Button
      v-if="props.removable"
      v-tooltip.bottom="t('common.remove')"
      size="small"
      icon="icon-[mingcute--delete-2-line]"
      severity="danger"
      :aria-label="t('common.remove')"
      :disabled="props.disabled"
      @click.prevent="emit('remove')"
    />
  </div>
</template>
