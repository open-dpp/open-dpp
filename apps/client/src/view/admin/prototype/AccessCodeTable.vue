<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: the Access Code page of #1421 as far as this
// ticket touches it. mode "link" (variants A, C): a used code links to its Replay. mode "merged"
// (variant B): every code is one row through its life, and a used one unfolds into its session.
import { Button, Column, DataTable, Message, Tag } from "primevue";
import { computed, ref } from "vue";
import {
  codes,
  durationMs,
  findSession,
  type ProtoCode,
  type ProtoSession,
} from "./replay-prototype-data.ts";
import { formatDate, formatElapsed } from "./replay-prototype-derive.ts";
import { CHALLENGE_TITLES } from "./replay-prototype-texts.ts";
import SessionOutcomeList from "./SessionOutcomeList.vue";
import TaskPips from "./TaskPips.vue";
import { useReplayLang } from "./use-replay-lang.ts";

const { mode } = defineProps<{ mode: "link" | "merged" }>();
const emit = defineEmits<{ watch: [sessionId: string]; delete: [session: ProtoSession] }>();
const { lang, rt } = useReplayLang();
const expanded = ref<Record<string, boolean>>({});

const rows = computed(() =>
  codes.value.map((code) => ({ ...code, session: findSession(code.sessionId) ?? null })),
);
type Row = (typeof rows.value)[number];

function stateLabel(row: Row): { label: string; severity: string } {
  const expires = new Date(row.issuedAt.getTime() + 7 * 24 * 3_600_000);
  if (row.state === "unused")
    return { label: rt("codeUnused", { date: formatDate(lang.value, expires) }), severity: "info" };
  if (row.state === "expired") return { label: rt("codeExpired"), severity: "secondary" };
  if (row.state === "withdrawn") return { label: rt("codeWithdrawn"), severity: "secondary" };
  if (row.session && !row.session.endedAt) return { label: rt("running"), severity: "warn" };
  return { label: rt("codeUsed"), severity: "success" };
}

function canWatch(row: Row): row is Row & { session: ProtoSession } {
  return Boolean(row.session?.endedAt);
}

function challengeLink(slug: ProtoCode["slug"]) {
  return `${window.location.origin}/challenge/${slug}`;
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
    >
      <div class="flex flex-col gap-1 text-sm">
        <span class="text-xs font-semibold text-gray-500">{{ rt("challengeLinks") }}</span>
        <span v-for="slug in ['first-passport', 'onboarding'] as const" :key="slug">
          {{ CHALLENGE_TITLES[slug]?.[lang] }} ·
          <span class="font-mono text-gray-600">{{ challengeLink(slug) }}</span>
        </span>
      </div>
      <Button :label="rt('issueCode')" icon="pi pi-plus" />
    </div>
    <Message severity="warn" size="small">{{ rt("overdueWarning") }}</Message>

    <DataTable
      v-model:expanded-rows="expanded"
      :value="rows"
      data-key="code"
      table-style="min-width: 50rem"
    >
      <Column v-if="mode === 'merged'" expander style="width: 3rem" />
      <Column :header="rt('code')">
        <template #body="{ data }">
          <span class="font-mono whitespace-nowrap">{{ data.code }}</span>
        </template>
      </Column>
      <Column :header="rt('challenge')">
        <template #body="{ data }">{{ CHALLENGE_TITLES[data.slug]?.[lang] }}</template>
      </Column>
      <Column :header="rt('issuedBy')">
        <template #body="{ data }">
          {{ data.issuedBy }}
          <span class="text-gray-500">· {{ formatDate(lang, data.issuedAt) }}</span>
        </template>
      </Column>
      <Column :header="rt('state')">
        <template #body="{ data }">
          <Tag :value="stateLabel(data).label" :severity="stateLabel(data).severity" rounded />
        </template>
      </Column>
      <Column :header="rt('participant')">
        <template #body="{ data }">{{ data.session?.name ?? "–" }}</template>
      </Column>
      <Column v-if="mode === 'merged'" :header="rt('tasks')">
        <template #body="{ data }">
          <TaskPips v-if="data.session" :session="data.session" />
        </template>
      </Column>
      <Column style="width: 10rem">
        <template #body="{ data }">
          <div class="flex justify-end">
            <Button
              v-if="canWatch(data)"
              :label="mode === 'merged' ? rt('watch') : rt('navReplays')"
              :icon="mode === 'merged' ? 'pi pi-play' : 'pi pi-arrow-right'"
              :icon-pos="mode === 'merged' ? 'left' : 'right'"
              size="small"
              :severity="mode === 'merged' ? undefined : 'secondary'"
              text
              @click="emit('watch', data.session.id)"
            />
          </div>
        </template>
      </Column>
      <template v-if="mode === 'merged'" #expansion="{ data }">
        <div v-if="data.session" class="flex flex-col gap-3 px-2 py-2">
          <div class="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-gray-600">
            <span>{{ rt("started") }}: {{ formatDate(lang, data.session.startedAt, true) }}</span>
            <span>{{ rt("duration") }}: {{ formatElapsed(durationMs(data.session)) }}</span>
            <span>{{
              rt("deletedOnDate", {
                date: formatDate(lang, new Date(data.session.startedAt.getTime() + 90 * 86_400_000)),
              })
            }}</span>
            <Button
              v-if="data.session.endedAt"
              class="ml-auto"
              :label="rt('deleteReplay')"
              icon="pi pi-trash"
              severity="danger"
              size="small"
              outlined
              @click="emit('delete', data.session)"
            />
          </div>
          <SessionOutcomeList :session="data.session" dense />
        </div>
        <p v-else class="px-2 py-2 text-sm text-gray-500">–</p>
      </template>
    </DataTable>
  </div>
</template>
