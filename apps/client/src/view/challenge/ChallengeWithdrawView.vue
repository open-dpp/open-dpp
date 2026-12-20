<script setup lang="ts">
import { Button, Card, Message } from "primevue";
import { nextTick, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import ChallengeLanguageSwitch from "../../components/challenge/start/ChallengeLanguageSwitch.vue";
import ChallengeAccessCodeField from "../../components/challenge/ChallengeAccessCodeField.vue";
import BrandingLogo from "../../components/media/BrandingLogo.vue";
import { useChallengeWithdrawal } from "../../composables/challenge-withdrawal.ts";

const { t } = useI18n();
const { language, code, codeError, withdrawing, outcome, failure, focus, withdraw } =
  useChallengeWithdrawal();

// Nothing was left to delete: no success of this request, but nothing went wrong either.
const OUTCOME_SEVERITY = { deleted: "success", "already-deleted": "info" } as const;

const codeField = useTemplateRef<InstanceType<typeof ChallengeAccessCodeField>>("codeField");
const outcomeMessage = useTemplateRef<HTMLElement>("outcomeMessage");

watch(focus, async (target) => {
  if (!target) return;
  await nextTick();
  if (target === "code") codeField.value?.focus();
  else outcomeMessage.value?.focus();
});
</script>

<template>
  <div class="flex min-h-full flex-1 flex-col justify-center py-12 sm:px-6 lg:px-8">
    <div class="sm:mx-auto sm:w-full sm:max-w-lg">
      <div class="mb-3 flex justify-end px-4 sm:px-0">
        <ChallengeLanguageSwitch v-model="language" :disabled="withdrawing" />
      </div>
      <Card class="p-3">
        <template #header>
          <BrandingLogo />
        </template>
        <template #content>
          <div class="flex flex-col gap-6">
            <header class="text-center">
              <h1 class="text-ink text-xl font-semibold tracking-tight">
                {{ t("challengeMode.withdraw.title") }}
              </h1>
              <p v-if="!outcome" class="text-ink-muted mt-3 text-sm">
                {{ t("challengeMode.withdraw.text") }}
              </p>
            </header>

            <div
              v-if="outcome"
              ref="outcomeMessage"
              role="status"
              tabindex="-1"
              class="outline-none"
              data-testid="challenge-withdraw-outcome"
            >
              <Message :severity="OUTCOME_SEVERITY[outcome.kind]">{{ outcome.text }}</Message>
            </div>

            <form v-else class="flex flex-col gap-6" novalidate @submit.prevent="withdraw">
              <ChallengeAccessCodeField
                id="withdraw-code"
                ref="codeField"
                v-model="code"
                :error="codeError"
              />

              <Message v-if="failure" severity="error" data-testid="challenge-withdraw-failure">
                {{ failure }}
              </Message>

              <!-- not disabled while withdrawing, which would drop the focus to the page -->
              <Button
                type="submit"
                class="w-full"
                :label="t('challengeMode.withdraw.submit')"
                :icon="withdrawing ? 'pi pi-spinner pi-spin' : undefined"
                :aria-busy="withdrawing"
                data-testid="challenge-withdraw"
              />
            </form>
          </div>
        </template>
      </Card>
    </div>
  </div>
</template>
