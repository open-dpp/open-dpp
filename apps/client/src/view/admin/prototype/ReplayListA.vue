<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Variant A, the list: a data table of Challenge Sessions,
// newest first, like the other admin lists. A row opens the Replay page.
import { Button, Column, DataTable, IconField, InputIcon, InputText, Select, Tag } from "primevue";
import { computed, ref } from "vue";
import {
  deletionDate,
  durationMs,
  fixture,
  recordingOf,
  visibleSessions,
  type ProtoSession,
} from "./replay-prototype-data.ts";
import {
  averageEase,
  commentCount,
  formatBytes,
  formatClock,
  formatDate,
  formatElapsed,
} from "./replay-prototype-derive.ts";
import { CHALLENGE_TITLES } from "./replay-prototype-texts.ts";
import TaskPips from "./TaskPips.vue";
import { useDeleteReplay } from "./use-delete-replay.ts";
import { useReplayLang } from "./use-replay-lang.ts";

const emit = defineEmits<{ open: [sessionId: string] }>();
const { lang, rt } = useReplayLang();
const confirmDelete = useDeleteReplay();

const challenge = ref<string>("all");
const search = ref("");
const challengeOptions = computed(() => [
  { label: rt("allChallenges"), value: "all" },
  ...Object.entries(CHALLENGE_TITLES).map(([value, title]) => ({ label: title[lang.value], value })),
]);

const rows = computed(() =>
  visibleSessions.value
    .filter((s) => challenge.value === "all" || s.slug === challenge.value)
    .filter((s) => s.name.toLowerCase().includes(search.value.trim().toLowerCase()))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()),
);

function recordingLabel(session: ProtoSession): string {
  const recording = recordingOf(session, fixture.value);
  if (session.recording === "none") return rt("noRecording");
  if (recording.cutOffMs !== null)
    return `${formatBytes(recording.bytes)} · ${rt("cutOffAt", { time: formatElapsed(recording.cutOffMs) })}`;
  return formatBytes(recording.bytes);
}

function endLabel(session: ProtoSession): string {
  const keys = {
    finished: "endFinished",
    "signed-out": "endSignedOut",
    "time-limit": "endTimeLimit",
    "new-start": "endNewStart",
  } as const;
  return session.endReason ? rt(keys[session.endReason]) : rt("running");
}

function open(session: ProtoSession) {
  if (session.endedAt) emit("open", session.id);
}
</script>

<template>
  <DataTable
    :value="rows"
    table-style="min-width: 60rem"
    row-hover
    :row-class="(row: ProtoSession) => (row.endedAt ? 'cursor-pointer' : '')"
    @row-click="open($event.data)"
  >
    <template #header>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xl font-bold">{{ rt("navReplays") }}</span>
        <div class="flex flex-wrap items-center gap-2">
          <Select
            v-model="challenge"
            :options="challengeOptions"
            option-label="label"
            option-value="value"
            size="small"
          />
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText v-model="search" :placeholder="rt('searchName')" size="small" />
          </IconField>
        </div>
      </div>
    </template>
    <template #empty>
      <p class="py-6 text-center text-gray-500">{{ rt("noSessions") }}</p>
    </template>
    <Column :header="rt('participant')">
      <template #body="{ data }">
        <span class="font-semibold">{{ data.name }}</span>
        <span class="ml-2 rounded border border-gray-200 px-1 text-xs text-gray-500 uppercase">
          {{ data.language }}
        </span>
      </template>
    </Column>
    <Column :header="rt('challenge')">
      <template #body="{ data }">{{ CHALLENGE_TITLES[data.slug]?.[lang] }}</template>
    </Column>
    <Column :header="rt('started')">
      <template #body="{ data }">
        <span class="tabular-nums">{{ formatDate(lang, data.startedAt, true) }}</span>
      </template>
    </Column>
    <Column :header="rt('duration')">
      <template #body="{ data }">
        <Tag v-if="!data.endedAt" :value="rt('running')" severity="warn" rounded />
        <span v-else v-tooltip.top="endLabel(data)" class="tabular-nums">
          {{ formatElapsed(durationMs(data)) }}
        </span>
      </template>
    </Column>
    <Column :header="rt('tasks')">
      <template #body="{ data }"><TaskPips :session="data" /></template>
    </Column>
    <Column :header="rt('ease')">
      <template #body="{ data }">
        <span v-if="averageEase(data) !== null" class="tabular-nums">
          <i class="pi pi-star-fill text-xs text-amber-600" /> {{ averageEase(data)?.toFixed(1) }}
        </span>
        <span v-else class="text-gray-400">–</span>
        <span v-if="commentCount(data)" class="ml-2 text-gray-500" :aria-label="rt('comments')">
          <i class="pi pi-comment text-xs" /> {{ commentCount(data) }}
        </span>
      </template>
    </Column>
    <Column :header="rt('recording')">
      <template #body="{ data }">
        <span :class="data.recording === 'none' ? 'text-gray-500' : ''" class="tabular-nums">
          {{ recordingLabel(data) }}
        </span>
      </template>
    </Column>
    <Column :header="rt('deletedOn')">
      <template #body="{ data }">
        <span class="tabular-nums">{{ formatDate(lang, deletionDate(data)) }}</span>
      </template>
    </Column>
    <Column style="width: 7rem">
      <template #body="{ data }">
        <div class="flex justify-end gap-1">
          <Button
            v-if="data.endedAt"
            icon="pi pi-trash"
            severity="secondary"
            text
            rounded
            size="small"
            :aria-label="rt('deleteReplay')"
            @click.stop="confirmDelete(data)"
          />
          <span
            v-else
            v-tooltip.left="rt('runningNote', { time: formatClock(lang, data.startedAt) })"
            class="pi pi-info-circle p-2 text-gray-400"
          />
        </div>
      </template>
    </Column>
  </DataTable>
</template>
