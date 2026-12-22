<script lang="ts" setup>
import type { AccessCodeChallengeSessionDto } from "@open-dpp/dto";
import { Button } from "primevue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { makeListedChallengeSession } from "../../../lib/listed-challenge-session.ts";
import { formatDate, formatDateTime, formatElapsed } from "../../../lib/replay-format.ts";
import SessionOutcomeList from "./SessionOutcomeList.vue";

const { session } = defineProps<{ session: AccessCodeChallengeSessionDto }>();
const emit = defineEmits<{ deleteReplay: [] }>();
const { t, locale } = useI18n();

const listed = computed(() => makeListedChallengeSession(session));
const started = computed(() => formatDateTime(locale.value, new Date(session.startedAt)));
const duration = computed(() => {
  const ms = listed.value.durationMs();
  return ms === null ? null : formatElapsed(ms);
});
const deletionDate = computed(() => formatDate(locale.value, new Date(session.deletionDate)));
</script>

<template>
  <div class="flex flex-wrap gap-6 px-2 py-3" data-testid="session-details">
    <div class="flex flex-col items-start gap-2 text-sm">
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt class="text-ink-muted">{{ t("challengeMode.admin.session.started") }}</dt>
        <dd class="tabular-nums">{{ started }}</dd>
        <template v-if="duration">
          <dt class="text-ink-muted">{{ t("challengeMode.admin.session.duration") }}</dt>
          <dd class="tabular-nums">{{ duration }}</dd>
        </template>
      </dl>
      <p class="text-ink-muted">
        {{ t("challengeMode.admin.session.deletedOn", { date: deletionDate }) }}
      </p>
      <Button
        v-if="listed.canBeDeleted()"
        :label="t('challengeMode.admin.deleteReplay.action')"
        icon="pi pi-trash"
        severity="danger"
        outlined
        size="small"
        data-testid="delete-replay"
        @click="emit('deleteReplay')"
      />
    </div>
    <SessionOutcomeList class="min-w-72 flex-1" :session="session" dense />
  </div>
</template>
