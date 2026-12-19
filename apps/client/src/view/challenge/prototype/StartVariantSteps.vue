<script setup lang="ts">
// PROTOTYPE (wayfinder #1428), variant C "Two steps": the card of A split in two. Step 1 holds who
// you are (name, Access Code), step 2 the recording alone, with the start beside the consent. A
// wrong code sends the Participant back to step 1, where the code field shows the error.
import { ref, watch } from "vue";
import BrandingLogo from "../../../components/media/BrandingLogo.vue";
import StartBusy from "./StartBusy.vue";
import StartCodeField from "./StartCodeField.vue";
import StartConsentCheckbox from "./StartConsentCheckbox.vue";
import StartConsentText from "./StartConsentText.vue";
import StartLanguageToggle from "./StartLanguageToggle.vue";
import StartNameField from "./StartNameField.vue";
import StartWarnings from "./StartWarnings.vue";
import { useStartPrototype } from "./start-prototype-state.ts";

const page = useStartPrototype();
const step = ref<1 | 2>(1);

watch(
  [page.serverError, page.phase, page.scenario],
  ([error, phase]) => {
    if (error === "invalidCode") step.value = 1;
    else if (error || phase === "busy") step.value = 2;
  },
  { immediate: true },
);
watch(page.scenario, (scenario) => {
  if (scenario === "ready" || scenario.startsWith("signed-in") || scenario === "running") {
    step.value = 1;
  }
});

function next() {
  if (page.detailsValid()) step.value = 2;
}
</script>

<template>
  <div class="flex min-h-full flex-1 flex-col justify-center py-12 sm:px-6 lg:px-8">
    <div class="sm:mx-auto sm:w-full sm:max-w-lg">
      <div class="mb-3 flex justify-end px-4 sm:px-0">
        <StartLanguageToggle />
      </div>
      <Card class="p-3">
        <template #header>
          <BrandingLogo />
        </template>
        <template #content>
          <div v-if="page.unavailableReason.value" class="flex flex-col gap-4 text-center">
            <h1 class="text-ink text-xl font-semibold tracking-tight">
              {{
                page.unavailableReason.value === "unknown"
                  ? page.t("unknownTitle")
                  : page.t("unavailableTitle")
              }}
            </h1>
            <p class="text-ink-muted text-sm">{{ page.t("unavailableLine") }}</p>
            <div class="border-rule bg-surface-recessed rounded-md border px-4 py-3 text-left">
              <p class="text-ink-muted text-xs font-semibold">{{ page.t("forInterviewer") }}</p>
              <p class="text-ink mt-1 text-sm">{{ page.reasonText.value }}</p>
            </div>
          </div>

          <div v-else class="flex flex-col gap-6">
            <div class="flex flex-col gap-2">
              <p class="text-ink-muted text-xs font-semibold">
                {{ page.t("stepOf", { n: step }) }}
                <template v-if="step === 1"> · {{ page.t("detailsTitle") }}</template>
              </p>
              <div class="grid grid-cols-2 gap-1" aria-hidden="true">
                <span class="bg-primary-500 h-1 rounded-full" />
                <span class="h-1 rounded-full" :class="step === 2 ? 'bg-primary-500' : 'bg-rule'" />
              </div>
            </div>

            <form v-if="step === 1" class="flex flex-col gap-6" novalidate @submit.prevent="next()">
              <header>
                <p class="text-ink-muted text-xs font-semibold tracking-[0.08em] uppercase">
                  {{ page.t("kicker") }}
                </p>
                <h1 class="text-ink mt-1 text-xl font-semibold tracking-tight">
                  {{ page.title.value }}
                </h1>
                <p class="text-ink-muted mt-3 text-sm">{{ page.t("lead") }}</p>
                <p class="text-ink-muted mt-2 text-sm">
                  {{ page.whereYouStart.value }} {{ page.t("tasksWhere") }}
                </p>
              </header>
              <StartWarnings />
              <StartNameField />
              <StartCodeField />
              <Button type="submit" class="w-full" :label="page.t('continue')" />
            </form>

            <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="page.start()">
              <StartConsentText :heading-level="2" />
              <StartConsentCheckbox />
              <Message v-if="page.bannerError.value" severity="error">
                {{ page.bannerError.value }}
              </Message>
              <StartBusy v-if="page.phase.value === 'busy'" />
              <div v-else class="flex items-center justify-between gap-3">
                <Button severity="secondary" :label="page.t('back')" @click="step = 1" />
                <Button
                  type="submit"
                  :label="page.bannerError.value ? page.t('tryAgain') : page.t('start')"
                />
              </div>
            </form>
          </div>
        </template>
      </Card>
    </div>
  </div>
</template>
