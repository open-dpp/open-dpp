<script lang="ts" setup>
import { Button, Dialog } from "primevue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useReplayLoading } from "../../../composables/replay-loading.ts";
import { useReplayPlayer } from "../../../composables/replay-player.ts";
import { makeAccessCode } from "../../../lib/access-code.ts";
import type { AccessCodeWithSession } from "../../../lib/listed-challenge-session.ts";
import { formatDate, formatDateTime } from "../../../lib/replay-format.ts";
import ReplayControls from "./ReplayControls.vue";
import ReplayStage from "./ReplayStage.vue";
import ReplayTrack from "./ReplayTrack.vue";
import SessionOutcomeList from "./SessionOutcomeList.vue";

const { accessCode, challengeTitle } = defineProps<{
  /** A used code whose Challenge Session has ended and still has its Replay. */
  accessCode: AccessCodeWithSession;
  challengeTitle: string;
}>();
const emit = defineEmits<{ close: []; deleteReplay: [] }>();
const { t, locale } = useI18n();

const session = computed(() => accessCode.challengeSession);
const { replay, loading, loaded } = useReplayLoading(session);
const player = useReplayPlayer(replay);
const { timeline } = player;

const stageState = computed(() => {
  if (loading.value) return "loading";
  return loaded.value ? "ready" : "failed";
});
const currentTask = computed(
  () => timeline.value?.sectionAt(player.currentMs.value)?.number ?? null,
);
const started = computed(() => formatDateTime(locale.value, new Date(session.value.startedAt)));
const deletionDate = computed(() => formatDate(locale.value, new Date(session.value.deletionDate)));

/** A click on a Task in the rail jumps to where it came up. */
function jumpToTask(number: number) {
  const section = timeline.value?.sections.find((candidate) => candidate.number === number);
  if (section) player.seek(section.fromMs);
}
</script>

<template>
  <Dialog
    :visible="true"
    modal
    maximizable
    :draggable="false"
    :style="{ width: 'min(96rem, 96vw)' }"
    :pt="{ content: { class: 'flex min-h-0 flex-1' } }"
    @update:visible="(open: boolean) => !open && emit('close')"
  >
    <template #header>
      <div class="flex flex-wrap items-baseline gap-x-3" data-testid="replay-header">
        <span class="text-lg font-bold" data-replay-mask>{{ session.participantName }}</span>
        <span class="text-ink-muted">{{ challengeTitle }}</span>
        <span class="text-ink-muted text-sm tabular-nums">
          {{ started }} ·
          <span class="font-mono">{{ makeAccessCode(accessCode).maskedCode() }}</span>
        </span>
      </div>
    </template>
    <div class="flex min-h-0 w-full flex-1 flex-wrap gap-4 lg:flex-nowrap">
      <div class="flex min-w-0 flex-1 flex-col gap-3">
        <ReplayStage :player="player" :state="stageState" />
        <template v-if="timeline">
          <ReplayTrack :player="player" :timeline="timeline" :session="session" />
          <ReplayControls :player="player" :timeline="timeline" />
        </template>
      </div>
      <aside
        class="lg:border-rule flex w-full shrink-0 flex-col gap-3 overflow-y-auto lg:w-96 lg:border-l lg:pl-4"
      >
        <h2 class="text-ink-muted text-sm font-semibold">
          {{ t("challengeMode.admin.replay.outcomes") }}
        </h2>
        <SessionOutcomeList
          :session="session"
          :current-number="currentTask"
          seekable
          @select="jumpToTask"
        />
        <p class="text-ink-muted text-xs">
          {{ t("challengeMode.admin.session.deletedOn", { date: deletionDate }) }}
        </p>
        <Button
          :label="t('challengeMode.admin.deleteReplay.action')"
          icon="pi pi-trash"
          severity="danger"
          outlined
          size="small"
          class="self-start"
          data-testid="delete-replay"
          @click="emit('deleteReplay')"
        />
      </aside>
    </div>
  </Dialog>
</template>
