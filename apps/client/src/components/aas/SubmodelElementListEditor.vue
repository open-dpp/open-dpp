<script setup lang="ts">
import {
  AasSubmodelElements,
  DataTypeDef,
  Permissions,
  type SubmodelElementListModificationDto,
  ValueSchema,
} from "@open-dpp/dto";
import type { SubmodelElementListEditorProps } from "../../composables/aas-drawer.ts";
import { EditorMode } from "../../composables/aas-drawer.ts";
import type { ColumnMenuOptions, RowMenuOptions } from "../../lib/table/menu.ts";
import { useAasTableExtension } from "../../composables/aas-table-extension.ts";
import type { SharedEditorProps } from "../../lib/aas-editor.ts";
import { toTypedSchema } from "@vee-validate/zod";
import { useConfirm } from "primevue/useconfirm";
import { useForm } from "vee-validate";
import { computed, onErrorCaptured, ref, toRaw } from "vue";
import { useI18n } from "vue-i18n";
import { z } from "zod";
import { useAasAbility } from "../../composables/aas-ability.ts";
import { SubmodelBaseFormSchema } from "../../lib/submodel-base-form.ts";
import { convertLocaleToLanguage } from "../../translations/util.ts";
import FileField from "./form/FileField.vue";
import MultiLanguageCell from "./MultiLanguageCell.vue";
import type { Row } from "../../lib/table/columns.ts";
import { makeTableRow } from "../../lib/table/table-row.ts";
import FormContainer from "./form/FormContainer.vue";
import PropertyValue from "./PropertyValue.vue";
import SubmodelBaseForm from "./SubmodelBaseForm.vue";

const props =
  defineProps<
    SharedEditorProps<SubmodelElementListEditorProps, SubmodelElementListModificationDto>
  >();

const columnMenuPopover = ref();
const rowMenuPopover = ref();

const propertyFormSchema = z.object({
  ...SubmodelBaseFormSchema.shape,
});

export type FormValues = z.infer<typeof propertyFormSchema>;

const { handleSubmit, submitCount } = useForm<FormValues>({
  validationSchema: toTypedSchema(propertyFormSchema),
  initialValues: {
    ...props.data,
  },
});

const { t, locale } = useI18n();

const permissionsFormRef = ref<{
  savePermissions: () => Promise<void>;
} | null>(null);

const { can } = useAasAbility({
  getAccessPermissionRules: props.getAccessPermissionRules,
});

const idShortPathList = computed(() => props.path.idShortPathIncludingSubmodel ?? "");

// Rows are repeating values, so they follow the data-edit rules: they stay available while
// editing is restricted to data. Columns are structure and are blocked in that case.
const canCreateRows = computed(
  () => !props.isReadOnly && can(Permissions.Create, idShortPathList.value),
);

const canDeleteRows = computed(
  () => !props.isReadOnly && can(Permissions.Delete, idShortPathList.value),
);

const canCreateColumns = computed(() => canCreateRows.value && !props.isEditingRestrictedToData);

const canDeleteColumns = computed(() => canDeleteRows.value && !props.isEditingRestrictedToData);

const canEdit = computed(() => {
  return (
    !props.isReadOnly &&
    !props.isEditingRestrictedToData &&
    can(Permissions.Edit, idShortPathList.value)
  );
});

// A table cell is a leaf value, same category as a Property/File editor's value field, which
// stays editable while restricted to data. `canEdit` above stays the gate for everything
// structural about the list itself (its own metadata/permissions, column
// definitions/reordering via `disableColumnEditing`) — only cell rendering/editing and
// clearing a row's values use this looser check.
const canEditCellValues = computed(() => {
  return !props.isReadOnly && can(Permissions.Edit, idShortPathList.value);
});

// While read-only, every action in the menus is uniformly blocked — so hide the menu trigger
// itself instead of letting the user open a menu full of disabled items. While restricted to
// data, only the column menu is blocked, the row menu stays. This is distinct from a partial
// permission gap (e.g. can edit but not delete a column), where only some menu items are
// disabled and the trigger must stay reachable — that per-item gating (via
// disableColumnEditing/disableRowCreation/etc., already threaded into the menu builders)
// is unaffected by this and still applies whenever the trigger itself is shown.
const rowMenuVisible = computed(() => !props.isReadOnly);
const columnMenuVisible = computed(() => !props.isReadOnly && !props.isEditingRestrictedToData);

const confirm = useConfirm();

