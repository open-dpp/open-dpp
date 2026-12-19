<script lang="ts" setup>
import type { ChallengeSummaryDto } from "@open-dpp/dto";
import { Button } from "primevue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useCopyToClipboard } from "../../../composables/copy-to-clipboard.ts";
import { makeChallenge } from "../../../lib/challenge.ts";

const { challenges, canIssue, issuingChallengeId } = defineProps<{
  challenges: ChallengeSummaryDto[];
  /** Codes can be issued only while Challenge Mode is on. */
  canIssue: boolean;
  /** The Challenge a code is being issued for. */
  issuingChallengeId: string | null;
}>();
const emit = defineEmits<{ issue: [challengeId: string] }>();

const { t, locale } = useI18n();
const { copyToClipboard } = useCopyToClipboard();

const links = computed(() =>
  challenges.map((dto) => {
    const challenge = makeChallenge(dto);
    return {
      id: dto.id,
      title: challenge.titleIn(locale.value),
      link: challenge.linkOn(window.location.origin),
    };
  }),
);
</script>

<template>
  <section
    class="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
    data-testid="challenge-links"
  >
    <h2 class="text-xs font-semibold text-gray-500">
      {{ t("challengeMode.admin.challengeLinks") }}
    </h2>
    <ul class="flex flex-col gap-2">
      <li
        v-for="challenge in links"
        :key="challenge.id"
        class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
        :data-testid="`challenge-link-${challenge.id}`"
      >
        <span class="font-medium">{{ challenge.title }}</span>
        <span class="font-mono text-gray-600">{{ challenge.link }}</span>
        <Button
          icon="pi pi-copy"
          severity="secondary"
          size="small"
          text
          :aria-label="t('challengeMode.admin.copyLink')"
          :title="t('challengeMode.admin.copyLink')"
          data-testid="copy-challenge-link"
          @click="copyToClipboard(challenge.link)"
        />
        <Button
          class="ml-auto"
          :label="t('challengeMode.admin.issueCode')"
          :icon="issuingChallengeId === challenge.id ? 'pi pi-spin pi-spinner' : 'pi pi-plus'"
          size="small"
          :disabled="!canIssue || issuingChallengeId !== null"
          :aria-busy="issuingChallengeId === challenge.id"
          data-testid="issue-access-code"
          @click="emit('issue', challenge.id)"
        />
      </li>
    </ul>
  </section>
</template>
