<script setup lang="ts">
// PROTOTYPE (wayfinder #1428), variant A "Sign-in card": the sign-in page's sibling. One card in
// the anonymous frame, everything on it at once; the consent text sits in a recessed inset.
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

          <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="page.start()">
            <header class="text-center">
              <p class="text-ink-muted text-xs font-semibold tracking-[0.08em] uppercase">
                {{ page.t("kicker") }}
              </p>
              <h1 class="text-ink mt-1 text-xl font-semibold tracking-tight">
                {{ page.title.value }}
              </h1>
              <p class="text-ink-muted mt-3 text-sm">{{ page.t("lead") }}</p>
              <p class="text-ink-muted mt-2 text-sm">
                {{ page.whereYouStart.value }} {{ page.t("tasksWhere") }} {{ page.t("ends") }}
              </p>
            </header>

            <StartWarnings />

            <StartNameField />
            <StartCodeField />

            <section class="border-rule bg-surface-recessed rounded-md border px-4 py-3">
              <StartConsentText />
            </section>
            <StartConsentCheckbox />

            <Message v-if="page.bannerError.value" severity="error">
              {{ page.bannerError.value }}
            </Message>

            <StartBusy v-if="page.phase.value === 'busy'" />
            <Button
              v-else
              type="submit"
              class="w-full"
              :label="page.bannerError.value ? page.t('tryAgain') : page.t('start')"
            />
          </form>
        </template>
      </Card>
    </div>
  </div>
</template>
