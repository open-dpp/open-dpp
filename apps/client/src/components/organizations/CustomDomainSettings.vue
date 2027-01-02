<script lang="ts" setup>
import { MemberRoleDto, UserRoleDto } from "@open-dpp/dto";
import Button from "primevue/button";
import Message from "primevue/message";
import { computed, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useCopyToClipboard } from "../../composables/copy-to-clipboard.ts";
import { useCustomDomain } from "../../composables/custom-domain.ts";
import {
  type CustomDomainFailure,
  type CustomDomainStepState,
  customDomainStepsOf,
} from "../../lib/custom-domain.ts";
import { useUserStore } from "../../stores/user.ts";
import CustomDomainHostnameField from "./CustomDomainHostnameField.vue";
import CustomDomainReleaseDialog from "./CustomDomainReleaseDialog.vue";

const STEP_ICONS: Record<CustomDomainStepState, string> = {
  done: "icon-[mingcute--check-circle-line] text-status-success",
  open: "icon-[mingcute--time-line] text-ink-muted",
  problem: "icon-[mingcute--alert-line] text-status-danger",
};

/** The custom domain once it is active, so that links use it, and null before. */
const activeHostname = defineModel<string | null>("activeHostname", { default: null });

const { t } = useI18n();
const userStore = useUserStore();
const { copyToClipboard } = useCopyToClipboard();
const {
  settings,
  isEnabled,
  customDomain,
  isActive,
  checking,
  saving,
  load,
  reserve,
  remove,
  checkNow,
} = useCustomDomain();

const newHostname = ref<string | null>(null);
const error = ref<string | null>(null);
const releaseDialog = useTemplateRef("releaseDialog");

const mayEdit = computed(
  () => userStore.memberRole === MemberRoleDto.OWNER || userStore.user.role === UserRoleDto.ADMIN,
);
const checks = computed(() => settings.value?.checks ?? null);
const steps = computed(() =>
  customDomain.value ? customDomainStepsOf(customDomain.value, checks.value) : [],
);
const hasProblem = computed(() => steps.value.some(({ state }) => state === "problem"));
const dnsEntry = computed(() => [
  { key: "type", value: "CNAME" },
  { key: "name", value: customDomain.value?.hostname ?? "" },
  { key: "target", value: settings.value?.targetHostname ?? "" },
]);

/**
 * What went wrong, for the user to read next to what they entered. Null as well if somebody else
 * has changed the domain: what they entered was meant for another one, and a notification says so.
 */
function messageOf(failure: CustomDomainFailure | null): string | null {
  return failure === null || failure === "changed"
    ? null
    : t(`organizations.customDomain.failure.${failure}`);
}

async function add() {
  if (newHostname.value === null || saving.value) return;
  error.value = messageOf(await reserve(newHostname.value));
  if (error.value === null) {
    // The form comes back empty once the domain is removed
    newHostname.value = null;
  }
}

async function release(replacement: string | null): Promise<string | null> {
  return messageOf(await (replacement === null ? remove() : reserve(replacement)));
}

watch(
  () => (isActive.value ? (customDomain.value?.hostname ?? null) : null),
  (hostname) => {
    activeHostname.value = hostname;
  },
);

onMounted(load);
</script>

