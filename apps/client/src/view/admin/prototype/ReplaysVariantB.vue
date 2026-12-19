<script setup lang="ts">
// PROTOTYPE (wayfinder #1429, map #1413). Variant B: one admin page "Challenge Mode". The Access
// Code list of #1421 is the list of sessions too: a used code unfolds into its outcomes, and
// "Watch" opens the Replay full screen, the player on the left and the Tasks as chapters on the right.
import { Button, Dialog } from "primevue";
import { computed } from "vue";
import { findSession, type ProtoSession } from "./replay-prototype-data.ts";
import { formatDate } from "./replay-prototype-derive.ts";
import { CHALLENGE_TITLES } from "./replay-prototype-texts.ts";
import AccessCodeTable from "./AccessCodeTable.vue";
import ReplayScrubber from "./ReplayScrubber.vue";
import ReplayStage from "./ReplayStage.vue";
import ReplayTransport from "./ReplayTransport.vue";
import SessionOutcomeList from "./SessionOutcomeList.vue";
import { useDeleteReplay } from "./use-delete-replay.ts";
import { useReplayLang } from "./use-replay-lang.ts";
import { useReplayPlayer } from "./use-replay-player.ts";

const { sessionId } = defineProps<{ sessionId?: string }>();
const emit = defineEmits<{ open: [sessionId: string | undefined] }>();
const { lang, rt } = useReplayLang();

const session = computed(() => findSession(sessionId));
const visible = computed({
  get: () => Boolean(session.value?.endedAt),
  set: (open: boolean) => {
    if (!open) emit("open", undefined);
  },
});
const player = useReplayPlayer(session);
const confirmDelete = useDeleteReplay(() => emit("open", undefined));

function remove(target: ProtoSession) {
  confirmDelete(target);
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <h1 class="text-xl font-bold">{{ rt("navChallengeMode") }}</h1>
    <AccessCodeTable mode="merged" @watch="emit('open', $event)" @delete="remove" />

    <Dialog
      v-model:visible="visible"
      modal
      maximizable
      :maximized="true"
      :draggable="false"
      :pt="{ content: { class: 'flex min-h-0 flex-1' } }"
    >
      <template #header>
        <div v-if="session" class="flex flex-wrap items-baseline gap-x-3">
          <span class="text-lg font-bold">{{ session.name }}</span>
          <span class="text-gray-600">{{ CHALLENGE_TITLES[session.slug]?.[lang] }}</span>
          <span class="text-sm text-gray-500 tabular-nums">
            {{ formatDate(lang, session.startedAt, true) }} ·
            <span class="font-mono">{{ session.code }}</span>
          </span>
        </div>
      </template>
      <div v-if="session" class="flex min-h-0 w-full flex-1 gap-4">
        <div class="flex min-w-0 flex-1 flex-col gap-3">
          <ReplayStage :player="player" :session="session" />
          <!-- Chosen on #1429: variant B with C's Task sections on the timeline. -->
          <ReplayScrubber :player="player" :session="session" mode="chapters" />
          <ReplayTransport :player="player" :session="session" />
        </div>
        <aside class="flex w-96 shrink-0 flex-col gap-3 overflow-y-auto border-l border-gray-200 pl-4">
          <h2 class="text-sm font-semibold text-gray-500">{{ rt("outcomes") }}</h2>
          <SessionOutcomeList :session="session" :player="player" />
          <p class="text-xs text-gray-500">
            {{ rt("deletedOnDate", { date: formatDate(lang, new Date(session.startedAt.getTime() + 90 * 86_400_000)) }) }}
          </p>
          <Button
            :label="rt('deleteReplay')"
            icon="pi pi-trash"
            severity="danger"
            outlined
            size="small"
            class="self-start"
            @click="remove(session)"
          />
        </aside>
      </div>
    </Dialog>
  </div>
</template>
