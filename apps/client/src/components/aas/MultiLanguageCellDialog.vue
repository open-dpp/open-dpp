<script setup lang="ts">
import type { LanguageTextDto } from "@open-dpp/dto";
import { toTypedSchema } from "@vee-validate/zod";
import { useForm } from "vee-validate";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { z } from "zod";
import { LanguageTextFormSchema } from "../../lib/submodel-base-form.ts";
import LanguageTextArrayForm from "./form/LanguageTextArrayForm.vue";

const props = defineProps<{ header: string; texts: LanguageTextDto[] }>();
const emit = defineEmits<{ save: [texts: LanguageTextDto[]]; cancel: [] }>();

const { t } = useI18n();
const formSchema = z.object({ value: LanguageTextFormSchema.array() });
const { handleSubmit, submitCount } = useForm<z.infer<typeof formSchema>>({
  validationSchema: toTypedSchema(formSchema),
  // A copy, so that cancelling leaves the cell as it was.
  initialValues: { value: props.texts.map((text) => ({ ...text })) },
});

const showErrors = computed(() => submitCount.value > 0);

const save = handleSubmit(({ value }) => emit("save", value));
</script>

<template>
  <Dialog
    visible
    modal
    data-replay-release
    class="w-full max-w-2xl"
    :header="props.header"
    @update:visible="emit('cancel')"
  >
    <LanguageTextArrayForm
      field-name="value"
      heading="aasEditor.formLabels.value"
      row-label="aasEditor.formLabels.value"
      data-cy-prefix="value"
      multiline
      :submit-attempted="showErrors"
    />
    <template #footer>
      <Button severity="secondary" :label="t('common.cancel')" @click="emit('cancel')" />
      <Button :label="t('common.save')" @click="save()" />
    </template>
  </Dialog>
</template>
