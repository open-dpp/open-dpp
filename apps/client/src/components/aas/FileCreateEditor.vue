<script setup lang="ts">
import type { FileRequestDto } from "@open-dpp/dto";
import type { FileCreateEditorProps } from "../../composables/aas-drawer.ts";
import type { SharedEditorProps } from "../../lib/aas-editor.ts";
import { FileJsonSchema } from "@open-dpp/dto";
import { toTypedSchema } from "@vee-validate/zod";
import { useForm } from "vee-validate";
import { computed } from "vue";

import { useI18n } from "vue-i18n";
import { z } from "zod";
import { EditorMode } from "../../composables/aas-drawer.ts";
import {
  submodelBaseFormDefaultValues,
  SubmodelBaseFormSchema,
} from "../../lib/submodel-base-form.ts";
import { EMPTY_FILE_CONTENT_TYPE } from "../../lib/submodel-element.ts";
import { convertLocaleToLanguage } from "../../translations/util.ts";
import FileForm from "./FileForm.vue";

const props = defineProps<SharedEditorProps<FileCreateEditorProps, FileRequestDto>>();

const formSchema = z.object({
  ...SubmodelBaseFormSchema.shape,
  // A file field may be created empty, e.g. in a template whose passports bring the file.
  value: z.nullish(z.string()),
  contentType: z.string().nullish(),
});
const { locale } = useI18n();
export type FormValues = z.infer<typeof formSchema>;

const { handleSubmit, submitCount } = useForm<FormValues>({
  validationSchema: toTypedSchema(formSchema),
  initialValues: {
    ...submodelBaseFormDefaultValues(convertLocaleToLanguage(locale.value)),
  },
});

const showErrors = computed(() => submitCount.value > 0);

async function submit() {
  await handleSubmit(async (data) => {
    await props.callback(
      FileJsonSchema.parse({
        ...data,
        contentType: data.contentType ?? EMPTY_FILE_CONTENT_TYPE,
      }),
    );
  })();
}

defineExpose<{
  submit: () => Promise<void>;
}>({
  submit,
});
</script>

<template>
  <div class="flex flex-col gap-1 p-2">
    <FileForm :show-errors="showErrors" :editor-mode="EditorMode.CREATE" />
  </div>
</template>
