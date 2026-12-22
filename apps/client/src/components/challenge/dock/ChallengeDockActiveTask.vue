<script setup lang="ts">
// The active Task: its goal, how it completes, "I've done this" and giving up, which asks once.
import type { VisibleTaskDto } from "@open-dpp/dto";
import Button from "primevue/button";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useChallengeSessionStore } from "../../../stores/challenge-session.ts";

const { task, goal } = defineProps<{ task: VisibleTaskDto; goal: string }>();

const { t } = useI18n();
const session = useChallengeSessionStore();
const confirming = ref(false);
/** The Participant says "I've done this"; any other Task is ticked off by itself. */
const marksDone = computed(() => task.completesBy === "participant");

async function giveUp() {
  confirming.value = false;
  await session.giveUp(task.id);
}
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="challenge-dock-active-task">
    <p class="text-ink text-sm font-semibold">{{ goal }}</p>
    <p class="text-ink-muted text-xs">
      {{
        marksDone
          ? t("challengeMode.dock.completesByParticipant")
          : t("challengeMode.dock.completesByCondition")
      }}
    </p>
    <!-- inline, as the prototype of wayfinder #1420 decided: it asks once, in place -->
    <div
      v-if="confirming"
      class="bg-surface-recessed flex flex-col gap-2 rounded-md px-3 py-2"
      role="group"
    >
      <p class="text-ink text-sm">{{ t("challengeMode.dock.giveUpQuestion") }}</p>
      <div class="flex justify-end gap-2">
        <Button
          :label="t('challengeMode.dock.keepTrying')"
          severity="secondary"
          size="small"
          @click="confirming = false"
        />
        <Button
          :label="t('challengeMode.dock.giveUpConfirm')"
          severity="danger"
          text
          size="small"
          @click="giveUp"
        />
      </div>
    </div>
    <div v-else class="flex flex-wrap items-center justify-end gap-2">
      <Button
        :label="t('challengeMode.dock.giveUp')"
        severity="secondary"
        text
        size="small"
        @click="confirming = true"
      />
      <Button
        v-if="marksDone"
        :label="t('challengeMode.dock.markDone')"
        icon="pi pi-check"
        size="small"
        @click="session.markDone(task.id)"
      />
    </div>
  </div>
</template>
