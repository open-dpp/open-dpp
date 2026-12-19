<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Variant C: a split view on one route. Sessions on the
// left, grouped by day; the selected one on the right with the Tasks as chapters on the timeline
// and a transcript of what happened that follows the playhead.
import { Button, InputText, SelectButton } from "primevue";
import { computed, ref } from "vue";
import {
  deletionDate,
  findSession,
  NOW,
  visibleSessions,
  type ProtoSession,
} from "./replay-prototype-data.ts";
import { formatClock, formatDate, formatElapsed } from "./replay-prototype-derive.ts";
import { durationMs } from "./replay-prototype-data.ts";
import { CHALLENGE_TITLES } from "./replay-prototype-texts.ts";
import EventTranscript from "./EventTranscript.vue";
import ReplayScrubber from "./ReplayScrubber.vue";
import ReplayStage from "./ReplayStage.vue";
import ReplayTransport from "./ReplayTransport.vue";
import TaskPips from "./TaskPips.vue";
import { useDeleteReplay } from "./use-delete-replay.ts";
import { useReplayLang } from "./use-replay-lang.ts";
import { useReplayPlayer } from "./use-replay-player.ts";

const { sessionId } = defineProps<{ sessionId?: string }>();
const emit = defineEmits<{ open: [sessionId: string | undefined] }>();
const { lang, rt } = useReplayLang();

const challenge = ref<string>("all");
const search = ref("");
const filterOptions = computed(() => [
  { label: rt("allChallenges"), value: "all" },
  ...Object.entries(CHALLENGE_TITLES).map(([value, title]) => ({ label: title[lang.value], value })),
]);

const groups = computed(() => {
  const today = NOW.toDateString();
  const sorted = visibleSessions.value
    .filter((s) => challenge.value === "all" || s.slug === challenge.value)
    .filter((s) => s.name.toLowerCase().includes(search.value.trim().toLowerCase()))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  return sorted.reduce<{ label: string; sessions: ProtoSession[] }[]>((acc, s) => {
    const label =
      s.startedAt.toDateString() === today ? rt("today") : formatDate(lang.value, s.startedAt);
    const last = acc.at(-1);
    return last?.label === label
      ? [...acc.slice(0, -1), { label, sessions: [...last.sessions, s] }]
      : [...acc, { label, sessions: [s] }];
  }, []);
});

const session = computed(() => {
  const chosen = findSession(sessionId);
  return chosen?.endedAt ? chosen : undefined;
});
const player = useReplayPlayer(session);
const confirmDelete = useDeleteReplay(() => emit("open", undefined));
</script>

<template>
  <div class="flex h-[calc(100vh-7rem)] min-h-[36rem] gap-4">
    <aside class="flex w-80 shrink-0 flex-col gap-2 overflow-hidden">
      <h1 class="text-xl font-bold">{{ rt("navReplays") }}</h1>
      <SelectButton
        v-model="challenge"
        :options="filterOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        size="small"
        class="flex-wrap"
      />
      <InputText v-model="search" :placeholder="rt('searchName')" size="small" />
      <div class="min-h-0 flex-1 overflow-y-auto">
        <p v-if="!groups.length" class="py-6 text-sm text-gray-500">{{ rt("noSessions") }}</p>
        <section v-for="group in groups" :key="group.label" class="mb-3">
          <h2 class="mb-1 text-xs font-semibold text-gray-400">{{ group.label }}</h2>
          <ul class="flex flex-col gap-1">
            <li v-for="item in group.sessions" :key="item.id">
              <button
                type="button"
                class="w-full rounded-md border px-3 py-2 text-left text-sm disabled:cursor-default"
                :class="
                  item.id === session?.id
                    ? 'border-gray-900 bg-gray-50'
                    : 'border-gray-200 bg-white hover:bg-gray-50'
                "
                :disabled="!item.endedAt"
                @click="emit('open', item.id)"
              >
                <span class="flex items-baseline justify-between gap-2">
                  <span class="font-semibold">{{ item.name }}</span>
                  <span class="text-xs text-gray-500 tabular-nums">
                    {{ formatClock(lang, item.startedAt).slice(0, 5) }}
                  </span>
                </span>
                <span class="block text-gray-600">{{ CHALLENGE_TITLES[item.slug]?.[lang] }}</span>
                <span class="mt-1 flex items-center justify-between gap-2">
                  <TaskPips :session="item" />
                  <span class="text-xs text-gray-500 tabular-nums">
                    <template v-if="!item.endedAt">{{ rt("running") }}</template>
                    <template v-else-if="item.recording === 'none'">{{ rt("noRecording") }}</template>
                    <template v-else>{{ formatElapsed(durationMs(item)) }}</template>
                  </span>
                </span>
              </button>
            </li>
          </ul>
        </section>
      </div>
    </aside>

    <main class="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto">
      <p v-if="!session" class="m-auto text-gray-500">{{ rt("selectSession") }}</p>
      <template v-else>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h2 class="text-lg font-bold">{{ session.name }}</h2>
          <span class="text-gray-600">{{ CHALLENGE_TITLES[session.slug]?.[lang] }}</span>
          <span class="text-sm text-gray-500 tabular-nums">
            {{ formatDate(lang, session.startedAt, true) }} · {{ session.language.toUpperCase() }} ·
            <span class="font-mono">{{ session.code }}</span> ·
            {{ rt("deletedOnDate", { date: formatDate(lang, deletionDate(session)) }) }}
          </span>
          <Button
            class="ml-auto"
            icon="pi pi-trash"
            severity="secondary"
            text
            rounded
            :aria-label="rt('deleteReplay')"
            v-tooltip.left="rt('deleteReplay')"
            @click="confirmDelete(session)"
          />
        </div>
        <div class="grid min-h-0 grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div class="flex min-w-0 flex-col gap-3">
            <ReplayStage :player="player" :session="session" />
            <ReplayScrubber :player="player" :session="session" mode="chapters" />
            <ReplayTransport :player="player" :session="session" compact />
          </div>
          <EventTranscript :player="player" :session="session" class="max-h-[32rem] 2xl:max-h-none" />
        </div>
      </template>
    </main>
  </div>
</template>
