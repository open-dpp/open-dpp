<script setup lang="ts">
// PROTOTYPE (wayfinder #1428), variant B "Dossier page": the start page picks the passport frame
// (gray wash, translucent bar with the logo and the language switch, a centred column) and lays
// itself out as Dossier Sections. The consent text becomes definition-list rows.
import { computed } from "vue";
import BrandingLogo from "../../../components/media/BrandingLogo.vue";
import StartBusy from "./StartBusy.vue";
import StartCodeField from "./StartCodeField.vue";
import StartConsentCheckbox from "./StartConsentCheckbox.vue";
import StartLanguageToggle from "./StartLanguageToggle.vue";
import StartNameField from "./StartNameField.vue";
import StartWarnings from "./StartWarnings.vue";
import { PROTOTYPE_PRIVACY_NOTICE_URL } from "./start-prototype-texts.ts";
import { useStartPrototype } from "./start-prototype-state.ts";

const page = useStartPrototype();

const aboutRows = computed(() => [
  { term: page.t("aboutWhere"), value: page.whereYouStart.value },
  { term: page.t("aboutTasks"), value: page.t("tasksWhere") },
  { term: page.t("aboutEnd"), value: page.t("ends") },
]);
const consentRows = computed(() => [
  { term: page.t("consentRecordedLabel"), value: page.t("consentRecorded") },
  { term: page.t("consentHiddenLabel"), value: page.t("consentHidden") },
  { term: page.t("consentDeletedLabel"), value: page.t("consentDeleted") },
  { term: page.t("consentWithdrawLabel"), value: page.t("consentWithdraw") },
]);
</script>

<template>
  <div class="flex min-h-full flex-1 flex-col bg-gray-50/50">
    <div
      class="border-rule sticky top-0 z-10 flex items-center justify-between border-b bg-white/80 px-6 py-3 backdrop-blur-md"
    >
      <BrandingLogo :center="false" />
      <StartLanguageToggle />
    </div>

    <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <template v-if="page.unavailableReason.value">
        <section class="border-rule bg-surface rounded-xl border p-6 shadow-sm">
          <div class="border-primary-500 border-l-3 pl-4">
            <h1 class="text-ink text-lg font-semibold">
              {{
                page.unavailableReason.value === "unknown"
                  ? page.t("unknownTitle")
                  : page.t("unavailableTitle")
              }}
            </h1>
            <p class="text-ink-muted mt-1 text-sm">{{ page.t("unavailableLine") }}</p>
          </div>
          <dl class="mt-6 grid grid-cols-1">
            <div class="border-rule grid gap-x-4 border-t py-4 sm:grid-cols-3">
              <dt class="text-ink-muted text-sm">{{ page.t("forInterviewer") }}</dt>
              <dd class="text-ink text-sm font-medium sm:col-span-2">
                {{ page.reasonText.value }}
              </dd>
            </div>
          </dl>
        </section>
      </template>

      <template v-else>
        <header>
          <p class="text-ink-muted text-xs font-semibold tracking-[0.08em] uppercase">
            {{ page.t("kicker") }}
          </p>
          <h1 class="text-ink mt-1 text-2xl font-semibold tracking-tight">
            {{ page.title.value }}
          </h1>
          <p class="text-ink-muted mt-2 max-w-2xl text-sm">{{ page.t("lead") }}</p>
        </header>

        <section class="border-rule bg-surface rounded-xl border p-6 shadow-sm">
          <div class="border-primary-500 border-l-3 pl-4">
            <h2 class="text-ink text-lg font-semibold">{{ page.t("aboutTitle") }}</h2>
          </div>
          <dl class="mt-4 grid grid-cols-1">
            <div
              v-for="row in aboutRows"
              :key="row.term"
              class="border-rule grid gap-x-4 border-t py-4 first:border-t-0 sm:grid-cols-3"
            >
              <dt class="text-ink-muted text-sm">{{ row.term }}</dt>
              <dd class="text-ink text-sm font-medium sm:col-span-2">{{ row.value }}</dd>
            </div>
          </dl>
        </section>

        <form class="flex flex-col gap-6" novalidate @submit.prevent="page.start()">
          <section class="border-rule bg-surface rounded-xl border p-6 shadow-sm">
            <div class="border-primary-500 border-l-3 pl-4">
              <h2 class="text-ink text-lg font-semibold">{{ page.t("detailsTitle") }}</h2>
            </div>
            <div class="mt-6 flex flex-col gap-6">
              <StartWarnings />
              <div class="grid gap-6 sm:grid-cols-2">
                <StartNameField />
                <StartCodeField />
              </div>
            </div>
          </section>

          <section class="border-rule bg-surface rounded-xl border p-6 shadow-sm">
            <div class="border-primary-500 border-l-3 pl-4">
              <h2 class="text-ink text-lg font-semibold">{{ page.t("consentTitle") }}</h2>
              <p class="text-ink-muted mt-1 text-sm">{{ page.t("consentIntro") }}</p>
            </div>
            <dl class="mt-4 grid grid-cols-1" data-prototype-part="consent">
              <div
                v-for="row in consentRows"
                :key="row.term"
                class="border-rule grid gap-x-4 border-t py-4 first:border-t-0 sm:grid-cols-3"
              >
                <dt class="text-ink-muted text-sm">{{ row.term }}</dt>
                <dd class="text-ink text-sm sm:col-span-2">{{ row.value }}</dd>
              </div>
            </dl>
            <a
              :href="PROTOTYPE_PRIVACY_NOTICE_URL"
              target="_blank"
              rel="noopener noreferrer"
              class="text-primary-600 text-sm font-medium underline-offset-2 hover:underline"
              >{{ page.t("consentNoticeLink") }}</a
            >
            <div class="border-rule mt-6 flex flex-col gap-6 border-t pt-6">
              <StartConsentCheckbox />
              <Message v-if="page.bannerError.value" severity="error">
                {{ page.bannerError.value }}
              </Message>
              <StartBusy v-if="page.phase.value === 'busy'" />
              <div v-else class="flex justify-end">
                <Button
                  type="submit"
                  :label="page.bannerError.value ? page.t('tryAgain') : page.t('start')"
                />
              </div>
            </div>
          </section>
        </form>
      </template>
    </div>
  </div>
</template>
