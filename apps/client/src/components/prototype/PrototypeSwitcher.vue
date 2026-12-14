<script lang="ts" setup>
// PROTOTYPE tooling: floating bar that cycles `?<queryKey>=` through UI variants.
// Rendered only in dev builds, so a stray merge cannot ship it.
import { computed, onBeforeUnmount, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";

export interface PrototypeOption {
  key: string;
  name: string;
}

const props = withDefaults(
  defineProps<{
    variants: PrototypeOption[];
    queryKey?: string;
    /** Optional second dimension, cycled with ↑/↓ */
    states?: PrototypeOption[];
    stateQueryKey?: string;
  }>(),
  { queryKey: "variant", stateQueryKey: "sim", states: () => [] },
);

const route = useRoute();
const router = useRouter();
const isDev = import.meta.env.DEV;

function indexOf(list: PrototypeOption[], key: unknown) {
  const i = list.findIndex((v) => v.key === key);
  return i < 0 ? 0 : i;
}

const variantIndex = computed(() => indexOf(props.variants, route.query[props.queryKey]));
const current = computed(() => props.variants[variantIndex.value]);
const stateIndex = computed(() => indexOf(props.states, route.query[props.stateQueryKey]));
const currentState = computed(() => props.states[stateIndex.value]);

function setQuery(key: string, value: string) {
  router.replace({ query: { ...route.query, [key]: value } });
}

function cycle(delta: number) {
  const n = props.variants.length;
  setQuery(props.queryKey, props.variants[(variantIndex.value + delta + n) % n]!.key);
}

function cycleState(delta: number) {
  const n = props.states.length;
  if (!n) return;
  setQuery(props.stateQueryKey, props.states[(stateIndex.value + delta + n) % n]!.key);
}

function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  if (t && (t.closest("input, textarea, select, [contenteditable='true']") || t.isContentEditable)) {
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "ArrowLeft") cycle(-1);
  else if (e.key === "ArrowRight") cycle(1);
  else if (e.key === "ArrowUp" && props.states.length) cycleState(-1);
  else if (e.key === "ArrowDown" && props.states.length) cycleState(1);
  else return;
  e.preventDefault();
}

onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
</script>

<template>
  <div
    v-if="isDev"
    class="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-1.5 font-mono text-xs"
  >
    <div v-if="$slots.default" class="rounded-full bg-black/70 px-3 py-1 text-[11px] text-white/80">
      <slot />
    </div>
    <div
      class="flex items-center gap-1 rounded-full bg-fuchsia-700 p-1 text-white shadow-2xl ring-2 ring-white"
    >
      <button
        class="rounded-full px-2.5 py-1 hover:bg-white/20"
        title="Previous variant (←)"
        @click="cycle(-1)"
      >
        ←
      </button>
      <span class="min-w-56 px-2 text-center">
        <b>{{ current?.key }}</b> · {{ current?.name }}
      </span>
      <button
        class="rounded-full px-2.5 py-1 hover:bg-white/20"
        title="Next variant (→)"
        @click="cycle(1)"
      >
        →
      </button>
      <template v-if="states.length">
        <span class="mx-1 h-5 w-px bg-white/40" />
        <button
          class="rounded-full px-2.5 py-1 hover:bg-white/20"
          title="Previous state (↑)"
          @click="cycleState(-1)"
        >
          ↑
        </button>
        <span class="min-w-40 px-1 text-center">{{ currentState?.name }}</span>
        <button
          class="rounded-full px-2.5 py-1 hover:bg-white/20"
          title="Next state (↓)"
          @click="cycleState(1)"
        >
          ↓
        </button>
      </template>
    </div>
  </div>
</template>
