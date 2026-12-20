<script lang="ts" setup>
import type { AccessCodeDto, ChallengeSummaryDto } from "@open-dpp/dto";
import dayjs from "dayjs";
import localizedFormat from "dayjs/plugin/localizedFormat";
import { Button, Column, DataTable, Tag } from "primevue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { type AccessCodeListState, makeAccessCode } from "../../../lib/access-code.ts";
import { makeChallenge } from "../../../lib/challenge.ts";

dayjs.extend(localizedFormat);

const { accessCodes, challenges, loading } = defineProps<{
  /** Newest first, as the backend lists them. */
  accessCodes: AccessCodeDto[];
  challenges: ChallengeSummaryDto[];
  loading: boolean;
}>();
const emit = defineEmits<{ delete: [accessCode: AccessCodeDto] }>();

const { t, locale } = useI18n();

function formatDate(value: string): string {
  return dayjs(value).format("L");
}

const STATES = {
  unused: { labelKey: "challengeMode.admin.states.unused", severity: "info" },
  used: { labelKey: "challengeMode.admin.states.used", severity: "success" },
  "used-withdrawn": { labelKey: "challengeMode.admin.states.usedWithdrawn", severity: "secondary" },
  "used-deleted": { labelKey: "challengeMode.admin.states.usedDeleted", severity: "secondary" },
  expired: { labelKey: "challengeMode.admin.states.expired", severity: "secondary" },
} as const satisfies Record<AccessCodeListState, { labelKey: string; severity: string }>;

const rows = computed(() =>
  accessCodes.map((dto) => {
    const accessCode = makeAccessCode(dto);
    const challenge = challenges.find((candidate) => candidate.id === dto.challengeId);
    const state = STATES[accessCode.listState()];
    return {
      dto,
      code: accessCode.maskedCode(),
      deletable: accessCode.isDeletable(),
      challenge: challenge ? makeChallenge(challenge).titleIn(locale.value) : dto.challengeId,
      issued: `${dto.issuedByName ?? "–"} · ${formatDate(dto.issuedAt)}`,
      state: {
        label: t(state.labelKey, { date: formatDate(dto.expiresAt) }),
        severity: state.severity,
      },
    };
  }),
);
</script>

<template>
  <DataTable
    :value="rows"
    :loading="loading"
    data-key="dto.id"
    :pt="{ bodyRow: { 'data-testid': 'access-code-row' } }"
    table-style="min-width: 40rem"
  >
    <template #empty>
      <p class="text-sm text-gray-500" data-testid="access-codes-empty">
        {{ t("challengeMode.admin.empty") }}
      </p>
    </template>
    <Column :header="t('challengeMode.admin.columns.code')">
      <template #body="{ data }">
        <span class="font-mono whitespace-nowrap">{{ data.code }}</span>
      </template>
    </Column>
    <Column field="challenge" :header="t('challengeMode.admin.columns.challenge')" />
    <Column :header="t('challengeMode.admin.columns.issuedBy')">
      <template #body="{ data }">
        <span class="whitespace-nowrap">{{ data.issued }}</span>
      </template>
    </Column>
    <Column :header="t('challengeMode.admin.columns.state')">
      <template #body="{ data }">
        <Tag
          class="whitespace-nowrap"
          :value="data.state.label"
          :severity="data.state.severity"
          rounded
        />
      </template>
    </Column>
    <Column style="width: 4rem">
      <template #body="{ data }">
        <div class="flex justify-end">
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
  </DataTable>
</template>
