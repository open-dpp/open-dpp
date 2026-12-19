<script lang="ts" setup>
import type { ChallengeSummaryDto, IssuedAccessCodeDto } from "@open-dpp/dto";
import dayjs from "dayjs";
import localizedFormat from "dayjs/plugin/localizedFormat";
import { Button, Dialog } from "primevue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useCopyToClipboard } from "../../../composables/copy-to-clipboard.ts";
import { makeChallenge } from "../../../lib/challenge.ts";

dayjs.extend(localizedFormat);

/**
 * The only place a code can be read: it lives in the page's memory until the dialog closes, and the
 * backend never answers with it again.
 */
const { issued, challenge } = defineProps<{
  issued: IssuedAccessCodeDto | null;
  challenge: ChallengeSummaryDto | undefined;
}>();
const emit = defineEmits<{ close: [] }>();

const { t, locale } = useI18n();
const { copyToClipboard } = useCopyToClipboard();

const visible = computed({
  get: () => issued !== null,
  set: (open: boolean) => {
    if (!open) emit("close");
  },
});

const link = computed(() =>
  challenge ? makeChallenge(challenge).linkOn(window.location.origin) : "",
);

const hint = computed(() =>
  issued
    ? t("challengeMode.admin.issued.hint", {
        challenge: challenge ? makeChallenge(challenge).titleIn(locale.value) : issued.challengeId,
        date: dayjs(issued.expiresAt).format("L"),
      })
    : "",
);
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="t('challengeMode.admin.issued.title')"
    :draggable="false"
    class="w-11/12 md:w-[32rem]"
  >
    <div v-if="issued" class="flex flex-col gap-4">
      <div class="flex items-center gap-2">
        <span class="font-mono text-3xl font-semibold tracking-widest" data-testid="issued-code">
          {{ issued.code }}
        </span>
        <Button
          icon="pi pi-copy"
          severity="secondary"
          text
          :aria-label="t('challengeMode.admin.issued.copyCode')"
          :title="t('challengeMode.admin.issued.copyCode')"
          data-testid="copy-issued-code"
          @click="copyToClipboard(issued.code)"
        />
      </div>
      <p class="text-sm text-gray-600">{{ hint }}</p>
      <div class="flex items-center gap-2 text-sm">
        <span class="font-mono break-all text-gray-600">{{ link }}</span>
        <Button
          icon="pi pi-copy"
          severity="secondary"
          size="small"
          text
          :aria-label="t('challengeMode.admin.copyLink')"
          :title="t('challengeMode.admin.copyLink')"
          data-testid="copy-issued-link"
          @click="copyToClipboard(link)"
        />
      </div>
    </div>
    <template #footer>
      <Button
        :label="t('challengeMode.admin.issued.done')"
        data-testid="close-issued-code"
        @click="emit('close')"
      />
    </template>
  </Dialog>
</template>
