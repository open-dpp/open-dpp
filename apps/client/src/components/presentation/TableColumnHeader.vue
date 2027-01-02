<script lang="ts" setup>
defineProps<{
  header: string;
  description: string;
}>();
</script>

<template>
  <span class="inline-flex items-center gap-1">
    {{ header }}
    <span v-if="description" v-tooltip.top="description" class="inline-flex shrink-0">
      <span class="icon-[mingcute--information-line] size-4 text-gray-400" aria-hidden="true" />
    </span>
  </span>
</template>
