<script setup lang="ts">
// PROTOTYPE (wayfinder #1420, map #1413): "Four variants of the Challenge panel, switchable via
// `?variant=A|B|C|D` on any route, mounted globally in App.vue." Throwaway; development builds only.
// Open any page with ?variant=A to switch it on; "exit" switches it off again. The state is a stub
// (prototype-challenge-state.ts); "complete" stands in for the evaluator.
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import PrototypeSwitcher from "../../basics/PrototypeSwitcher.vue";
import {
  PROTOTYPE_VARIANT_NAMES,
  PROTOTYPE_VARIANTS,
  type PrototypeVariant,
  usePrototypeChallenge,
} from "./prototype-challenge-state.ts";
import { usePrototypeFrame } from "./prototype-frame.ts";
import ChallengePanelCorner from "./ChallengePanelCorner.vue";
import ChallengePanelDock from "./ChallengePanelDock.vue";
import ChallengePanelRail from "./ChallengePanelRail.vue";
import ChallengePanelTopbar from "./ChallengePanelTopbar.vue";

const route = useRoute();
const router = useRouter();
const frame = usePrototypeFrame();
const panel = usePrototypeChallenge();
const { state, activeIndex, ratingPending, finished, total } = panel;
const showControls = ref(false);

function isVariant(value: unknown): value is PrototypeVariant {
  return PROTOTYPE_VARIANTS.includes(value as PrototypeVariant);
}

watch(
  () => route.query.variant,
  (variant) => {
    if (isVariant(variant) && (variant !== state.value.variant || !state.value.active)) {
      panel.setVariant(variant);
    }
  },
  { immediate: true },
);

function change(variant: PrototypeVariant) {
  panel.setVariant(variant);
  router.replace({ query: { ...route.query, variant } });
}

function exit() {
  panel.exit();
  const { variant: _dropped, ...query } = route.query;
  router.replace({ query });
}

const readout = computed(() => {
  const outcomes = state.value.outcomes
    .map(
      (o, i) =>
        `${i + 1}:${o.state}${o.rating === undefined ? "" : o.rating ? `(${o.rating.score ?? "-"})` : "(skipped)"}`,
    )
    .join(" ");
  const phase = finished.value
    ? "finished"
    : ratingPending.value
      ? "rating pending"
      : `task ${activeIndex.value + 1}/${total.value} active`;
  const clock = state.value.clockShown
    ? ` · clock +${Math.round(state.value.clockOffsetMs / 3_600_000)}h`
    : "";
  return `${state.value.challengeId} · ${frame.value} · ${phase} · [${outcomes}] · ${state.value.expanded ? "expanded" : "collapsed"}${clock}`;
});
</script>

<template>
  <template v-if="state.active">
    <ChallengePanelDock v-if="state.variant === 'A'" :frame="frame" />
    <ChallengePanelCorner v-else-if="state.variant === 'B'" :frame="frame" />
    <ChallengePanelRail v-else-if="state.variant === 'C'" :frame="frame" />
    <!-- in the back office, variant D renders inside the top bar (Main.vue) -->
    <ChallengePanelTopbar
      v-else-if="state.variant === 'D' && frame !== 'back-office'"
      :frame="frame"
    />

    <div class="sr-only" aria-live="polite">{{ state.lastAnnouncement }}</div>

    <PrototypeSwitcher
      :variants="PROTOTYPE_VARIANTS"
      :names="PROTOTYPE_VARIANT_NAMES"
      :current="state.variant"
      @change="change"
    >
      <div
        v-if="showControls"
        class="flex max-w-full flex-wrap items-center justify-center gap-1 pb-1"
      >
        <button
          type="button"
          class="rounded bg-fuchsia-600 px-2 py-0.5 hover:bg-fuchsia-500 disabled:opacity-40"
          :disabled="activeIndex < 0"
          title="Stands in for the evaluator: the active Task completes by itself"
          @click="panel.simulateCompletion"
        >
          complete active task
        </button>
        <select
          class="rounded bg-white/10 px-1 py-0.5 text-xs"
          :value="state.challengeId"
          aria-label="Challenge"
          @change="
            panel.setChallenge(
              ($event.target as HTMLSelectElement).value as 'onboarding' | 'first-passport',
            )
          "
        >
          <option class="text-black" value="onboarding">onboarding</option>
          <option class="text-black" value="first-passport">first-passport</option>
        </select>
        <select
          class="rounded bg-white/10 px-1 py-0.5 text-xs"
          :value="state.lang"
          aria-label="Language"
          @change="panel.setLang(($event.target as HTMLSelectElement).value as 'app' | 'en' | 'de')"
        >
          <option class="text-black" value="app">lang: app</option>
          <option class="text-black" value="en">lang: en</option>
          <option class="text-black" value="de">lang: de</option>
        </select>
        <button
          type="button"
          class="rounded bg-white/10 px-2 py-0.5 hover:bg-white/20"
          @click="panel.toggleClock"
        >
          clock {{ state.clockShown ? "on" : "off" }}
        </button>
        <button
          type="button"
          class="rounded bg-white/10 px-2 py-0.5 hover:bg-white/20"
          @click="panel.reset"
        >
          reset
        </button>
        <button
          type="button"
          class="rounded bg-white/10 px-2 py-0.5 hover:bg-white/20"
          @click="exit"
        >
          exit
        </button>
        <button
          type="button"
          class="rounded px-2 py-0.5 hover:bg-white/20"
          @click="showControls = false"
        >
          ▴
        </button>
      </div>
      <button v-else type="button" class="pb-1 hover:underline" @click="showControls = true">
        controls ▾
      </button>
      <p
        v-if="showControls"
        class="max-w-[40rem] truncate pb-1 text-[10px] text-white/70"
        :title="readout"
      >
        {{ readout }}
      </p>
    </PrototypeSwitcher>
  </template>
</template>