const {
  columnMenu,
  rowMenu,
  rows,
  rowsContext,
  columns,
  flatColumns,
  hasGroups,
  onCellEditComplete,
  buildColumnMenu,
  buildRowMenu,
  formatCellValue,
  setFieldValue,
  openNestedTable,
  hasParentTable,
  goBackToParentTable,
  save,
} = useAasTableExtension({
  id: props.id,
  pathToList: toRaw(props.path),
  openDrawer: props.openDrawer,
  callbackOfSubmodelElementListEditor: props.callback,
  initialData: props.data,
  selectedLanguage: convertLocaleToLanguage(locale.value),
  errorHandlingStore: props.errorHandlingStore,
  translate: props.translate,
  openConfirm: confirm.require,
  aasNamespace: props.aasNamespace,
  disableRowCreation: !canCreateRows.value,
  disableRowDeletion: !canDeleteRows.value,
  disableRowValueEditing: !canEditCellValues.value,
  disableColumnCreation: !canCreateColumns.value,
  disableColumnDeletion: !canDeleteColumns.value,
  disableColumnEditing: !canEdit.value,
});

const minPropertyColumnWidth: Record<any, string> = {
  [DataTypeDef.Date]: "min-w-35",
  [DataTypeDef.DateTime]: "min-w-50",
};

const showErrors = computed(() => submitCount.value > 0);

async function submit() {
  await handleSubmit(async (data) => {
    try {
      if (permissionsFormRef.value) {
        await permissionsFormRef.value.savePermissions();
      }
      await save();
    } catch (e) {
      props.errorHandlingStore.logErrorWithNotification(t("aasEditor.table.errorEditEntries"), e);
    }
    await props.callback({ ...data });
    if (hasParentTable.value) {
      await goBackToParentTable();
    } else {
      props.hideDrawer();
    }
  })();
}

function tableRow(cellData: Row, rowIndex: number) {
  return makeTableRow(cellData, rowsContext.value[rowIndex] ?? {});
}

function rowCountOfTableCell(cellData: Row, rowIndex: number, field: string): number {
  const fieldValueParsed = ValueSchema.safeParse(
    tableRow(cellData, rowIndex).resolveFieldValue(field),
  );
  if (fieldValueParsed.success) {
    return Number(fieldValueParsed.data ?? 0);
  }
  return 0;
}

defineExpose<{
  submit: () => Promise<void>;
}>({
  submit,
});

function toggleRowMenu(event: any, options: RowMenuOptions) {
  buildRowMenu(options);
  rowMenuPopover.value.toggle(event);
}

function toggleColumnMenu(event: any, options: ColumnMenuOptions) {
  buildColumnMenu(options);
  columnMenuPopover.value.toggle(event);
}

function onFileChange(
  value: string | null | undefined,
  cellData: any,
  rowIndex: number,
  field: string,
) {
  onCellEditComplete({
    data: cellData,
    newValue: value ?? null,
    field,
    index: rowIndex,
  });
}

function resolveContext(rowIndex: number, field: string): any {
  return rowsContext.value[rowIndex]?.[field];
}

onErrorCaptured((err) => {
  props.errorHandlingStore.logErrorWithNotification(t("common.errorOccurred"), err);
  return false; // stops error from bubbling further
});

const missingPermissionsMsg = t("aasEditor.security.missingPermission");
</script>

