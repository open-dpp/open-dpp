<script lang="ts" setup>
import type { CustomDomainDto } from "@open-dpp/dto";
import { canonicaliseHostname } from "@open-dpp/dto";
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import InputText from "primevue/inputtext";
import Message from "primevue/message";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import CustomDomainHostnameField from "./CustomDomainHostnameField.vue";

export type CustomDomainReleaseMode = "change" | "remove";

/**
 * Asks for a confirmation before the organization gives up its domain, either for another one or
 * for none. Published links under the domain cannot be changed any more, so they stop working.
 */
const props = defineProps<{
  customDomain: CustomDomainDto;
  saving: boolean;
  /** Does what the dialog asks for, and answers with what went wrong, or null. */
  release: (newHostname: string | null) => Promise<string | null>;
}>();

const { t } = useI18n();

const visible = ref(false);
const mode = ref<CustomDomainReleaseMode>("remove");
const typedHostname = ref("");
const newHostname = ref<string | null>(null);
const error = ref<string | null>(null);

const isConfirmed = computed(
  () => canonicaliseHostname(typedHostname.value) === props.customDomain.hostname,
);
const canSubmit = computed(
  () => isConfirmed.value && (mode.value === "remove" || newHostname.value !== null),
);

function open(openedMode: CustomDomainReleaseMode) {
  mode.value = openedMode;
  typedHostname.value = "";
  newHostname.value = null;
  error.value = null;
  visible.value = true;
}

async function submit() {
  if (!canSubmit.value || props.saving) return;
  error.value = await props.release(mode.value === "change" ? newHostname.value : null);
  if (error.value === null) {
    visible.value = false;
  }
}

defineExpose({ open });
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :closable="!saving"
    :close-on-escape="!saving"
    :header="t(`organizations.customDomain.${mode}`)"
    class="w-full sm:w-lg"
  >
    <form class="flex flex-col gap-4" @submit.prevent="submit">
      <Message severity="warn" :closable="false" data-testid="custom-domain-link-count">
        {{ t("organizations.customDomain.release.links", customDomain.publishedLinkCount) }}
      </Message>
      <CustomDomainHostnameField
        v-if="mode === 'change'"
        id="custom-domain-new-hostname"
        v-model="newHostname"
        :label="t('organizations.customDomain.release.newHostname')"
      />
      <div class="flex flex-col gap-2">
        <label for="custom-domain-confirmation" class="text-ink text-sm leading-snug font-medium">
          {{
            t("organizations.customDomain.release.confirmation", {
              hostname: customDomain.hostname,
            })
          }}
        </label>
        <InputText
          id="custom-domain-confirmation"
          v-model="typedHostname"
          autocomplete="off"
          spellcheck="false"
          data-testid="custom-domain-confirmation"
        />
      </div>
      <!-- the live region is there before the message, so that a screen reader reads it out -->
      <div role="alert">
        <Message v-if="error" severity="error" size="small" variant="simple">{{ error }}</Message>
      </div>
      <div class="flex justify-end gap-2">
        <Button
          type="button"
          severity="secondary"
          :label="t('common.cancel')"
          :disabled="saving"
          @click="visible = false"
        />
        <Button
          type="submit"
          severity="danger"
          :label="t(`organizations.customDomain.${mode}`)"
          :loading="saving"
          :disabled="!canSubmit"
          data-testid="custom-domain-release-submit"
        />
      </div>
    </form>
  </Dialog>
</template>
