<script lang="ts" setup>
// PROTOTYPE, throw away. Hand-drawn loop around a target box, rendered inside an <svg>.
import { computed } from "vue";
import { type Box, roughEllipse, SKETCH_ORANGE } from "./onboarding-prototype";

const props = withDefaults(defineProps<{ box: Box; seed?: number; pad?: number; color?: string }>(), {
  seed: 3,
  pad: 10,
  color: SKETCH_ORANGE,
});

const d = computed(() => {
  const b = props.box;
  return roughEllipse(
    b.left + b.width / 2,
    b.top + b.height / 2,
    b.width / 2 + props.pad + 6,
    b.height / 2 + props.pad,
    props.seed,
  );
});
</script>

<template>
  <path :d="d" fill="none" :stroke="props.color" stroke-width="2.4" stroke-linecap="round" />
</template>
