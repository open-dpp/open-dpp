<script lang="ts" setup>
import { storeToRefs } from "pinia";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useFirstPassportTour } from "../../composables/first-passport-tour.ts";
import { useFirstPassportTourStore } from "../../stores/first-passport-tour.ts";

const { t } = useI18n();
const { isOffered } = storeToRefs(useFirstPassportTourStore());
const { preparing, start, decline } = useFirstPassportTour();

const visible = computed(() => isOffered.value || preparing.value);
</script>

<template>
  <!-- closing the dialog with the X or Escape declines the tour as well -->
  <Dialog
    :visible="visible"
    modal
    :draggable="false"
    :header="t('tour.firstPassport.start.title')"
    class="w-full max-w-lg"
    data-testid="first-passport-tour-start"
    @update:visible="decline"
  >
    <p class="text-ink-muted">{{ t("tour.firstPassport.start.text") }}</p>
    <div class="mt-6 flex justify-end gap-2">
      <Button
        :label="t('tour.firstPassport.start.decline')"
        severity="secondary"
        data-testid="first-passport-tour-decline"
        @click="decline"
      />
      <!-- not `loading`, which would disable the button and drop the focus -->
      <Button
        :label="
          preparing
            ? t('tour.firstPassport.start.preparing')
            : t('tour.firstPassport.start.confirm')
        "
        :icon="preparing ? 'pi pi-spinner pi-spin' : undefined"
        :aria-busy="preparing"
        autofocus
        data-testid="first-passport-tour-confirm"
        @click="start"
      />
    </div>
  </Dialog>
</template>
