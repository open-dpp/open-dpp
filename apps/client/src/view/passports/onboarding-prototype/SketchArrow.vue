<script lang="ts" setup>
// PROTOTYPE, throw away. A hand-drawn arrow, rendered inside an <svg>.
import { computed } from "vue";
import { INK, type Pt, roughArrow } from "./onboarding-prototype";

const props = withDefaults(
  defineProps<{ from: Pt; to: Pt; seed?: number; bend?: number; color?: string; dashed?: boolean }>(),
  { seed: 1, bend: 0.25, color: INK, dashed: false },
);

const arrow = computed(() => roughArrow(props.from, props.to, props.seed, props.bend));
</script>

<template>
  <g
    fill="none"
    :stroke="props.color"
    stroke-linecap="round"
    stroke-linejoin="round"
    :stroke-dasharray="props.dashed ? '7 7' : undefined"
  >
    <path :d="arrow.shafts[0]" stroke-width="2.2" />
    <path :d="arrow.shafts[1]" stroke-width="1.2" opacity="0.7" />
    <path v-for="(d, i) in arrow.head" :key="i" :d="d" stroke-width="2.2" stroke-dasharray="none" />
  </g>
</template>
