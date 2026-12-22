<script lang="ts" setup>
import type { AccessCodeChallengeSessionDto } from "@open-dpp/dto";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useChallengeSessionTaskTexts } from "../../../composables/challenge-session-task-texts.ts";
import { makeListedChallengeSession } from "../../../lib/listed-challenge-session.ts";
import { formatElapsed } from "../../../lib/replay-format.ts";
import { CHALLENGE_SESSION_TASK_STATUS_LOOKS } from "./session-task-status.ts";

const {
  session,
  currentNumber = null,
  seekable = false,
  dense = false,
} = defineProps<{
  session: AccessCodeChallengeSessionDto;
  /** The Task under the playhead, highlighted. */
  currentNumber?: number | null;
  /** A click on a reached Task jumps to where it came up. */
  seekable?: boolean;
  dense?: boolean;
}>();
const emit = defineEmits<{ select: [number: number] }>();
const { t, locale } = useI18n();
const { statusText } = useChallengeSessionTaskTexts();

const items = computed(() => {
  const listed = makeListedChallengeSession(session);
  const startMs = Date.parse(session.startedAt);
  return session.tasks.map((task, index) => {
    const status = listed.statusOf(task);
    const endedAfter = task.endedAt ? formatElapsed(Date.parse(task.endedAt) - startMs) : null;
    return {
      number: index + 1,
      task,
      look: CHALLENGE_SESSION_TASK_STATUS_LOOKS[status],
      outcome: [statusText(status), endedAfter].filter(Boolean).join(" · "),
      goal: listed.goalIn(task, locale.value),
      reached: task.cameUpAt !== null,
      sentRating: task.rating?.outcome === "sent" ? task.rating : null,
      ratingSkipped: task.rating?.outcome === "skipped",
    };
  });
});
</script>

<template>
  <ol class="flex flex-col" :class="dense ? 'gap-1' : 'gap-2'" data-testid="session-outcomes">
    <li
      v-for="item in items"
      :key="item.task.id"
      class="rounded-md border"
      :class="item.number === currentNumber ? 'border-ink bg-surface-recessed' : 'border-rule'"
      :aria-current="item.number === currentNumber ? 'step' : undefined"
      data-testid="session-outcome"
    >
      <component
        :is="seekable && item.reached ? 'button' : 'div'"
        :type="seekable && item.reached ? 'button' : undefined"
        class="flex w-full items-start gap-2 px-3 text-left text-sm"
        :class="[
          dense ? 'py-1.5' : 'py-2.5',
          seekable && item.reached ? 'hover:bg-surface-recessed cursor-pointer' : '',
        ]"
        @click="seekable && item.reached && emit('select', item.number)"
      >
        <i :class="[item.look.icon, item.look.tone]" class="mt-1" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3">
            <span class="font-semibold">
              {{ t("challengeMode.admin.tasks.task", { n: item.number }) }}
            </span>
            <span class="text-ink-muted text-xs tabular-nums">{{ item.outcome }}</span>
          </div>
          <p class="text-ink-muted" :class="dense ? 'truncate' : ''">{{ item.goal }}</p>
          <p
            v-if="item.sentRating?.score || item.ratingSkipped"
            class="text-ink-muted mt-1 text-xs"
          >
            <span v-if="item.sentRating?.score" class="inline-flex items-center gap-1">
              <span aria-hidden="true">
                <i
                  v-for="star in 5"
                  :key="star"
                  :class="star <= (item.sentRating?.score ?? 0) ? 'pi pi-star-fill' : 'pi pi-star'"
                  class="text-xs"
                />
              </span>
              {{ t("challengeMode.admin.tasks.ease", { s: item.sentRating.score }) }}
            </span>
            <span v-else>{{ t("challengeMode.admin.tasks.ratingSkipped") }}</span>
          </p>
          <blockquote
            v-if="item.sentRating?.comment"
            class="border-rule text-ink mt-1 border-l-2 pl-2 italic"
          >
            {{ item.sentRating.comment }}
          </blockquote>
        </div>
      </component>
    </li>
  </ol>
</template>
