<script setup lang="ts">
import {
  MultiLanguagePropertyModificationSchema,
  type MultiLanguagePropertyModificationDto,
  Permissions,
} from "@open-dpp/dto";
import { toTypedSchema } from "@vee-validate/zod";
import { useForm } from "vee-validate";
import { computed, ref } from "vue";
import { z } from "zod";
import { useAasAbility } from "../../composables/aas-ability.ts";
import type { MultiLanguagePropertyEditorProps } from "../../composables/aas-drawer.ts";
import { EditorMode } from "../../composables/aas-drawer.ts";
import type { SharedEditorProps } from "../../lib/aas-editor.ts";
import { LanguageTextFormSchema, submodelBaseEditSchema } from "../../lib/submodel-base-form.ts";

import FormContainer from "./form/FormContainer.vue";
import LanguageTextArrayForm from "./form/LanguageTextArrayForm.vue";
import SubmodelBaseForm from "./SubmodelBaseForm.vue";

const props =
  defineProps<
    SharedEditorProps<MultiLanguagePropertyEditorProps, MultiLanguagePropertyModificationDto>
  >();

const permissionsFormRef = ref<{
  savePermissions: () => Promise<void>;
} | null>(null);

const formSchema = z.object({
  ...submodelBaseEditSchema(props.isEditingRestrictedToData).shape,
  value: LanguageTextFormSchema.array(),
});
export type FormValues = z.infer<typeof formSchema>;

const { handleSubmit, submitCount } = useForm<FormValues>({
  validationSchema: toTypedSchema(formSchema),
  initialValues: { ...props.data },
});

const showErrors = computed(() => submitCount.value > 0);

const { can } = useAasAbility({
  getAccessPermissionRules: props.getAccessPermissionRules,
});
const disableEdit = computed(() => {
  return props.isReadOnly || !can(Permissions.Edit, props.path.idShortPathIncludingSubmodel ?? "");
});

// While restricted to data, only the texts stay editable: they are the element's value.
const disableMetadata = computed(() => disableEdit.value || props.isEditingRestrictedToData);

async function submit() {
  await handleSubmit(async (data) => {
    if (permissionsFormRef.value) {
      await permissionsFormRef.value.savePermissions();
    }
    await props.callback(MultiLanguagePropertyModificationSchema.parse({ ...data }));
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
    <SubmodelBaseForm
      :disabled="disableMetadata"
      :show-errors="showErrors"
      :editor-mode="EditorMode.EDIT"
    />
    <LanguageTextArrayForm
      field-name="value"
      heading="aasEditor.formLabels.value"
      row-label="aasEditor.formLabels.value"
      data-cy-prefix="value"
      multiline
      :submit-attempted="showErrors"
      :disabled="disableEdit"
    />
    <PermissionsForm
      ref="permissionsFormRef"
      :disabled="disableMetadata"
      :ignored-permission-options="[Permissions.Create]"
      :path="props.path"
      :modify-shell="props.modifyShell"
      :delete-policy-by-subject-and-object="props.deletePolicyBySubjectAndObject"
      :get-access-permission-rules="props.getAccessPermissionRules"
    />
  </FormContainer>
</template>
