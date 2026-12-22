<script setup lang="ts">
// The Challenge panel of wayfinder #1420: a dock on the bottom edge of every frame. It shows only
// while this browser has a Challenge Session, which only the backend can tell.
import Button from "primevue/button";
import { computed, onBeforeUnmount, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { useChallengeLanguage } from "../../../composables/challenge-language.ts";
import { useChallengeRecorder } from "../../../composables/challenge-recorder.ts";
import { useChallengeSessionPolling } from "../../../composables/challenge-session-polling.ts";
import { makeChallengeProgress, type TaskEnd } from "../../../lib/challenge-progress.ts";
import { useChallengeDockStore } from "../../../stores/challenge-dock.ts";
import { useChallengeSessionStore } from "../../../stores/challenge-session.ts";
import ChallengeDockBarMessage from "./ChallengeDockBarMessage.vue";
import ChallengeDockSheet from "./ChallengeDockSheet.vue";

const ANNOUNCEMENTS: Record<TaskEnd["kind"], string> = {
  done: "challengeMode.dock.taskDone",
  "already-done": "challengeMode.dock.taskAlreadyDone",
  "given-up": "challengeMode.dock.taskGivenUp",
};

const { t } = useI18n();
const language = useChallengeLanguage();
const session = useChallengeSessionStore();
const dock = useChallengeDockStore();
const route = useRoute();

const progress = computed(() => session.progress && makeChallengeProgress(session.progress));
/** The back office has a sidebar from `lg` up; the sign-in pages and public passports have none. */
const inBackOffice = computed(
  () => route.meta.layout !== "presentation" && route.meta.layout !== "none",
);
const toggleLabel = computed(() =>
  dock.expanded ? t("challengeMode.dock.hideTasks") : t("challengeMode.dock.showTasks"),
);
/** What the polite live region says: the Tasks that ended with the latest answer. */
const announcement = computed(() =>
  session.lastTaskEnds.map(({ kind, number }) => t(ANNOUNCEMENTS[kind], { n: number })).join(", "),
);

/** The dock reserves its height at the bottom of the page instead of covering its last lines. */
function reserveHeight(shown: boolean) {
  document.body.style.paddingBottom = shown ? "4rem" : "";
}

useChallengeSessionPolling();
// every tab that shows the dock records its own segments of the Replay
useChallengeRecorder();
watch(() => session.progress, dock.observe);
watch(() => session.progress !== null, reserveHeight);
// a failure shows in the sheet, so an action from the collapsed bar opens it
watch(
  () => session.failed,
  (failed) => failed && dock.setExpanded(true),
);
onBeforeUnmount(() => reserveHeight(false));
</script>

<template>
  <div
    v-if="session.progress && progress"
    class="fixed inset-x-0 bottom-0 z-40"
    :class="{ 'lg:left-72': inBackOffice }"
    data-testid="challenge-dock"
  >
    <div
      v-if="dock.expanded"
      id="challenge-dock-sheet"
      class="border-rule bg-surface max-h-[70vh] overflow-y-auto border-t shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]"
      data-testid="challenge-dock-sheet"
    >
      <ChallengeDockSheet :progress="session.progress" />
    </div>
    <div
      class="border-rule bg-surface flex h-16 items-center gap-3 border-t px-4 sm:gap-4 sm:px-6 lg:px-8"
      data-testid="challenge-dock-bar"
    >
      <div class="flex shrink-0 flex-col">
        <!-- Label Caps for the Challenge title, as decided in wayfinder #1420 -->
        <span
          class="text-ink-muted hidden text-xs font-semibold tracking-[0.08em] uppercase sm:block"
        >
          {{ progress.titleIn(language) }}
        </span>
        <template v-if="progress.counterNumber()">
          <span class="text-ink hidden text-sm font-semibold tabular-nums sm:block">
            {{
              t("challengeMode.dock.taskOf", {
                n: progress.counterNumber(),
                total: session.progress.taskCount,
              })
            }}
          </span>
          <span
            class="text-ink text-sm font-semibold tabular-nums sm:hidden"
            data-testid="challenge-dock-counter-short"
          >
            {{
              t("challengeMode.dock.taskShort", {
                n: progress.counterNumber(),
                total: session.progress.taskCount,
              })
            }}
          </span>
        </template>
      </div>
      <span class="bg-rule h-8 w-px shrink-0" aria-hidden="true" />
      <ChallengeDockBarMessage :progress="session.progress" />
      <!-- the open sheet has its own, and a view keeps to one filled primary button -->
      <Button
        v-if="progress.taskToMarkDone() && !dock.expanded"
        :label="t('challengeMode.dock.markDone')"
        icon="pi pi-check"
        size="small"
        class="hidden shrink-0 sm:inline-flex"
        data-testid="challenge-dock-bar-mark-done"
        @click="session.markDone(progress.taskToMarkDone()!.id)"
      />
      <Button
        :icon="dock.expanded ? 'pi pi-chevron-down' : 'pi pi-chevron-up'"
        :aria-label="toggleLabel"
        v-tooltip.top="toggleLabel"
        :aria-expanded="dock.expanded"
        aria-controls="challenge-dock-sheet"
        severity="secondary"
        text
        class="shrink-0"
        data-testid="challenge-dock-toggle"
        @click="dock.setExpanded(!dock.expanded)"
      />
    </div>
    <div class="sr-only" aria-live="polite" data-testid="challenge-dock-announcement">
      {{ announcement }}
    </div>
  </div>
</template>
