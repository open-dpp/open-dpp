<script lang="ts" setup>
import { computed, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { usePassports } from "../../composables/passports";
import { TourTarget } from "../../lib/first-passport-tour.ts";
import { type PassportBasis, useFirstPassportTourStore } from "../../stores/first-passport-tour.ts";
import TemplateSelect from "../template/TemplateSelect.vue";

const { createPassport } = usePassports();

const { t } = useI18n();

const visible = ref(false);
const mode = ref<PassportBasis>("template");
const template = ref<string | null>(null);

const choice = computed<PassportBasis | null>(() => {
  if (mode.value === "blank") return "blank";
  return template.value === null ? null : "template";
});

// The tour for new users leads through this dialog
const tourStore = useFirstPassportTourStore();
watch([visible, mode, template], () =>
  tourStore.reportCreateDialog(visible.value ? { choice: choice.value } : null),
);
onUnmounted(() => tourStore.reportCreateDialog(null));

function open() {
  visible.value = true;
}

let creating = false;

async function newPassport() {
  // A double click would create a second passport
  if (creating) return;
  creating = true;
  try {
    await createChosenPassport();
  } finally {
    creating = false;
  }
}

async function createChosenPassport() {
  const passportParams =
    mode.value === "template" && template.value
      ? { templateId: template.value }
      : { displayName: [] };

  const result = await createPassport(passportParams);
  tourStore.reportCreation({ succeeded: result !== undefined });
  if (result) {
    await close();
  }
}

async function close() {
  visible.value = false;
}

// The select keeps Escape to itself, even when its options are closed
function closeUnlessOptionsAreOpen({ target }: KeyboardEvent) {
  if (target instanceof Element && target.getAttribute("aria-expanded") !== "true") {
    void close();
  }
}

defineExpose({
  open,
});
</script>

<template>
  <Dialog
    class="w-3/4"
    v-model:visible="visible"
    modal
    :header="t('passports.create')"
    @hide="close"
  >
    <div
      class="mb-8 flex flex-col flex-wrap gap-4"
      :data-tour="TourTarget.ChooseTemplate"
      @keydown.esc.capture="closeUnlessOptionsAreOpen"
    >
      <div class="flex items-center gap-2">
        <RadioButton v-model="mode" input-id="blank" name="mode" value="blank" />
        <label for="blank">{{ t("passports.blank") }}</label>
      </div>
      <div class="flex items-center gap-2">
        <RadioButton v-model="mode" input-id="template" name="mode" value="template" />
        <label for="template" class="flex flex-col">
          <span>
            {{ t("passports.fromTemplate") }}
          </span>
        </label>
      </div>
      <TemplateSelect v-model="template" :disabled="mode === 'blank'" />
    </div>
    <div class="flex justify-end gap-2">
      <Button type="button" severity="secondary" @click="close">
        {{ t("common.cancel") }}
      </Button>
      <Button
        :disabled="choice === null"
        :data-tour="TourTarget.CreatePassport"
        @click="newPassport"
      >
        {{ t("common.create") }}
      </Button>
    </div>
  </Dialog>
</template>
