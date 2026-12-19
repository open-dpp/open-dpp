<script setup lang="ts">
import { Button, Card, Checkbox, InputText, Message } from "primevue";
import { type ComponentPublicInstance, nextTick, onMounted, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import ChallengeConsentText from "../../components/challenge/start/ChallengeConsentText.vue";
import ChallengeLanguageSwitch from "../../components/challenge/start/ChallengeLanguageSwitch.vue";
import ChallengeStartBusy from "../../components/challenge/start/ChallengeStartBusy.vue";
import ChallengeStartWarnings from "../../components/challenge/start/ChallengeStartWarnings.vue";
import ChallengeUnavailable from "../../components/challenge/start/ChallengeUnavailable.vue";
import BrandingLogo from "../../components/media/BrandingLogo.vue";
import { type StartFocus, useChallengeStart } from "../../composables/challenge-start.ts";

const props = defineProps<{ slug: string }>();
const { t } = useI18n();
const {
  answered,
  load,
  language,
  title,
  consentText,
  whereYouStart,
  busyHint,
  unavailable,
  warnings,
  hasRunningSession,
  name,
  code,
  consented,
  errors,
  failure,
  busy,
  focus,
  start,
} = useChallengeStart(props.slug);

onMounted(load);

const busyRegion = useTemplateRef<InstanceType<typeof ChallengeStartBusy>>("busyRegion");
const unavailableCard =
  useTemplateRef<InstanceType<typeof ChallengeUnavailable>>("unavailableCard");
const codeInput = useTemplateRef<ComponentPublicInstance>("codeInput");
const startButton = useTemplateRef<ComponentPublicInstance>("startButton");

const FOCUSABLE: Record<StartFocus, () => { focus: () => void } | null | undefined> = {
  wait: () => busyRegion.value,
  card: () => unavailableCard.value,
  code: () => codeInput.value?.$el as HTMLElement | undefined,
  retry: () => startButton.value?.$el as HTMLElement | undefined,
};

watch(focus, async (target) => {
  if (!target) return;
  await nextTick();
  FOCUSABLE[target]()?.focus();
});

// A character the code drops leaves the code unchanged, so the field would keep showing it.
async function typeCode(typed: string | undefined) {
  code.value = typed ?? "";
  await nextTick();
  const input = codeInput.value?.$el as HTMLInputElement | undefined;
  if (input && input.value !== code.value) input.value = code.value;
}
</script>

<template>
  <div class="flex min-h-full flex-1 flex-col justify-center py-12 sm:px-6 lg:px-8">
    <div class="sm:mx-auto sm:w-full sm:max-w-lg">
      <div class="mb-3 flex justify-end px-4 sm:px-0">
        <ChallengeLanguageSwitch v-model="language" :disabled="busy" />
      </div>
      <Card class="p-3">
        <template #header>
          <BrandingLogo />
        </template>
        <template #content>
          <template v-if="answered">
            <ChallengeUnavailable
              v-if="unavailable"
              ref="unavailableCard"
              :title="unavailable.title"
              :note="unavailable.note"
            />

            <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="start">
              <header class="text-center">
                <p class="text-ink-muted text-xs font-semibold tracking-[0.08em] uppercase">
                  {{ t("challengeMode.start.kicker") }}
                </p>
                <h1 class="text-ink mt-1 text-xl font-semibold tracking-tight">{{ title }}</h1>
                <p class="text-ink-muted mt-3 text-sm">{{ t("challengeMode.start.lead") }}</p>
                <p class="text-ink-muted mt-2 text-sm">
                  {{ whereYouStart }} {{ t("challengeMode.start.tasks") }}
                  {{ t("challengeMode.start.ends") }}
                </p>
              </header>

              <ChallengeStartWarnings
                v-if="warnings.length > 0"
                :warnings="warnings"
                :has-running-session="hasRunningSession"
              />

              <div class="flex flex-col gap-1.5">
                <label for="challenge-name" class="text-ink text-sm font-medium">
                  {{ t("challengeMode.start.name.label") }}
                </label>
                <!-- above the 60 characters allowed, so a longer name shows its error -->
                <InputText
                  id="challenge-name"
                  v-model="name"
                  autocomplete="off"
                  maxlength="80"
                  :disabled="busy"
                  :invalid="!!errors.name"
                  :aria-describedby="errors.name ? 'challenge-name-error' : 'challenge-name-hint'"
                  fluid
                />
                <Message
                  v-if="errors.name"
                  id="challenge-name-error"
                  size="small"
                  severity="error"
                  variant="simple"
                  data-testid="challenge-name-error"
                >
                  {{ errors.name }}
                </Message>
                <p v-else id="challenge-name-hint" class="text-ink-muted text-xs">
                  {{ t("challengeMode.start.name.hint") }}
                </p>
              </div>

              <div class="flex flex-col gap-1.5">
                <label for="challenge-code" class="text-ink text-sm font-medium">
                  {{ t("challengeMode.start.code.label") }}
                </label>
                <!-- room for a code typed with spaces and hyphens; it keeps 8 characters -->
                <InputText
                  id="challenge-code"
                  ref="codeInput"
                  :model-value="code"
                  autocomplete="off"
                  autocapitalize="characters"
                  spellcheck="false"
                  :placeholder="t('challengeMode.start.code.placeholder')"
                  maxlength="16"
                  class="font-mono tracking-widest uppercase"
                  :disabled="busy"
                  :invalid="!!errors.code"
                  :aria-describedby="errors.code ? 'challenge-code-error' : 'challenge-code-hint'"
                  fluid
                  @update:model-value="typeCode"
                />
                <Message
                  v-if="errors.code"
                  id="challenge-code-error"
                  size="small"
                  severity="error"
                  variant="simple"
                  data-testid="challenge-code-error"
                >
                  {{ errors.code }}
                </Message>
                <p v-else id="challenge-code-hint" class="text-ink-muted text-xs">
                  {{ t("challengeMode.start.code.hint") }}
                </p>
              </div>

              <section
                v-if="consentText"
                class="border-rule bg-surface-recessed rounded-md border px-4 py-3"
              >
                <ChallengeConsentText :consent="consentText" />
              </section>

              <div v-if="consentText" class="flex flex-col gap-1.5">
                <div class="flex items-start gap-3">
                  <Checkbox
                    v-model="consented"
                    input-id="challenge-consent"
                    binary
                    class="mt-0.5"
                    :disabled="busy"
                    :invalid="!!errors.consent"
                  />
                  <label for="challenge-consent" class="text-ink text-sm">
                    {{ consentText.checkbox }}
                  </label>
                </div>
                <Message
                  v-if="errors.consent"
                  size="small"
                  severity="error"
                  variant="simple"
                  data-testid="challenge-consent-error"
                >
                  {{ errors.consent }}
                </Message>
              </div>

              <Message v-if="failure" severity="error" data-testid="challenge-start-failure">
                {{ failure }}
              </Message>

              <ChallengeStartBusy v-if="busy" ref="busyRegion" :hint="busyHint" />
              <Button
                v-else
                ref="startButton"
                type="submit"
                class="w-full"
                :label="
                  failure ? t('challengeMode.start.tryAgain') : t('challengeMode.start.submit')
                "
                data-testid="challenge-start"
              />
            </form>
          </template>
        </template>
      </Card>
    </div>
  </div>
</template>
