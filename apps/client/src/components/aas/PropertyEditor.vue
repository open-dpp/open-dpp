<script setup lang="ts">
import { DataTypeDef, type PropertyModificationDto } from "@open-dpp/dto";
import { Permissions, PropertyModificationSchema } from "@open-dpp/dto";
import type { PropertyEditorProps } from "../../composables/aas-drawer.ts";
import { EditorMode } from "../../composables/aas-drawer.ts";
import type { SharedEditorProps } from "../../lib/aas-editor.ts";
import { toTypedSchema } from "@vee-validate/zod";
import { useForm } from "vee-validate";
import { computed, ref } from "vue";
import { z } from "zod";
import { useAasAbility } from "../../composables/aas-ability.ts";

import { submodelBaseEditSchema } from "../../lib/submodel-base-form.ts";
import FormContainer from "./form/FormContainer.vue";
import PropertyForm from "./PropertyForm.vue";

const props = defineProps<SharedEditorProps<PropertyEditorProps, PropertyModificationDto>>();

const formSchema = z.object({
  ...submodelBaseEditSchema(props.isEditingRestrictedToData).shape,
  value: props.data.valueType === DataTypeDef.AnyUri ? z.nullish(z.url()) : z.nullish(z.string()),
});
const permissionsFormRef = ref<{
  savePermissions: () => Promise<void>;
} | null>(null);

export type FormValues = z.infer<typeof formSchema>;

const { handleSubmit, submitCount, errors } = useForm<FormValues>({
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

// Metadata (idShort, displayName, description, semanticId, qualifiers) and permissions are
// structural, not the leaf value — stay locked while restricted to data. The value field
// itself deliberately does NOT get this check (see PropertyForm's `disabled-value` binding
// below) so it stays editable, with submission routed through the value-only endpoint.
const disableMetadata = computed(() => disableEdit.value || props.isEditingRestrictedToData);

async function submit() {
  await handleSubmit(async (data) => {
    if (permissionsFormRef.value) {
      await permissionsFormRef.value.savePermissions();
    }
    await props.callback(PropertyModificationSchema.parse({ ...data }));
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
    <PropertyForm
      :data="props.data"
      :show-errors="showErrors"
      :errors="errors"
      :editor-mode="EditorMode.EDIT"
      :disabled="disableMetadata"
      :disabled-value="disableEdit"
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
