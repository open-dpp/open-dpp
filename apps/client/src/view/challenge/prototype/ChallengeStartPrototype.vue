<script setup lang="ts">
// PROTOTYPE (wayfinder #1428, map #1413): "Three variants of the Challenge start page, switchable
// via ?variant=A|B|C on the development-only route /challenge/:slug; ?scenario= stands in for the
// availability answer and for the outcome of a start." Throwaway; nothing talks to the backend.
// A successful start opens the landing page with the panel prototype's dock (#1420, variant A).
import { computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import PrototypeSwitcher from "../../../components/basics/PrototypeSwitcher.vue";
import StartVariantCard from "./StartVariantCard.vue";
import StartVariantDossier from "./StartVariantDossier.vue";
import StartVariantSteps from "./StartVariantSteps.vue";
import {
  START_SCENARIOS,
  START_VARIANT_NAMES,
  START_VARIANTS,
  type StartScenario,
  type StartVariant,
  useStartPrototype,
} from "./start-prototype-state.ts";

const route = useRoute();
const router = useRouter();
const page = useStartPrototype();
const SLUGS = ["onboarding", "first-passport", "no-such-challenge"];

const variant = computed<StartVariant>(() =>
  START_VARIANTS.includes(route.query.variant as StartVariant)
    ? (route.query.variant as StartVariant)
    : "A",
);
const scenario = computed<StartScenario>(() =>
  START_SCENARIOS.includes(route.query.scenario as StartScenario)
    ? (route.query.scenario as StartScenario)
    : "ready",
);
const slug = computed(() => String(route.params.slug ?? ""));

watch([slug, scenario], ([nextSlug, nextScenario]) => page.configure(nextSlug, nextScenario), {
  immediate: true,
});

function changeVariant(next: StartVariant) {
  void router.replace({ query: { ...route.query, variant: next } });
}
function changeScenario(event: Event) {
  const next = (event.target as HTMLSelectElement).value;
  void router.replace({ query: { ...route.query, scenario: next } });
}
function changeSlug(event: Event) {
  const next = (event.target as HTMLSelectElement).value;
  void router.replace({ path: `/challenge/${next}`, query: route.query });
}
</script>

<template>
  <StartVariantCard v-if="variant === 'A'" />
  <StartVariantDossier v-else-if="variant === 'B'" />
  <StartVariantSteps v-else />
  <PrototypeSwitcher
    :variants="START_VARIANTS"
    :names="START_VARIANT_NAMES"
    :current="variant"
    @change="changeVariant"
  >
    <div class="flex items-center gap-2 pb-1">
      <select
        :value="slug"
        class="rounded bg-white/10 px-1 py-0.5 text-xs"
        aria-label="Challenge"
        @change="changeSlug"
      >
        <option v-for="option in SLUGS" :key="option" :value="option" class="text-black">
          {{ option }}
        </option>
      </select>
      <select
        :value="scenario"
        class="rounded bg-white/10 px-1 py-0.5 text-xs"
        aria-label="Scenario"
        @change="changeScenario"
      >
        <option v-for="option in START_SCENARIOS" :key="option" :value="option" class="text-black">
          {{ option }}
        </option>
      </select>
    </div>
  </PrototypeSwitcher>
</template>
