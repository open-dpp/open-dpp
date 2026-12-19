<script setup lang="ts" generic="Key extends string">
// PROTOTYPE switcher bar: cycles through UI variants with the arrows or the ← and → keys. Only
// mounted in development builds. Deliberately unlike the app (dark pill), so it is not judged
// as part of a design.
import { onBeforeUnmount, onMounted } from "vue";

const { variants, names, current } = defineProps<{
  variants: readonly Key[];
  names: Record<Key, string>;
  current: Key;
}>();
const emit = defineEmits<{ change: [variant: Key] }>();

function step(delta: number) {
  const index = variants.indexOf(current);
  const next = variants[(index + delta + variants.length) % variants.length];
  if (next !== undefined) emit("change", next);
}

function onKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  if (target?.closest("input, textarea, select, [contenteditable]")) return;
  if (event.key === "ArrowLeft") step(-1);
  if (event.key === "ArrowRight") step(1);
}

onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
</script>

<template>
  <div
    class="fixed top-2 left-1/2 z-[3000] flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-col items-center gap-1 rounded-2xl bg-gray-950/95 px-2 py-1 font-mono text-xs text-white shadow-lg ring-2 ring-fuchsia-500"
    data-prototype="switcher"
  >
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="rounded-full px-2 py-1 hover:bg-white/20"
        aria-label="Previous variant"
        @click="step(-1)"
      >
        ←
      </button>
      <span class="px-1 whitespace-nowrap"> PROTOTYPE {{ current }} · {{ names[current] }} </span>
      <button
        type="button"
        class="rounded-full px-2 py-1 hover:bg-white/20"
        aria-label="Next variant"
        @click="step(1)"
      >
        →
      </button>
    </div>
    <slot />
  </div>
</template>
