<script setup lang="ts">
import {
  MultiLanguagePropertyJsonSchema,
  type MultiLanguagePropertyRequestDto,
} from "@open-dpp/dto";
import type { MultiLanguagePropertyCreateEditorProps } from "../../composables/aas-drawer.ts";
import type { SharedEditorProps } from "../../lib/aas-editor.ts";
import { toTypedSchema } from "@vee-validate/zod";
import { useForm } from "vee-validate";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { EditorMode } from "../../composables/aas-drawer.ts";
import {
  multiLanguagePropertyFormDefaultValues,
  MultiLanguagePropertyFormSchema,
  type MultiLanguagePropertyFormValues,
} from "../../lib/multi-language-property-form.ts";
import { convertLocaleToLanguage } from "../../translations/util.ts";

import FormContainer from "./form/FormContainer.vue";
import LanguageTextArrayForm from "./form/LanguageTextArrayForm.vue";
import SubmodelBaseForm from "./SubmodelBaseForm.vue";

const props =
  defineProps<
    SharedEditorProps<MultiLanguagePropertyCreateEditorProps, MultiLanguagePropertyRequestDto>
  >();

const { locale } = useI18n();

const { handleSubmit, submitCount } = useForm<MultiLanguagePropertyFormValues>({
  validationSchema: toTypedSchema(MultiLanguagePropertyFormSchema),
  initialValues: {
    ...multiLanguagePropertyFormDefaultValues(convertLocaleToLanguage(locale.value)),
  },
});

const showErrors = computed(() => submitCount.value > 0);

async function submit() {
  await handleSubmit(async (data) => {
    await props.callback(MultiLanguagePropertyJsonSchema.parse(data));
  })();
}

defineExpose<{
  submit: () => Promise<void>;
}>({
  submit,
});
</script>

<template>
  <FormContainer>
    <SubmodelBaseForm :show-errors="showErrors" :editor-mode="EditorMode.CREATE" />
    <LanguageTextArrayForm
      field-name="value"
      heading="aasEditor.formLabels.value"
      row-label="aasEditor.formLabels.value"
      data-cy-prefix="value"
      multiline
      :submit-attempted="showErrors"
    />
  </FormContainer>
</template>
