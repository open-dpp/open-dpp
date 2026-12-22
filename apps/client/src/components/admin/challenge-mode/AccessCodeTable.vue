<script lang="ts" setup>
import type { AccessCodeDto, ChallengeSummaryDto } from "@open-dpp/dto";
import dayjs from "dayjs";
import localizedFormat from "dayjs/plugin/localizedFormat";
import { Button, Column, DataTable, Tag } from "primevue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { type AccessCodeListState, makeAccessCode } from "../../../lib/access-code.ts";
import { makeChallenge } from "../../../lib/challenge.ts";
import { replayLocationOf } from "../../../composables/watched-replay.ts";
import { makeListedChallengeSession } from "../../../lib/listed-challenge-session.ts";
import { formatDateTime } from "../../../lib/replay-format.ts";
import ChallengeSessionDetails from "./ChallengeSessionDetails.vue";
import SessionTaskIcons from "./SessionTaskIcons.vue";

dayjs.extend(localizedFormat);

const { accessCodes, challenges, loading } = defineProps<{
  /** Newest first, as the backend lists them. */
  accessCodes: AccessCodeDto[];
  challenges: ChallengeSummaryDto[];
  loading: boolean;
}>();
const emit = defineEmits<{
  delete: [accessCode: AccessCodeDto];
  deleteReplay: [accessCode: AccessCodeDto];
}>();

const { t, locale } = useI18n();

function formatDay(value: string): string {
  return dayjs(value).format("L");
}

const STATES = {
  unused: { labelKey: "challengeMode.admin.states.unused", severity: "info" },
  running: { labelKey: "challengeMode.admin.states.running", severity: "warn" },
  used: { labelKey: "challengeMode.admin.states.used", severity: "success" },
  "used-withdrawn": { labelKey: "challengeMode.admin.states.usedWithdrawn", severity: "secondary" },
  "used-deleted": { labelKey: "challengeMode.admin.states.usedDeleted", severity: "secondary" },
  expired: { labelKey: "challengeMode.admin.states.expired", severity: "secondary" },
} as const satisfies Record<AccessCodeListState, { labelKey: string; severity: string }>;

/** Rows whose Challenge Session is unfolded, by Access Code id. */
const unfolded = ref<Record<string, boolean>>({});

function toggle(id: string) {
  const { [id]: open, ...others } = unfolded.value;
  unfolded.value = open ? others : { ...others, [id]: true };
}

const rows = computed(() =>
  accessCodes.map((dto) => {
    const accessCode = makeAccessCode(dto);
    const challenge = challenges.find((candidate) => candidate.id === dto.challengeId);
    const listState = accessCode.listState();
    const state = STATES[listState];
    const session = accessCode.shownSession();
    return {
      dto,
      code: accessCode.maskedCode(),
      deletable: accessCode.isDeletable(),
      challenge: challenge ? makeChallenge(challenge).titleIn(locale.value) : dto.challengeId,
      issued: `${dto.issuedByName ?? "–"} · ${formatDay(dto.issuedAt)}`,
      state: {
        label: t(state.labelKey, { date: formatDay(dto.expiresAt) }),
        severity: state.severity,
        tooltip:
          listState === "running" && session
            ? t("challengeMode.admin.runningSince", {
                time: formatDateTime(locale.value, new Date(session.startedAt)),
              })
            : undefined,
      },
      session,
      watchable: session ? makeListedChallengeSession(session).canBeWatched() : false,
    };
  }),
);

/** A row unfolds only while it has a session to show: a deleted Replay folds its row. */
const expandedRows = computed(() =>
  Object.fromEntries(
    rows.value.flatMap((row) =>
      row.session && unfolded.value[row.dto.id] ? [[row.dto.id, true]] : [],
    ),
  ),
);
</script>

<template>
  <DataTable
    :expanded-rows="expandedRows"
    :value="rows"
    :loading="loading"
    data-key="dto.id"
    :pt="{ bodyRow: { 'data-testid': 'access-code-row' } }"
    table-style="min-width: 56rem"
  >
    <template #empty>
      <p class="text-ink-muted text-sm" data-testid="access-codes-empty">
        {{ t("challengeMode.admin.empty") }}
      </p>
    </template>
    <Column style="width: 3rem">
      <template #body="{ data }">
        <Button
          v-if="data.session"
          v-tooltip.top="t('challengeMode.admin.session.details')"
          :icon="expandedRows[data.dto.id] ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
          severity="secondary"
          size="small"
          text
          rounded
          :aria-label="t('challengeMode.admin.session.details')"
          :aria-expanded="Boolean(expandedRows[data.dto.id])"
          data-testid="toggle-session"
          @click="toggle(data.dto.id)"
        />
      </template>
    </Column>
    <Column :header="t('challengeMode.admin.columns.code')">
      <template #body="{ data }">
        <span class="font-mono whitespace-nowrap">{{ data.code }}</span>
      </template>
    </Column>
    <Column field="challenge" :header="t('challengeMode.admin.columns.challenge')" />
    <Column field="issued" :header="t('challengeMode.admin.columns.issuedBy')" />
    <Column :header="t('challengeMode.admin.columns.state')">
      <template #body="{ data }">
        <Tag
          v-tooltip.top="data.state.tooltip"
          class="whitespace-nowrap"
          :value="data.state.label"
          :severity="data.state.severity"
          :tabindex="data.state.tooltip ? 0 : undefined"
          rounded
        />
      </template>
    </Column>
    <Column :header="t('challengeMode.admin.columns.participant')">
      <template #body="{ data }">
        <span data-replay-mask>{{ data.session?.participantName ?? "" }}</span>
      </template>
    </Column>
    <Column :header="t('challengeMode.admin.columns.tasks')">
      <template #body="{ data }">
        <SessionTaskIcons v-if="data.session" :session="data.session" />
      </template>
    </Column>
    <Column style="width: 8rem">
      <template #body="{ data }">
        <div class="flex items-center justify-end gap-1">
          <Button
            v-if="data.watchable"
            as="router-link"
            :to="replayLocationOf(data.session.id)"
            :label="t('challengeMode.admin.watch')"
            icon="pi pi-play"
            size="small"
            text
            data-testid="watch-replay"
          />
          <Button
            v-if="data.deletable"
            icon="pi pi-trash"
            severity="danger"
            size="small"
            text
            :aria-label="t('challengeMode.admin.delete.action')"
            :title="t('challengeMode.admin.delete.action')"
            data-testid="delete-access-code"
            @click="emit('delete', data.dto)"
          />
        </div>
      </template>
    </Column>
    <template #expansion="{ data }">
      <ChallengeSessionDetails
        v-if="data.session"
        :session="data.session"
        @delete-replay="emit('deleteReplay', data.dto)"
      />
    </template>
  </DataTable>
</template>
