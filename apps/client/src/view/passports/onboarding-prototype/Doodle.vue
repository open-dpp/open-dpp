<script lang="ts" setup>
// PROTOTYPE, throw away. Hand-drawn illustrations for the three onboarding steps.
import { computed } from "vue";
import {
  INK,
  roughCheck,
  roughEllipse,
  roughLine,
  roughRect,
  SKETCH_BLUE,
  SKETCH_GREEN,
  SKETCH_ORANGE,
} from "./onboarding-prototype";

const props = withDefaults(
  defineProps<{ kind: "templates" | "passport" | "presentation" | "welcome"; done?: boolean }>(),
  { done: false },
);

const uid = `doodle-${Math.random().toString(36).slice(2)}`;

const fills = {
  templates: SKETCH_BLUE,
  passport: SKETCH_GREEN,
  presentation: SKETCH_ORANGE,
  welcome: SKETCH_BLUE,
};
const fill = computed(() => fills[props.kind]);

const lines = (x: number, ys: number[], w: number, seed: number) =>
  ys.map((y, i) => roughLine({ x, y }, { x: x + w - (i % 2) * 12, y }, seed + i)).join(" ");

const shapes = computed(() => {
  switch (props.kind) {
    case "templates":
      return {
        paper: [roughRect(14, 30, 56, 58, 11), roughRect(30, 20, 56, 58, 21)],
        filled: roughRect(46, 10, 58, 60, 31),
        ink: lines(54, [26, 36, 46, 56], 40, 41),
      };
    case "passport":
      return {
        paper: [],
        filled: roughRect(30, 6, 62, 86, 12),
        ink: [
          roughEllipse(61, 32, 13, 13, 22),
          lines(40, [56, 66, 76], 42, 32),
        ].join(" "),
      };
    case "presentation":
      return {
        paper: [roughRect(36, 4, 48, 92, 13)],
        filled: roughRect(44, 18, 32, 32, 23),
        ink: [
          roughRect(48, 22, 8, 8, 33),
          roughRect(64, 22, 8, 8, 43),
          roughRect(48, 38, 8, 8, 53),
          roughEllipse(60, 70, 12, 7, 63),
          roughEllipse(60, 70, 3, 3, 73),
          roughLine({ x: 54, y: 88 }, { x: 66, y: 88 }, 83),
        ].join(" "),
      };
    default:
      return {
        paper: [roughRect(8, 24, 38, 52, 14), roughRect(82, 24, 30, 52, 34)],
        filled: roughRect(42, 12, 44, 70, 24),
        ink: [lines(50, [30, 40, 50], 28, 44), roughEllipse(64, 66, 8, 8, 54)].join(" "),
      };
  }
});
</script>

<template>
  <svg viewBox="0 0 120 100" class="overflow-visible" aria-hidden="true">
    <defs>
      <pattern
        :id="uid"
        patternUnits="userSpaceOnUse"
        width="7"
        height="7"
        patternTransform="rotate(-41)"
      >
        <line x1="0" y1="0" x2="0" y2="7" :stroke="fill" stroke-width="1.6" opacity="0.55" />
      </pattern>
    </defs>
    <g fill="none" :stroke="INK" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path v-for="(d, i) in shapes.paper" :key="i" :d="d" fill="#fff" />
      <path :d="shapes.filled" :fill="`url(#${uid})`" />
      <path :d="shapes.filled" fill="none" />
      <path :d="shapes.ink" stroke-width="1.8" />
    </g>
    <g v-if="props.done">
      <circle cx="98" cy="84" r="17" fill="#fff" />
      <path
        :d="roughCheck(86, 74, 24, 5)"
        fill="none"
        :stroke="SKETCH_GREEN"
        stroke-width="4"
        stroke-linecap="round"
      />
    </g>
  </svg>
</template>
