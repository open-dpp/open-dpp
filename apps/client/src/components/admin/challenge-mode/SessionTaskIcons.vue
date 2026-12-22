<script lang="ts" setup>
import type { AccessCodeChallengeSessionDto } from "@open-dpp/dto";
import { computed } from "vue";
import { useChallengeSessionTaskTexts } from "../../../composables/challenge-session-task-texts.ts";
import { makeListedChallengeSession } from "../../../lib/listed-challenge-session.ts";
import { CHALLENGE_SESSION_TASK_STATUS_LOOKS } from "./session-task-status.ts";

const { session } = defineProps<{ session: AccessCodeChallengeSessionDto }>();
const { labelOf, tooltipOf } = useChallengeSessionTaskTexts();

const icons = computed(() => {
  const listed = makeListedChallengeSession(session);
  return session.tasks.map((task, index) => {
    const status = listed.statusOf(task);
    return {
      id: task.id,
      look: CHALLENGE_SESSION_TASK_STATUS_LOOKS[status],
      label: labelOf(index + 1, status),
      tooltip: tooltipOf(session, task, index + 1),
    };
  });
});
</script>

<template>
  <span class="inline-flex items-center gap-1">
    <i
      v-for="icon in icons"
      :key="icon.id"
      v-tooltip.top="icon.tooltip"
      :class="[icon.look.icon, icon.look.tone]"
      class="text-sm"
      role="img"
      tabindex="0"
      :aria-label="icon.label"
      data-testid="session-task-icon"
    />
  </span>
</template>