<template>
  <div class="flex flex-col gap-1 p-2">
    <Button
      v-if="hasParentTable"
      data-cy="back-to-parent-table"
      :label="t('aasEditor.table.backToParentTable')"
      icon="icon-[mingcute--arrow-left-line]"
      severity="secondary"
      size="small"
      outlined
      class="self-start"
      @click="goBackToParentTable"
    />
    <FormContainer>
      <SubmodelBaseForm
        :show-errors="showErrors"
        :editor-mode="EditorMode.EDIT"
        :disabled="!canEdit"
      />
      <PermissionsForm
        v-if="!hasParentTable"
        ref="permissionsFormRef"
        :disabled="!canEdit"
        :path="props.path"
        :modify-shell="props.modifyShell"
        :get-access-permission-rules="props.getAccessPermissionRules"
        :delete-policy-by-subject-and-object="props.deletePolicyBySubjectAndObject"
      />
    </FormContainer>
    <DataTable
      scrollable
      edit-mode="cell"
      data-key="idShort"
      :value="rows"
      @cell-edit-complete="
        (event) =>
          onCellEditComplete({
            data: event.data,
            field: event.field,
            index: event.index,
            newValue: event.newValue,
          })
      "
      showGridlines
    >
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Button
              v-if="hasParentTable"
              data-cy="back-to-parent-table"
              v-tooltip.top="t('aasEditor.table.backToParentTable')"
              :aria-label="t('aasEditor.table.backToParentTable')"
              icon="icon-[mingcute--left-line]"
              severity="secondary"
              variant="text"
              @click="goBackToParentTable"
            />
            <h3 class="text-xl font-bold">{{ t("aasEditor.table.entries") }}</h3>
          </div>
          <Button
            v-if="!props.isEditingRestrictedToData"
            v-tooltip.top="!canCreateColumns ? missingPermissionsMsg : undefined"
            :label="t('aasEditor.table.addColumnEnd')"
            :disabled="!canCreateColumns"
            @click="toggleColumnMenu($event, { position: columns.length })"
          />
        </div>
      </template>

      <!-- Always render ColumnGroup — v-if on ColumnGroup itself causes PrimeVue to duplicate body cells -->
      <ColumnGroup type="header">
        <Row>
          <Column :rowspan="hasGroups ? 2 : 1" />
          <Column
            v-for="(col, colIndex) in columns"
            :key="col.idShort"
            :colspan="col.children ? col.children.length : 1"
            :rowspan="col.children ? 1 : hasGroups ? 2 : 1"
          >
            <template #header>
              <div class="flex items-center gap-2">
                <Button
                  v-if="col.children && columnMenuVisible"
                  :data-cy="`column-menu-${col.idShort}`"
                  :aria-label="t('common.actions')"
                  icon="icon-[mingcute--down-line]"
                  variant="text"
                  severity="secondary"
                  size="small"
                  @click="
                    toggleColumnMenu($event, {
                      position: colIndex,
                      isGroupHeader: true,
                      groupIdShort: col.idShort,
                    })
                  "
                />
                <Button
                  v-else-if="columnMenuVisible"
                  :data-cy="`column-menu-${col.idShort}`"
                  :aria-label="t('common.actions')"
                  icon="icon-[mingcute--down-line]"
                  variant="text"
                  severity="secondary"
                  size="small"
                  @click="
                    toggleColumnMenu($event, {
                      position: colIndex,
                      addColumnActions: true,
                    })
                  "
                />
                <span>{{ col.label }}</span>
              </div>
            </template>
          </Column>
        </Row>
        <!-- Sub-column header row: only rendered when groups exist -->
        <Row v-if="hasGroups">
          <template v-for="col in columns" :key="col.idShort">
            <Column
              v-for="(subCol, subColIndex) in col.children"
              :key="`${col.idShort}_${subCol.idShort}`"
            >
              <template #header>
                <div class="flex items-center gap-2">
                  <Button
                    v-if="columnMenuVisible"
                    :data-cy="`column-menu-${col.idShort}-${subCol.idShort}`"
                    :aria-label="t('common.actions')"
                    icon="icon-[mingcute--down-line]"
                    variant="text"
                    severity="secondary"
                    size="small"
                    @click="
                      toggleColumnMenu($event, {
                        position: subColIndex,
                        addColumnActions: true,
                        groupIdShort: col.idShort,
                      })
                    "
                  />
                  <span>{{ subCol.label }}</span>
                </div>
              </template>
            </Column>
          </template>
        </Row>
      </ColumnGroup>

      <!-- Row action button column -->

      <Column class="w-12 font-bold">
        <template #body="{ index }">
          <div class="flex items-center gap-2 rounded-md">
            <Button
              v-if="rowMenuVisible"
              :data-cy="`row-menu-${index}`"
              :aria-label="t('common.actions')"
              icon="icon-[mingcute--more-2-line]"
              variant="text"
              severity="secondary"
              size="small"
              @click="toggleRowMenu($event, { position: index })"
            />
          </div>
        </template>
      </Column>

      <!--      Data columns (flat, groups expanded into their sub-columns)-->
      <Column
        v-for="(flatCol, flatIndex) in flatColumns"
        :key="flatCol.field"
        :field="flatCol.field"
      >
        <template #header>
          <div class="flex items-center gap-2">
            <Button
              v-if="columnMenuVisible"
              :data-cy="`column-menu-${flatCol.idShort}`"
              :aria-label="t('common.actions')"
              icon="icon-[mingcute--more-2-line]"
              severity="secondary"
              size="small"
              @click="
                toggleColumnMenu($event, {
                  position: flatIndex,
                  addColumnActions: true,
                })
              "
            />
            <span>{{ flatCol.label }}</span>
          </div>
        </template>
        <template #body="{ data: cellData, field, index: rowIndex }">
          <span v-if="typeof field !== 'string'">N/A</span>
          <div v-else>
            <FileField
              v-if="
                canEditCellValues &&
                flatCol.plain.modelType === AasSubmodelElements.File &&
                resolveContext(rowIndex, field) != null
              "
              :id="`${rowIndex}-${field}`"
              v-model:content-type="resolveContext(rowIndex, field).contentType"
              :disabled="!canEditCellValues"
              :model-value="tableRow(cellData, rowIndex).resolveFieldValue(field) ?? undefined"
              @update:model-value="(value) => onFileChange(value, cellData, rowIndex, field)"
            />
            <MediaFieldView
              v-else-if="
                !canEditCellValues &&
                flatCol.plain.modelType === AasSubmodelElements.File &&
                tableRow(cellData, rowIndex).resolveFieldValue(field) != null
              "
              :media-id="tableRow(cellData, rowIndex).resolveFieldValue(field)!"
            />
            <PropertyValue
              :class="[minPropertyColumnWidth[flatCol.plain.valueType] ?? '']"
              v-else-if="
                canEditCellValues &&
                flatCol.plain.modelType === AasSubmodelElements.Property &&
                (flatCol.plain.valueType === DataTypeDef.Date ||
                  flatCol.plain.valueType === DataTypeDef.DateTime ||
                  flatCol.plain.valueType === DataTypeDef.Boolean)
              "
              :id="`${rowIndex}-${field}`"
              :model-value="tableRow(cellData, rowIndex).resolveFieldValue(field)"
              :value-type="flatCol.plain.valueType"
              withinList
              @update:model-value="
                (value) =>
                  onCellEditComplete({
                    data: cellData,
                    newValue: value ?? null,
                    field,
                    index: rowIndex,
                  })
              "
            />
            <span
              v-else-if="
                flatCol.plain.modelType === AasSubmodelElements.Property &&
                tableRow(cellData, rowIndex).resolveFieldValue(field) != null
              "
            >
              {{
                formatCellValue(
                  tableRow(cellData, rowIndex).resolveFieldValue(field) as string,
                  flatCol,
                )
              }}
            </span>
            <Button
              v-else-if="flatCol.plain.modelType === AasSubmodelElements.SubmodelElementList"
              :label="t('aasEditor.table.rows')"
              v-tooltip.top="t('aasEditor.table.edit')"
              :aria-label="t('aasEditor.table.edit')"
              :badge="rowCountOfTableCell(cellData, rowIndex, field).toFixed()"
              icon="icon-[mingcute--table-2-line]"
              severity="secondary"
              size="small"
              outlined
              @click="openNestedTable(rowIndex, flatCol)"
            />
            <MultiLanguageCell
              v-else-if="flatCol.plain.modelType === AasSubmodelElements.MultiLanguageProperty"
              :model-value="tableRow(cellData, rowIndex).resolveFieldTexts(field)"
              :language="convertLocaleToLanguage(locale)"
              :header="flatCol.label"
              :editable="canEditCellValues"
              @update:model-value="
                (texts) =>
                  onCellEditComplete({ data: cellData, newValue: texts, field, index: rowIndex })
              "
            />
            <InputText v-else autofocus fluid readonly :disabled="!canEditCellValues" />
          </div>
        </template>
        <template
          v-if="
            canEditCellValues &&
            flatCol.plain.modelType !== AasSubmodelElements.File &&
            flatCol.plain.modelType !== AasSubmodelElements.SubmodelElementList &&
            flatCol.plain.modelType !== AasSubmodelElements.MultiLanguageProperty &&
            !(
              flatCol.plain.modelType === AasSubmodelElements.Property &&
              (flatCol.plain.valueType === DataTypeDef.Date ||
                flatCol.plain.valueType === DataTypeDef.DateTime ||
                flatCol.plain.valueType === DataTypeDef.Boolean)
            )
          "
          #editor="{ data: editorData, field, index: rowIndex }"
        >
          <PropertyValue
            v-if="flatCol.plain.modelType === AasSubmodelElements.Property"
            :id="`${rowIndex}-${field}`"
            :model-value="tableRow(editorData, rowIndex).resolveFieldValue(field)"
            :value-type="flatCol.plain.valueType"
            withinList
            @update:model-value="(value) => setFieldValue(editorData, field, value ?? null)"
          />
        </template>
      </Column>
    </DataTable>
    <TieredMenu
      id="overlay_column_menu"
      ref="columnMenuPopover"
      :model="columnMenu"
      :popup="true"
      position="right"
    />
    <Menu
      id="overlay_row_menu"
      ref="rowMenuPopover"
      :model="rowMenu"
      :popup="true"
      position="right"
    />
  </div>
</template>
