<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413): "Three variants of the Replay view for instance admins,
// switchable via ?variant=A|B|C on the development-only routes /admin/replays,
// /admin/replays/codes and /admin/replays/:sessionId." Throwaway; development builds only.
// Every Replay plays the same recorded First Passport run (replay-fixture.json.gz); the sessions,
// codes and outcomes are stubs, and deleting only drops a row until the page reloads.
import { computed, onBeforeUnmount, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import PrototypeSwitcher from "../../../components/basics/PrototypeSwitcher.vue";
import AccessCodeTable from "./AccessCodeTable.vue";
import { emptyScenario, findSession, fixtureError } from "./replay-prototype-data.ts";
import {
  isReplayVariant,
  REPLAY_VARIANT_NAMES,
  REPLAY_VARIANTS,
  replayVariant,
  type ReplayVariant,
} from "./replay-prototype-nav.ts";
import ReplayListA from "./ReplayListA.vue";
import ReplayPageA from "./ReplayPageA.vue";
import ReplaysVariantB from "./ReplaysVariantB.vue";
import ReplaysVariantC from "./ReplaysVariantC.vue";
import { useReplayLang } from "./use-replay-lang.ts";

const route = useRoute();
const router = useRouter();
const { locale } = useI18n();
const { rt } = useReplayLang();

const variant = computed<ReplayVariant>(() =>
  isReplayVariant(route.query.variant) ? route.query.variant : "A",
);
const sessionId = computed(() =>
  typeof route.params.sessionId === "string" ? route.params.sessionId : undefined,
);
const onCodesPage = computed(() => route.name === "ReplayCodesPrototype");
const session = computed(() => findSession(sessionId.value));

watch(variant, (next) => (replayVariant.value = next), { immediate: true });
watch(
  () => route.query.scenario,
  (scenario) => (emptyScenario.value = scenario === "empty"),
  { immediate: true },
);
onBeforeUnmount(() => (emptyScenario.value = false));

function open(id: string | undefined) {
  void router.push({ path: id ? `/admin/replays/${id}` : "/admin/replays", query: route.query });
}
function changeVariant(next: ReplayVariant) {
  void router.replace({ query: { ...route.query, variant: next } });
}
function setQuery(name: string, value: string) {
  void router.replace({ query: { ...route.query, [name]: value } });
}
function setLanguage(event: Event) {
  locale.value = (event.target as HTMLSelectElement).value as typeof locale.value;
}
</script>

<template>
  <section class="p-3">
    <p v-if="fixtureError" class="text-red-700">PROTOTYPE: {{ fixtureError }}</p>
    <template v-if="variant === 'B'">
      <ReplaysVariantB :session-id="sessionId" @open="open" />
    </template>
    <template v-else-if="onCodesPage">
      <h1 class="mb-3 text-xl font-bold">{{ rt("navAccessCodes") }}</h1>
      <AccessCodeTable mode="link" @watch="open" />
    </template>
    <template v-else-if="variant === 'A'">
      <ReplayPageA v-if="session?.endedAt" :key="session.id" :session="session" @back="open(undefined)" />
      <ReplayListA v-else @open="open" />
    </template>
    <ReplaysVariantC v-else :session-id="sessionId" @open="open" />

    <PrototypeSwitcher
      :variants="REPLAY_VARIANTS"
      :names="REPLAY_VARIANT_NAMES"
      :current="variant"
      @change="changeVariant"
    >
      <div class="flex items-center gap-2 pb-1">
        <select
          :value="route.query.scenario === 'empty' ? 'empty' : 'sessions'"
          class="rounded bg-white/10 px-1 py-0.5 text-xs"
          aria-label="Scenario"
          @change="setQuery('scenario', ($event.target as HTMLSelectElement).value)"
        >
          <option value="sessions" class="text-black">6 sessions</option>
          <option value="empty" class="text-black">no sessions yet</option>
        </select>
        <select
          :value="String(locale).startsWith('de') ? 'de' : 'en'"
          class="rounded bg-white/10 px-1 py-0.5 text-xs"
          aria-label="Language"
          @change="setLanguage"
        >
          <option value="en" class="text-black">en</option>
          <option value="de" class="text-black">de</option>
        </select>
        <span class="text-[10px] text-white/70">every Replay plays the same recorded run</span>
      </div>
    </PrototypeSwitcher>
  </section>
</template>