<template>
  <section
    v-if="isEnabled"
    class="mt-10 flex max-w-xl flex-col gap-4"
    aria-labelledby="custom-domain-heading"
    data-testid="custom-domain-settings"
  >
    <div class="flex flex-col gap-1">
      <h3 id="custom-domain-heading" class="text-ink text-lg leading-6 font-semibold">
        {{ t("organizations.customDomain.title") }}
      </h3>
      <small class="text-ink-muted">{{ t("organizations.customDomain.description") }}</small>
    </div>

    <p v-if="!mayEdit" class="text-ink-muted m-0 text-sm">
      {{ t("organizations.customDomain.ownersOnly") }}
    </p>

    <form
      v-if="!customDomain && mayEdit"
      class="flex flex-col items-start gap-3"
      @submit.prevent="add"
    >
      <CustomDomainHostnameField
        id="custom-domain-hostname"
        v-model="newHostname"
        class="w-full"
        :label="t('organizations.customDomain.hostname')"
      />
      <div role="alert">
        <Message v-if="error" severity="error" size="small" variant="simple">{{ error }}</Message>
      </div>
      <Button
        type="submit"
        :label="t('organizations.customDomain.add')"
        :loading="saving"
        :disabled="newHostname === null"
        data-testid="custom-domain-add"
      />
    </form>

    <template v-if="customDomain">
      <p class="text-ink m-0 font-mono text-base break-all" data-testid="custom-domain-current">
        {{ customDomain.hostname }}
      </p>

      <Message
        v-if="hasProblem"
        severity="error"
        :closable="false"
        data-testid="custom-domain-problem"
      >
        {{ t("organizations.customDomain.problem") }}
      </Message>

      <div class="flex flex-col gap-2">
        <p class="text-ink m-0 text-sm">
          {{ t("organizations.customDomain.dnsEntry.instruction") }}
        </p>
        <dl class="border-rule bg-surface-recessed m-0 rounded-md border px-4 py-2 text-sm">
          <div
            v-for="{ key, value } in dnsEntry"
            :key="key"
            class="flex min-h-9 items-center gap-3"
          >
            <dt class="text-ink-muted w-16 shrink-0">
              {{ t(`organizations.customDomain.dnsEntry.${key}`) }}
            </dt>
            <dd class="text-ink m-0 flex-1 font-mono break-all">{{ value }}</dd>
            <Button
              v-if="key !== 'type'"
              icon="icon-[mingcute--copy-2-line]"
              severity="secondary"
              size="small"
              text
              :aria-label="`${t('common.copy')}: ${value}`"
              @click="copyToClipboard(value)"
            />
          </div>
        </dl>
      </div>

      <ol class="m-0 flex list-none flex-col gap-3 p-0" data-testid="custom-domain-steps">
        <li
          v-for="{ key, state } in steps"
          :key="key"
          class="flex items-start gap-3"
          :data-testid="`custom-domain-step-${key}`"
          :data-state="state"
        >
          <i
            :class="STEP_ICONS[state]"
            class="mt-0.5"
            role="img"
            :aria-label="t(`organizations.customDomain.state.${state}`)"
          />
          <div class="flex flex-col text-sm">
            <span class="text-ink font-medium">
              {{ t(`organizations.customDomain.step.${key}.title`) }}
            </span>
            <span v-if="state !== 'done'" class="text-ink-muted">
              {{ t(`organizations.customDomain.step.${key}.${state}`) }}
            </span>
            <span
              v-if="key === 'dns' && checks && !checks.dnsPassed"
              class="text-ink-muted break-all"
              data-testid="custom-domain-dns-records"
            >
              {{
                checks.dnsRecords.length > 0
                  ? t("organizations.customDomain.dnsRecords", {
                      records: checks.dnsRecords.join(", "),
                    })
                  : t("organizations.customDomain.noDnsRecords")
              }}
            </span>
          </div>
        </li>
      </ol>

      <div class="flex flex-wrap gap-2">
        <Button
          type="button"
          icon="icon-[mingcute--refresh-2-line]"
          :label="t('organizations.customDomain.checkNow')"
          :loading="checking"
          data-testid="custom-domain-check"
          @click="checkNow"
        />
        <template v-if="mayEdit">
          <Button
            type="button"
            severity="secondary"
            :label="t('organizations.customDomain.change')"
            data-testid="custom-domain-change"
            @click="releaseDialog?.open('change')"
          />
          <Button
            type="button"
            severity="secondary"
            :label="t('organizations.customDomain.remove')"
            data-testid="custom-domain-remove"
            @click="releaseDialog?.open('remove')"
          />
        </template>
      </div>

      <CustomDomainReleaseDialog
        ref="releaseDialog"
        :custom-domain="customDomain"
        :saving="saving"
        :release="release"
      />
    </template>
  </section>
</template>
