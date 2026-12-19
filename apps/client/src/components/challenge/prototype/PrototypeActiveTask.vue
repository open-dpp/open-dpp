<script setup lang="ts">
// PROTOTYPE (wayfinder #1420). The active Task: goal, how it completes, done and give-up actions.
import Button from "primevue/button";
import { ref } from "vue";
import { usePrototypeChallenge } from "./prototype-challenge-state.ts";

const { showHint = true, showGoal = true } = defineProps<{
  showHint?: boolean;
  showGoal?: boolean;
}>();

const { activeTask, label, text, markDone, giveUp } = usePrototypeChallenge();
const confirming = ref(false);

function confirmGiveUp() {
  confirming.value = false;
  giveUp();
}
</script>

<template>
  <div v-if="activeTask" class="flex flex-col gap-3">
    <p v-if="showGoal" class="text-ink text-sm font-semibold">{{ text(activeTask.goal) }}</p>
    <p v-if="showHint" class="text-ink-muted text-xs">
      {{
        activeTask.completedBy === "participant"
          ? label("completesByParticipant")
          : label("completesItself")
      }}
    </p>
    <div
      v-if="confirming"
      class="bg-surface-recessed flex flex-col gap-2 rounded-md px-3 py-2"
      role="group"
    >
      <p class="text-ink text-sm">{{ label("giveUpQuestion") }}</p>
      <div class="flex justify-end gap-2">
        <Button
          :label="label('keepTrying')"
          severity="secondary"
          size="small"
          @click="confirming = false"
        />
        <Button
          :label="label('giveUpConfirm')"
          severity="danger"
          text
          size="small"
          @click="confirmGiveUp"
        />
      </div>
    </div>
    <div v-else class="flex flex-wrap items-center justify-end gap-2">
      <Button
        :label="label('giveUp')"
        severity="secondary"
        text
        size="small"
        @click="confirming = true"
      />
      <Button
        v-if="activeTask.completedBy === 'participant'"
        :label="label('markDone')"
        icon="pi pi-check"
        size="small"
        @click="markDone"
      />
    </div>
  </div>
</template>
