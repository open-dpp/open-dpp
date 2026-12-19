<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Variant A, the Replay page: facts on top, the player at
// full width with marks as pins above the timeline and one lane per tab, the outcomes as a table.
import { Button, Column, DataTable } from "primevue";
import { computed } from "vue";
import { deletionDate, durationMs, type ProtoSession } from "./replay-prototype-data.ts";
import {
  formatBytes,
  formatDate,
  formatElapsed,
  taskSummaries,
} from "./replay-prototype-derive.ts";
import { CHALLENGE_TITLES, TASK_GOALS } from "./replay-prototype-texts.ts";
import ReplayScrubber from "./ReplayScrubber.vue";
import ReplayStage from "./ReplayStage.vue";
import ReplayTransport from "./ReplayTransport.vue";
import { useDeleteReplay } from "./use-delete-replay.ts";
import { useReplayLang } from "./use-replay-lang.ts";
import { useReplayPlayer } from "./use-replay-player.ts";

const { session } = defineProps<{ session: ProtoSession }>();
const emit = defineEmits<{ back: [] }>();
const { lang, rt } = useReplayLang();
const player = useReplayPlayer(computed(() => session));
const confirmDelete = useDeleteReplay(() => emit("back"));

const facts = computed(() => {
  const recording = player.recording.value;
  const loads = recording.segments.length;
  const tabs = player.tabs.value.length;
  return [
    { label: rt("started"), value: formatDate(lang.value, session.startedAt, true) },
    { label: rt("duration"), value: formatElapsed(durationMs(session)) },
    { label: rt("language"), value: session.language.toUpperCase() },
    { label: rt("accessCode"), value: `${session.code} · ${session.issuedBy}`, mono: true },
    {
      label: rt("recording"),
      value: loads
        ? `${tabs > 1 ? rt("tabsSummary", { tabs, loads }) : rt("tabSummary", { loads })} · ${formatBytes(recording.bytes)}`
        : rt("noRecording"),
    },
    { label: rt("deletedOn"), value: formatDate(lang.value, deletionDate(session)) },
  ];
});

const outcomeRows = computed(() =>
  taskSummaries(session).map((t) => ({
    ...t,
    goal: TASK_GOALS[session.slug]?.[t.task - 1]?.[lang.value] ?? "",
  })),
);
const STATE_KEYS = {
  done: "done",
  "marked-done": "markedDone",
  "given-up": "givenUp",
  active: "running",
  "not-reached": "notReached",
} as const;
</script>

<template>
  <div class="flex flex-col gap-4">
    <div>
      <Button
        :label="rt('backToList')"
        icon="pi pi-arrow-left"
        severity="secondary"
        text
        size="small"
        @click="emit('back')"
      />
    </div>
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-xl font-bold">{{ session.name }}</h1>
        <p class="text-gray-600">{{ CHALLENGE_TITLES[session.slug]?.[lang] }}</p>
      </div>
      <Button
        :label="rt('deleteReplay')"
        icon="pi pi-trash"
        severity="danger"
        outlined
        @click="confirmDelete(session)"
      />
    </div>
    <dl class="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-3 xl:grid-cols-6">
      <div v-for="fact in facts" :key="fact.label">
        <dt class="text-xs font-semibold text-gray-500">{{ fact.label }}</dt>
        <dd :class="fact.mono ? 'font-mono' : ''">{{ fact.value }}</dd>
      </div>
    </dl>

    <section class="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <ReplayStage :player="player" :session="session" />
      <ReplayScrubber :player="player" :session="session" mode="pins" />
      <ReplayTransport :player="player" :session="session" />
    </section>

    <section class="rounded-xl border border-gray-200 bg-white shadow-sm">
      <h2 class="px-4 pt-4 text-base font-semibold">{{ rt("outcomes") }}</h2>
      <DataTable :value="outcomeRows" class="mt-2">
        <Column :header="rt('tasks')" style="width: 40%">
          <template #body="{ data }">
            <span class="font-semibold">{{ data.task }}.</span> {{ data.goal }}
          </template>
        </Column>
        <Column :header="rt('state')">
          <template #body="{ data }">
            {{ rt(STATE_KEYS[data.state as keyof typeof STATE_KEYS]) }}
            <span v-if="data.alreadyMet" class="text-gray-500">({{ rt("alreadyMet") }})</span>
          </template>
        </Column>
        <Column :header="rt('ease')">
          <template #body="{ data }">
            <span v-if="data.score !== null" class="tabular-nums">
              <i class="pi pi-star-fill text-xs text-amber-600" /> {{ data.score }} / 5
            </span>
            <span v-else class="text-gray-500">{{
              data.ratingSkipped ? rt("ratingSkipped") : "–"
            }}</span>
          </template>
        </Column>
        <Column :header="rt('comments')" style="width: 30%">
          <template #body="{ data }">
            <span v-if="data.comment" class="italic">“{{ data.comment }}”</span>
          </template>
        </Column>
        <Column style="width: 7rem">
          <template #body="{ data }">
            <Button
              v-if="data.startMs !== null && data.state !== 'not-reached'"
              :label="formatElapsed(data.startMs)"
              :aria-label="rt('jumpTo', { time: formatElapsed(data.startMs) })"
              icon="pi pi-play"
              size="small"
              text
              @click="player.seek(data.startMs)"
            />
          </template>
        </Column>
      </DataTable>
    </section>
  </div>
</template>
