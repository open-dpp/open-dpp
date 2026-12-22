<script setup lang="ts">
// The finished Tasks stay visible with their outcome; later Tasks are only counted.
import type { ChallengeProgressDto } from "@open-dpp/dto";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useChallengeLanguage } from "../../../composables/challenge-language.ts";
import { makeChallengeProgress, type TaskOutcome } from "../../../lib/challenge-progress.ts";

const props = defineProps<{ progress: ChallengeProgressDto }>();

const OUTCOMES: Record<TaskOutcome["kind"], string> = {
  done: "challengeMode.dock.done",
  "already-done": "challengeMode.dock.alreadyDone",
  "given-up": "challengeMode.dock.givenUp",
};

const { t } = useI18n();
const language = useChallengeLanguage();
const progress = computed(() => makeChallengeProgress(props.progress));

function outcomeText({ kind, score }: TaskOutcome): string {
  const outcome = t(OUTCOMES[kind]);
  return score === null ? outcome : `${outcome} · ${t("challengeMode.dock.ease", { score })}`;
}

const finished = computed(() =>
  progress.value.finishedTasks().map((task) => {
    const outcome = progress.value.outcomeOf(task)!;
    return {
      id: task.id,
      goal: progress.value.goalIn(task, language.value),
      done: outcome.kind !== "given-up",
      outcome: outcomeText(outcome),
    };
  }),
);
const hiddenCount = computed(() => progress.value.hiddenTaskCount());
</script>

<template>
  <ol v-if="finished.length > 0" class="flex flex-col">
    <li
      v-for="task in finished"
      :key="task.id"
      class="border-rule flex gap-2 border-b py-2 text-sm last:border-b-0"
      data-testid="challenge-dock-finished-task"
    >
      <i
        :class="
          task.done ? 'pi pi-check-circle text-status-success' : 'pi pi-minus-circle text-ink-muted'
        "
        class="mt-1 text-sm"
        aria-hidden="true"
      />
      <div class="flex min-w-0 flex-col">
        <span class="text-ink-muted">{{ task.goal }}</span>
        <span class="text-ink-muted text-xs font-semibold">{{ task.outcome }}</span>
      </div>
    </li>
  </ol>
  <p v-if="hiddenCount > 0" class="text-ink-muted text-xs">
    {{ t("challengeMode.dock.moreTasks", hiddenCount) }}
  </p>
</template>
