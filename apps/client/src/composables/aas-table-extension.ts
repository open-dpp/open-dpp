import type { AasNamespace } from "@open-dpp/api-client";

import type {
  LanguageType,
  SubmodelElementListResponseDto,
  SubmodelElementModificationDto,
  SubmodelElementSharedRequestDto,
  TableModificationParamsDto,
} from "@open-dpp/dto";
import { AasSubmodelElements, KeyTypes, SubmodelElementListJsonSchema } from "@open-dpp/dto";
import type { ConfirmationOptions } from "primevue/confirmationoptions";
import type { MenuItem } from "primevue/menuitem";
import type { Ref } from "vue";
import { computed, ref } from "vue";
import type { IErrorHandlingStore } from "../stores/error.handling.ts";
import type {
  AasEditorPath,
  EditorType,
  OpenDrawerCallback,
  SubmodelElementListEditorProps,
} from "./aas-drawer.ts";
import { EditorMode } from "./aas-drawer.ts";
import { formatPropertyValue } from "../lib/property-value.ts";
import type { Column, FlatColumn, Row, RowContext, Value } from "../lib/table/columns.ts";
import {
  convertDataToColumns,
  convertDataToRows,
  convertRowToRequestDto,
  flattenColumns,
  isGroupColumn,
  resolveFieldValue,
  setFieldValue,
  withEmptyFileContentType,
} from "../lib/table/columns.ts";
import type { ColumnMenuOptions, RowMenuOptions, TableMenuDeps } from "../lib/table/menu.ts";
import {
  buildColumnMenu as computeColumnMenu,
  buildRowMenu as computeRowMenu,
} from "../lib/table/menu.ts";
import type { TableMutationsDeps } from "../lib/table/mutations.ts";
import * as tableMutations from "../lib/table/mutations.ts";

export type { Column, FlatColumn, Row } from "../lib/table/columns.ts";
export type { ColumnMenuOptions, RowMenuOptions } from "../lib/table/menu.ts";

interface AasTableExtensionProps {
  id: string;
  initialData: SubmodelElementListResponseDto;
  pathToList: AasEditorPath;
  aasNamespace: AasNamespace;
  errorHandlingStore: IErrorHandlingStore;
  openDrawer: OpenDrawerCallback<EditorType, "CREATE" | "EDIT">;
  callbackOfSubmodelElementListEditor: (data: SubmodelElementModificationDto) => Promise<void>;
  translate: (label: string, ...args: unknown[]) => string;
  selectedLanguage: LanguageType;
  openConfirm: (option: ConfirmationOptions) => void;
  disableRowCreation?: boolean;
  disableColumnCreation?: boolean;
  disableRowDeletion?: boolean;
  disableRowValueEditing?: boolean;
  disableColumnDeletion?: boolean;
  disableColumnEditing?: boolean;
  /**
   * IANA timezone for formatting DateTime cell values. Defaults to the
   * runtime-resolved viewer timezone. Injected so tests can pin it.
   */
  timezone?: string;
}

export interface CellEditProps {
  data: Row;
  newValue: Value;
  field: string;
  index: number;
}

export interface IAasTableExtension {
  columns: Ref<Column[]>;
  flatColumns: Ref<FlatColumn[]>;
  hasGroups: Ref<boolean>;
  rows: Ref<Row[]>;
  rowsContext: Ref<RowContext[]>;
  columnMenu: Ref<MenuItem[]>;
  rowMenu: Ref<MenuItem[]>;
  buildColumnMenu: (options: ColumnMenuOptions) => void;
  buildRowMenu: (options: RowMenuOptions) => void;
  onCellEditComplete: (event: CellEditProps) => Promise<void>;
  formatCellValue: (value: string, column: Column) => Value;
  resolveFieldValue: (data: Row, field: string) => Value;
  setFieldValue: (data: Row, field: string, value: Value) => void;
  openNestedTable: (rowIndex: number, column: Column) => void;
  hasParentTable: Ref<boolean>;
  goBackToParentTable: () => Promise<void>;
  save: () => Promise<boolean>;
}

