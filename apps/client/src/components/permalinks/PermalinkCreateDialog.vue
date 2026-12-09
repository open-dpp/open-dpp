<script lang="ts" setup>
import type {
  PermalinkPublicDto,
  PresentationConfigurationDto,
  UniqueProductIdentifierListItemDto,
} from "@open-dpp/dto";
import { useI18n } from "vue-i18n";
import { usePermalinkCreateDialog } from "../../composables/permalink-create-dialog";
import Gs1DataAttributesField from "./Gs1DataAttributesField.vue";

const model = defineModel<boolean>("visible");

const props = defineProps<{
  passportId: string;
  upis: UniqueProductIdentifierListItemDto[];
  configs: PresentationConfigurationDto[];
  preselectedUpiId?: string;
  isDraft?: boolean;
  isFirstPermalink?: boolean;
}>();

const emit = defineEmits<{
  created: [permalink: PermalinkPublicDto];
}>();

const { t } = useI18n();

const {
  selectedUpiId,
  slug,
  baseUrl,
  gs1DataAttributes,
  gs1AttributesValid,
  conflictError,
  busy,
  isGs1,
  kindLabel,
  isOfficialChoiceOffered,
  isOfficialChoiceLocked,
  makeOfficial,
  canSubmit,
  upiLabel,
  submit,
} = usePermalinkCreateDialog({
  passportId: () => props.passportId,
  upis: () => props.upis,
  configs: () => props.configs,
  preselectedUpiId: () => props.preselectedUpiId,
  isDraft: () => props.isDraft,
  isFirstPermalink: () => props.isFirstPermalink,
  onCreated: (permalink) => {
    emit("created", permalink);
    model.value = false;
  },
});

function cancel() {
  model.value = false;
}
</script>

<template>
  <Dialog
    v-model:visible="model"
    modal
    :header="t('permalink.create.title')"
    class="w-full md:w-2/3 xl:w-1/2"
  >
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2">
        <label for="permalink-create-upi" class="text-sm leading-6 font-medium text-gray-900">
          {{ t("permalink.create.selectUpi") }}
        </label>
        <Select
          id="permalink-create-upi"
          v-model="selectedUpiId"
          data-testid="permalink-create-upi-select"
          :options="props.upis"
          option-value="uuid"
          :option-label="upiLabel"
          :placeholder="t('permalink.create.selectUpiPlaceholder')"
          :disabled="busy"
          show-clear
          filter
        />
        <small class="text-gray-500" data-testid="permalink-create-kind-hint">
          {{ t("permalink.create.kindHint", { kind: kindLabel }) }}
        </small>
      </div>

      <Message
        v-if="conflictError"
        severity="error"
        :closable="false"
        data-testid="permalink-create-conflict-error"
      >
        {{ conflictError }}
      </Message>

      <template v-if="!isGs1">
        <div class="flex flex-col gap-2">
          <label for="permalink-create-slug" class="text-sm leading-6 font-medium text-gray-900">
            {{ t("permalink.create.slug.label") }}
          </label>
          <InputText
            id="permalink-create-slug"
            v-model="slug"
            data-testid="permalink-create-slug"
            :placeholder="t('permalink.create.slug.placeholder')"
            :disabled="busy"
            autocomplete="off"
          />
        </div>
      </template>

      <div class="flex flex-col gap-2">
        <label for="permalink-create-base-url" class="text-sm leading-6 font-medium text-gray-900">
          {{ t("permalink.create.baseUrl.label") }}
        </label>
        <InputText
          id="permalink-create-base-url"
          v-model="baseUrl"
          data-testid="permalink-create-base-url"
          :placeholder="t('permalink.create.baseUrl.placeholder')"
          :disabled="busy"
          autocomplete="off"
        />
      </div>

      <div v-if="isGs1" class="flex flex-col gap-2">
        <label class="text-sm leading-6 font-medium text-gray-900">
          {{ t("permalink.create.gs1DataAttributes") }}
        </label>
        <Gs1DataAttributesField
          v-model="gs1DataAttributes"
          data-testid="permalink-create-gs1-data-attributes"
          @update:valid="gs1AttributesValid = $event"
        />
      </div>

      <div v-if="isOfficialChoiceOffered" class="flex flex-col gap-2">
        <div class="flex items-center gap-2">
          <Checkbox
            v-model="makeOfficial"
            input-id="permalink-create-official"
            data-testid="permalink-create-official"
            binary
            :disabled="busy || isOfficialChoiceLocked"
          />
          <label
            for="permalink-create-official"
            class="text-sm leading-6 font-medium text-gray-900"
          >
            {{ t("permalink.create.makeOfficial") }}
          </label>
        </div>
        <small class="text-gray-500" data-testid="permalink-create-official-hint">
          {{
            isOfficialChoiceLocked
              ? t("permalink.create.firstIsOfficial")
              : t("permalink.list.officialTooltip")
          }}
        </small>
      </div>
    </div>

    <template #footer>
      <Button
        :label="t('common.cancel')"
        severity="secondary"
        variant="text"
        :disabled="busy"
        @click="cancel"
      />
      <Button
        :label="t('permalink.create.submit')"
        data-testid="permalink-create-submit"
        :disabled="!canSubmit"
        @click="submit"
      />
    </template>
  </Dialog>
</template>