export function useAasTableExtension({
  id,
  pathToList,
  initialData,
  aasNamespace,
  errorHandlingStore,
  openDrawer,
  callbackOfSubmodelElementListEditor,
  translate,
  selectedLanguage,
  openConfirm,
  disableColumnCreation,
  disableRowCreation,
  disableRowDeletion,
  disableRowValueEditing,
  disableColumnDeletion,
  disableColumnEditing,
  timezone,
}: AasTableExtensionProps): IAasTableExtension {
  const translatePrefix = "aasEditor";
  const translateTablePrefix = `${translatePrefix}.table`;
  const columnMenu = ref<MenuItem[]>([]);
  const rowMenu = ref<MenuItem[]>([]);
  const data = ref<SubmodelElementListResponseDto>(initialData);

  const rows = ref<Row[]>([]);
  const rowsContext = ref<RowContext[]>([]);
  const columns = ref<Column[]>([]);

  const flatColumns = computed<FlatColumn[]>(() => flattenColumns(columns.value));
  const hasGroups = computed(() => columns.value.some(isGroupColumn));

  const mutationDeps: TableMutationsDeps = { aasNamespace, id, pathToList, errorHandlingStore };

  function updateListData(newListData: SubmodelElementListResponseDto) {
    data.value = newListData;
    convertDataToColumns(columns.value, data.value, selectedLanguage);
    convertDataToRows(rows.value, rowsContext.value, data.value);
  }

  function getRowIdShortAtIndexOrFail(index: number): string {
    const row = data.value.value[index];
    if (!row) {
      throw new Error(`Row with index ${index} not found`);
    }
    return row.idShort;
  }

  async function navigateBackToListView(
    path: AasEditorPath,
    newListData: SubmodelElementListEditorProps,
  ) {
    const formItemLabel = translate(`${translatePrefix}.submodelElementList`);
    openDrawer({
      type: KeyTypes.SubmodelElementList,
      data: newListData,
      mode: EditorMode.EDIT,
      title: translate(`${translatePrefix}.edit`, { formItem: formItemLabel }),
      path,
      callback: callbackOfSubmodelElementListEditor,
    });
  }

  /** Opens `path`'s SubmodelElementList in the drawer, wiring its save
   * callback to a plain `modifySubmodelElement` PATCH at that path. Shared by
   * both drill-in (openNestedTable) and drill-out (goBackToParentTable). */
  function openTableAtPath(path: AasEditorPath, listData: SubmodelElementListEditorProps) {
    const formItemLabel = translate(`${translatePrefix}.submodelElementList`);
    openDrawer({
      type: KeyTypes.SubmodelElementList,
      data: listData,
      mode: EditorMode.EDIT,
      title: translate(`${translatePrefix}.edit`, { formItem: formItemLabel }),
      path,
      callback: async (modData: SubmodelElementModificationDto) => {
        await aasNamespace.modifySubmodelElement(id, path.submodelId!, path.idShortPath!, modData);
      },
    });
  }

  /** Drills into a "Table" column's cell: opens the same editor, recursively,
   * scoped to that row's nested SubmodelElementList. */
  function openNestedTable(rowIndex: number, column: Column) {
    const rowIdShort = getRowIdShortAtIndexOrFail(rowIndex);
    const rawRow: any = data.value.value[rowIndex];
    const nestedColumn = rawRow?.value?.find((el: any) => el.idShort === column.idShort);
    if (!nestedColumn) {
      throw new Error(`Column "${column.idShort}" not found in row "${rowIdShort}"`);
    }
    const nestedListData = SubmodelElementListJsonSchema.parse(nestedColumn);
    const nestedPath: AasEditorPath = {
      submodelId: pathToList.submodelId,
      idShortPath: `${pathToList.idShortPath}.${rowIdShort}.${column.idShort}`,
      idShortPathIncludingSubmodel: `${pathToList.idShortPathIncludingSubmodel}.${rowIdShort}.${column.idShort}`,
      parentTablePath: pathToList,
    };
    openTableAtPath(nestedPath, nestedListData);
  }

  const hasParentTable = computed(() => !!pathToList.parentTablePath);

  /** Navigates back up to the parent table this list was drilled into from,
   * re-fetching its current data so the view reflects any changes made
   * elsewhere in the meantime. */
  async function goBackToParentTable() {
    const parentPath = pathToList.parentTablePath;
    if (!parentPath?.submodelId || !parentPath.idShortPath) return;
    const response = await aasNamespace.getSubmodelElementById(
      id,
      parentPath.submodelId,
      parentPath.idShortPath,
    );
    openTableAtPath(parentPath, SubmodelElementListJsonSchema.parse(response.data));
  }

  async function onCreateColumn(
    colData: SubmodelElementSharedRequestDto,
    options: TableModificationParamsDto,
  ) {
    await tableMutations.createColumn(
      colData,
      options,
      mutationDeps,
      translate(`${translatePrefix}.table.errorAddColumn`),
      async (listData) => {
        await navigateBackToListView(pathToList, SubmodelElementListJsonSchema.parse(listData));
      },
    );
  }

  async function onAddColumnToGroup(
    groupIdShort: string,
    colData: SubmodelElementSharedRequestDto,
    options: TableModificationParamsDto,
  ) {
    await tableMutations.addColumnToGroup(
      groupIdShort,
      colData,
      options,
      mutationDeps,
      translate(`${translatePrefix}.table.errorAddColumn`),
      async (listData) => {
        await navigateBackToListView(pathToList, SubmodelElementListJsonSchema.parse(listData));
      },
    );
  }

  async function onModifyTopLevelColumn(formData: SubmodelElementModificationDto, column: Column) {
    await tableMutations.modifyTopLevelColumn(
      column.idShort,
      formData,
      mutationDeps,
      translate(`${translatePrefix}.table.errorEditColumn`),
      async (listData) => {
        await navigateBackToListView(pathToList, SubmodelElementListJsonSchema.parse(listData));
      },
    );
  }

  async function onModifyColumnInGroup(
    groupIdShort: string,
    subColumn: Column,
    formData: SubmodelElementModificationDto,
  ) {
    await tableMutations.modifyColumnInGroup(
      groupIdShort,
      subColumn.idShort,
      formData,
      mutationDeps,
      translate(`${translatePrefix}.table.errorEditColumn`),
      async (listData) => {
        await navigateBackToListView(pathToList, SubmodelElementListJsonSchema.parse(listData));
      },
    );
  }

  async function onRemoveColumn(column: Column) {
    await tableMutations.deleteColumn(
      column.idShort,
      mutationDeps,
      translate(`${translateTablePrefix}.errorRemoveColumn`),
      (listData) => {
        columns.value.splice(
          columns.value.findIndex((c) => c.idShort === column.idShort),
          1,
        );
        updateListData(listData);
      },
    );
  }

  async function onDeleteColumnFromGroup(groupIdShort: string, subColumn: Column) {
    await tableMutations.deleteColumnFromGroup(
      groupIdShort,
      subColumn.idShort,
      mutationDeps,
      translate(`${translateTablePrefix}.errorRemoveColumn`),
      (listData) => {
        const group = columns.value.find((c) => c.idShort === groupIdShort);
        if (group?.children) {
          group.children = group.children.filter((c) => c.idShort !== subColumn.idShort);
        }
        updateListData(listData);
      },
    );
  }

  async function onMoveColumnToGroup(column: Column, groupIdShort: string) {
    await tableMutations.moveColumnToGroup(
      column.idShort,
      groupIdShort,
      mutationDeps,
      translate(`${translateTablePrefix}.errorMoveColumn`),
      (listData) => {
        updateListData(SubmodelElementListJsonSchema.parse(listData));
      },
    );
  }

  async function onReorderColumn(column: Column, position: number, groupIdShort?: string) {
    await tableMutations.reorderColumn(
      column.idShort,
      position,
      mutationDeps,
      translate(`${translateTablePrefix}.errorMoveColumn`),
      (listData) => {
        updateListData(SubmodelElementListJsonSchema.parse(listData));
      },
      groupIdShort,
    );
  }

  async function onCreateGroupFromColumn(
    column: Column,
    groupData: SubmodelElementSharedRequestDto,
  ) {
    await tableMutations.createGroupFromColumn(
      column.idShort,
      groupData,
      mutationDeps,
      translate(`${translateTablePrefix}.errorCreateGroup`),
      (listData) => {
        navigateBackToListView(pathToList, SubmodelElementListJsonSchema.parse(listData));
      },
    );
  }

  async function onAddRow(options: RowMenuOptions) {
    await tableMutations.addRow(
      options,
      mutationDeps,
      translate(`${translateTablePrefix}.errorAddRow`),
      (listData) => {
        updateListData(listData);
      },
    );
  }

  async function onRemoveRow(rowIndex: number) {
    await tableMutations.deleteRow(
      getRowIdShortAtIndexOrFail(rowIndex),
      mutationDeps,
      translate(`${translateTablePrefix}.errorRemoveRow`),
      (listData) => {
        data.value = listData;
        rows.value.splice(rowIndex, 1);
        rowsContext.value.splice(rowIndex, 1);
      },
    );
  }

  /**
   * Resets the values of one row to empty through the regular value endpoints. Cells that open
   * a nested table are skipped: they hold a row count, not a value of their own.
   */
  async function onClearRow(rowIndex: number) {
    const errorMessage = translate(`${translateTablePrefix}.errorEditEntries`);
    const targetIdShort = rows.value[rowIndex]?.idShort;
    const fieldsToClear = flatColumns.value
      .map((column) => column.field)
      .filter(
        (field) =>
          rowsContext.value[rowIndex]?.[field]?.modelType !==
          AasSubmodelElements.SubmodelElementList,
      );
    try {
      // An emptied File cell also gives up the content type of the file it held.
      const rowToClear = rows.value[rowIndex];
      const contextsWithClearedRow = rowsContext.value.map((context, index) =>
        index === rowIndex && rowToClear
          ? withEmptyFileContentType(context, rowToClear, fieldsToClear)
          : context,
      );
      const modifications = rows.value.map((row, index) => {
        if (index !== rowIndex) {
          return convertRowToRequestDto(row, rowsContext.value);
        }
        const cleared = { ...row };
        fieldsToClear.forEach((field) => setFieldValue(cleared, field, null));
        return convertRowToRequestDto(cleared, contextsWithClearedRow);
      });
      const success = await tableMutations.saveRows(modifications, mutationDeps, errorMessage);
      if (success) {
        // Resolve the row by identity: other row actions may have shifted indexes while saving.
        const target = rows.value.find((row) => row.idShort === targetIdShort);
        const contextIndex = rowsContext.value.findIndex(
          (context) => context.idShort === targetIdShort,
        );
        if (target && contextIndex !== -1) {
          // Before the values go: which File cells held a file is read from them.
          rowsContext.value[contextIndex] = withEmptyFileContentType(
            rowsContext.value[contextIndex]!,
            target,
            fieldsToClear,
          );
        }
        if (target) {
          fieldsToClear.forEach((field) => setFieldValue(target, field, null));
        }
      } else {
        errorHandlingStore.logErrorWithNotification(errorMessage);
      }
    } catch (e) {
      errorHandlingStore.logErrorWithNotification(errorMessage, e);
    }
  }

  const menuDeps: TableMenuDeps = {
    translate,
    openDrawer,
    openConfirm,
    pathToList,
    selectedLanguage,
    errorHandlingStore,
    disableRowCreation,
    disableRowDeletion,
    disableRowValueEditing,
    disableColumnCreation,
    disableColumnDeletion,
    disableColumnEditing,
    onCreateColumn,
    onAddColumnToGroup,
    onModifyTopLevelColumn,
    onModifyColumnInGroup,
    onRemoveColumn,
    onDeleteColumnFromGroup,
    onMoveColumnToGroup,
    onReorderColumn,
    onCreateGroupFromColumn,
    onAddRow,
    onRemoveRow,
    onClearRow,
  };

  function buildColumnMenu(options: ColumnMenuOptions) {
    const menu = computeColumnMenu(options, columns.value, menuDeps);
    // `undefined` means the requested column couldn't be resolved — leave the
    // previously displayed menu as-is rather than clearing it.
    if (menu !== undefined) {
      columnMenu.value = menu;
    }
  }

  function buildRowMenu(options: RowMenuOptions) {
    rowMenu.value = computeRowMenu(options, rows.value.length, columns.value.length, menuDeps);
  }

  async function save() {
    return await tableMutations.saveRows(
      rows.value.map((row) => convertRowToRequestDto(row, rowsContext.value)),
      mutationDeps,
      translate(`${translateTablePrefix}.errorEditEntries`),
    );
  }

  async function onCellEditComplete(event: CellEditProps) {
    const { data: rowData, newValue, field, index: editedRowIndex } = event;
    const errorMessage = translate(`${translateTablePrefix}.errorEditEntries`);
    if (resolveFieldValue(rowData, field) !== newValue) {
      try {
        const modifications = rows.value.map((row, index) => {
          if (index === editedRowIndex) {
            const updated = { ...row };
            setFieldValue(updated, field, newValue);
            return convertRowToRequestDto(updated, rowsContext.value);
          }
          return convertRowToRequestDto(row, rowsContext.value);
        });
        const success = await tableMutations.saveRows(modifications, mutationDeps, errorMessage);
        if (success) {
          setFieldValue(rowData, field, newValue);
        } else {
          errorHandlingStore.logErrorWithNotification(errorMessage);
        }
      } catch (e) {
        errorHandlingStore.logErrorWithNotification(errorMessage, e);
      }
    }
  }

  function formatCellValue(value: Value, column: Column) {
    return formatPropertyValue(value, column.plain.valueType, selectedLanguage, timezone);
  }

  function init() {
    convertDataToRows(rows.value, rowsContext.value, initialData);
    convertDataToColumns(columns.value, initialData, selectedLanguage);
  }
  init();

  return {
    rows,
    rowsContext,
    columns,
    flatColumns,
    hasGroups,
    columnMenu,
    rowMenu,
    formatCellValue,
    resolveFieldValue,
    setFieldValue,
    openNestedTable,
    hasParentTable,
    goBackToParentTable,
    save,
    buildColumnMenu,
    buildRowMenu,
    onCellEditComplete,
  };
}
