import type { AasNamespace } from "@open-dpp/api-client";
import {
  AasSubmodelElements,
  AasSubmodelElementsEnum,
  type AccessPermissionRuleResponseDto,
  type AssetAdministrationShellModificationDto,
  type AssetAdministrationShellResponseDto,
  DataTypeDef,
  type DataTypeDefType,
  type DeletePolicyDto,
  type FileRequestDto,
  MultiLanguagePropertyJsonSchema,
  type MultiLanguagePropertyRequestDto,
  KeyTypes,
  KeyTypesEnum,
  type LanguageTextDto,
  type LanguageType,
  type MoveSubmodelElementDto,
  MoveSubmodelElementSchema,
  type PagingParamsDto,
  Permissions,
  type PermissionType,
  PropertyJsonSchema,
  type PropertyRequestDto,
  type SubmodelElementCollectionRequestDto,
  type SubmodelElementListRequestDto,
  type SubmodelElementModificationDto,
  SubmodelElementSchema,
  type SubmodelElementSharedRequestDto,
  type SubmodelElementSharedResponseDto,
  SubmodelElementSharedSchema,
  SubmodelJsonSchema,
  type SubmodelModificationDto,
  type SubmodelRequestDto,
  type SubmodelResponseDto,
} from "@open-dpp/dto";
import type { TreeTableSelectionKeys } from "primevue";
import type { ConfirmationOptions } from "primevue/confirmationoptions";
import type { MenuItem, MenuItemCommandEvent } from "primevue/menuitem";
import type { TreeNode } from "primevue/treenode";
import { computed, type MaybeRefOrGetter, type Ref, ref, shallowRef, toRaw, toValue } from "vue";
import type { IErrorHandlingStore } from "../stores/error.handling.ts";
import type { AasEditorPath, IAasDrawer } from "./aas-drawer.ts";
import { EditorMode, useAasDrawer } from "./aas-drawer.ts";
import type { MediaFileCollectionItem } from "./media-file.ts";
import type { IPagination, PagingResult } from "./pagination.ts";
import { usePagination } from "./pagination.ts";
import { omit } from "lodash";
import { z } from "zod";
import { HTTPCode } from "../stores/http-codes.ts";
import { useAasAbility } from "./aas-ability.ts";
import { useAasGallery } from "./aas-gallery.ts";
import { getVisualType as getVisualTypeHelper } from "../lib/aas-editor.ts";
import { formatPropertyValue } from "../lib/property-value.ts";
import { type IAasMoveDialog, useAasMoveDialog } from "./aas-move-dialog.ts";
import { SCALAR_LEAF_MODEL_TYPES, makeLanguageText } from "../lib/submodel-element.ts";

export interface AasEditorProps {
  id: string;
  aasNamespace: AasNamespace;
  initialSelectedKeys?: string;
  initialCursor?: string;
  changeQueryParams: (params: Record<string, string | undefined>) => void;
  errorHandlingStore: IErrorHandlingStore;
  selectedLanguage: LanguageType;
  translate: (label: string, ...args: unknown[]) => string;
  openConfirm: (option: ConfirmationOptions) => void;
  /** True when nothing may change (archived, or a locked template). */
  isReadOnly: MaybeRefOrGetter<boolean>;
  /** True when the passport's editing is restricted to leaf data values by
   * its template. Unlike `isReadOnly`, this does not block reaching a leaf element's editor
   * (values stay editable) — it only blocks structural changes (create/delete) and locks
   * container/shell editors and permissions, which have no leaf value of their own. */
  isEditingRestrictedToData?: MaybeRefOrGetter<boolean>;
  /** Called after a submodel/submodel-element move succeeds. Moves change idShort
   * paths, which invalidates any data keyed by them (e.g. presentation config)
   * that isn't part of the reloaded shell/submodel payload and must be refetched. */
  onAfterMove?: () => Promise<void> | void;
}

export interface IAasEditor extends IAasDrawer, IPagination, IAasMoveDialog {
  init: () => Promise<void>;
  findTreeNodeByKey: (key: string, children?: TreeNode[]) => TreeNode | undefined;
  displayName: Ref<string>;
  submodels: Ref<TreeNode[]>;
  buildAddSubmodelElementMenu: (node: TreeNode) => void;
  submodelElementsToAdd: Ref<MenuItem[]>;
  buildMoveMenu: (node: TreeNode) => void;
  moveMenuItems: Ref<MenuItem[]>;
  createSubmodel: () => Promise<void>;
  deleteSubmodel: (submodelId: string) => Promise<void>;
  deleteSubmodelElement: (path: AasEditorPath) => Promise<void>;
  loading: Ref<boolean>;
  selectedKeys: Ref<TreeTableSelectionKeys | undefined>;
  selectTreeNode: (key: string) => void;
  openAssetAdministrationShellEditor: () => void;
  aasGalleryFiles: Ref<MediaFileCollectionItem[]>;
  getAccessPermissionRules: () => AccessPermissionRuleResponseDto[];
  modifyShell: (data: AssetAdministrationShellModificationDto) => Promise<void>;
  deletePolicyBySubjectAndObject: (data: DeletePolicyDto) => Promise<void>;
}

export function useAasEditor({
  id,
  aasNamespace,
  initialSelectedKeys,
  initialCursor,
  changeQueryParams,
  errorHandlingStore,
  selectedLanguage,
  translate,
  openConfirm,
  isReadOnly: isReadOnlyInput,
  isEditingRestrictedToData,
  onAfterMove,
}: AasEditorProps): IAasEditor {
  const assetAdministrationShell = ref<AssetAdministrationShellResponseDto | undefined>(undefined);
  const displayName = ref<string>("");
  const submodels = ref<TreeNode[]>([]);
  const selectedKeys = ref<TreeTableSelectionKeys | undefined>(undefined);
  const translatePrefix = "aasEditor";
  const isReadOnly = computed(() => toValue(isReadOnlyInput));
  const isRestrictedToData = computed(() => toValue(isEditingRestrictedToData) ?? false);

  const onHideDrawer = () => {
    selectedKeys.value = undefined;
    changeQueryParams({ edit: undefined });
  };

  function getAccessPermissionRules() {
    return assetAdministrationShell.value?.security.localAccessControl.accessPermissionRules ?? [];
  }

  const { can } = useAasAbility({ getAccessPermissionRules });

  const drawer = useAasDrawer({
    onHideDrawer,
    can,
    isReadOnly,
    isEditingRestrictedToData: isRestrictedToData,
  });

  const loading = ref(false);
  const submodelElementsToAdd = ref<MenuItem[]>([]);
  const moveMenuItems = ref<MenuItem[]>([]);
  const rawSubmodels = shallowRef<SubmodelResponseDto[]>([]);

  const { files: aasGalleryFiles, downloadDefaultThumbnails } = useAasGallery({
    translate,
    errorHandlingStore,
  });

  const fetchSubmodels = async (pagingParams: PagingParamsDto): Promise<PagingResult> => {
    loading.value = true;
    const errorMessage = translate(`${translatePrefix}.errorLoadingSubmodels`);
    try {
      const response = await aasNamespace.getSubmodels(id, pagingParams);
      if (response.status === HTTPCode.OK) {
        rawSubmodels.value = SubmodelJsonSchema.array().parse(response.data.result);
        submodels.value = convertSubmodelsToTree(rawSubmodels.value);
        return response.data;
      } else {
        errorHandlingStore.logErrorWithNotification(errorMessage);
      }
    } catch (e) {
      errorHandlingStore.logErrorWithNotification(errorMessage, e);
    } finally {
      loading.value = false;
    }
    return { paging_metadata: { cursor: null }, result: [] };
  };

  function openAssetAdministrationShellEditor() {
    if (assetAdministrationShell.value) {
      drawer.openDrawer({
        type: KeyTypes.AssetAdministrationShell,
        data: toRaw(assetAdministrationShell.value),
        mode: EditorMode.EDIT,
        title: translate(`common.edit`),
        path: { idShortPathIncludingSubmodel: assetAdministrationShell.value.idShort ?? undefined },
        callback: modifyShell,
      });
    }
  }

  async function modifyShell(data: AssetAdministrationShellModificationDto) {
    const errorMessage = translate(`${translatePrefix}.error`, {
      method: translate("common.edit"),
    });
    if (assetAdministrationShell.value) {
      try {
        const response = await aasNamespace.modifyShell(
          id,
          assetAdministrationShell.value.id,
          data,
        );
        if (response.status === HTTPCode.OK) {
          await updateAssetAdministrationShell(response.data);
          drawer.hideDrawer();
        } else {
          errorHandlingStore.logErrorWithNotification(errorMessage);
        }
      } catch (e) {
        errorHandlingStore.logErrorWithNotification(errorMessage, e);
      }
    }
  }

  const fetchAssetAdministrationShell = async (): Promise<void> => {
    const errorMessage = translate(`${translatePrefix}.errorLoading`);
    try {
      const response = await aasNamespace.getShells(id, { limit: 1 });
      if (response.status === HTTPCode.OK && response.data.result.length > 0) {
        await updateAssetAdministrationShell(response.data.result[0]);
      } else {
        errorHandlingStore.logErrorWithNotification(errorMessage);
      }
    } catch (e) {
      errorHandlingStore.logErrorWithNotification(errorMessage, e);
    }
  };

  async function deletePolicyBySubjectAndObject(data: DeletePolicyDto) {
    const errorMessage = translate(`${translatePrefix}.security.errorManagePolicy`);
    try {
      const response = await aasNamespace.deletePolicyBySubjectAndObject(id, data);
      if (response.status === HTTPCode.NO_CONTENT) {
        await fetchAssetAdministrationShell();
      } else {
        errorHandlingStore.logErrorWithNotification(errorMessage);
      }
    } catch (e) {
      errorHandlingStore.logErrorWithNotification(errorMessage, e);
    }
  }

  async function updateAssetAdministrationShell(
    data: AssetAdministrationShellResponseDto | undefined,
  ) {
    assetAdministrationShell.value = data;
    displayName.value = data?.displayName.find((d) => d.language === selectedLanguage)?.text ?? "";
    if (data) {
      await downloadDefaultThumbnails(data);
    }
  }

  const pagination = usePagination({
    initialCursor,
    limit: 10,
    fetchCallback: fetchSubmodels,
    changeQueryParams,
  });

  const findTreeNodeByKey = (key: string, children?: TreeNode[]): TreeNode | undefined => {
    if (!submodels.value) {
      return undefined;
    }
    const treeNodes = children ?? submodels.value;
    const node = treeNodes.find((n) => n.key === key);
    if (node) {
      return node;
    }
    for (const treeNode of treeNodes) {
      if (treeNode.children && treeNode.children.length > 0) {
        const foundNode = findTreeNodeByKey(key, treeNode.children);
        if (foundNode) {
          return foundNode;
        }
      }
    }
    return undefined;
  };

  async function finalizeApiRequest(response: { status: number }) {
    if (
      response.status === HTTPCode.OK ||
      response.status === HTTPCode.CREATED ||
      response.status === HTTPCode.NO_CONTENT
    ) {
      drawer.hideDrawer();
    }
  }

  async function modifySubmodel(path: AasEditorPath, data: SubmodelModificationDto) {
    if (path.submodelId) {
      const response = await aasNamespace.modifySubmodel(id, path.submodelId, data);
      await finalizeApiRequest(response);
    }
  }

  /** Extracts the value-only payload `modifyValueOfSubmodelElement` expects from the full
   * modification payload the leaf editor's form submits. Only called for `modelType`s in
   * `SCALAR_LEAF_MODEL_TYPES` that also have a working editor — ReferenceElement has no editor
   * component yet, so this is unreachable for it today. */
  function extractLeafValue(modelType: string, data: any): any {
    if (modelType === AasSubmodelElements.File) {
      return { value: data.value, contentType: data.contentType };
    }
    if (modelType === AasSubmodelElements.MultiLanguageProperty) {
      return makeLanguageText(data.value).toValueOnlyRepresentation();
    }
    return data.value;
  }

  async function modifySubmodelElement(
    path: AasEditorPath,
    data: SubmodelElementModificationDto,
    modelType?: string,
  ) {
    if (path.submodelId && path.idShortPath) {
      // While restricted to data, a leaf element's structure/metadata stays frozen but its
      // value stays editable — route through the value-only endpoint instead of the combined
      // one, which is blocked for restricted passports on the backend
      const response =
        toValue(isRestrictedToData) && modelType && SCALAR_LEAF_MODEL_TYPES.includes(modelType)
          ? await aasNamespace.modifyValueOfSubmodelElement(
              id,
              path.submodelId,
              path.idShortPath,
              extractLeafValue(modelType, data),
            )
          : await aasNamespace.modifySubmodelElement(id, path.submodelId, path.idShortPath, data);
      await finalizeApiRequest(response);
    }
  }

  function getEditCallback(node: TreeNode, title: string) {
    const errorMessage = translate(`${translatePrefix}.error`, { method: title });
    if (node.data.modelType === KeyTypes.Submodel) {
      return async (data: any) => {
        try {
          await modifySubmodel(toRaw(node.data.path), data);
        } catch (e) {
          errorHandlingStore.logErrorWithNotification(errorMessage, e);
        }
      };
    } else if (AasSubmodelElementsEnum.safeParse(node.data.modelType).success) {
      return async (data: any) => {
        try {
          await modifySubmodelElement(toRaw(node.data.path), data, node.data.modelType);
        } catch (e) {
          errorHandlingStore.logErrorWithNotification(errorMessage, e);
        }
      };
    }
    return async (_data: any) => {};
  }

  function selectTreeNode(key: string) {
    if (submodels.value) {
      const node = findTreeNodeByKey(key);
      if (!node) {
        errorHandlingStore.logErrorWithNotification("Fails to select node");
        return;
      }
      selectedKeys.value = { [key]: true };

      const title = translate(`${translatePrefix}.edit`, { formItem: node.data.type });
      drawer.openDrawer({
        type: node.data.modelType,
        data: toRaw(node.data.plain),
        title,
        mode: EditorMode.EDIT,
        path: toRaw(node.data.path),
        callback: getEditCallback(node, title),
      });
      changeQueryParams({ edit: key });
    }
  }

  function convertSubmodelElementsToTree(
    submodelIdShort: string,
    pathOfParent: AasEditorPath,
    submodelElements: SubmodelElementSharedResponseDto[],
  ) {
    return submodelElements.map((submodelElement): TreeNode => {
      const key = pathOfParent.idShortPath
        ? `${pathOfParent.idShortPath}.${submodelElement.idShort}`
        : `${submodelIdShort}.${submodelElement.idShort}`;
      const idShortPath = pathOfParent.idShortPath
        ? `${pathOfParent.idShortPath}.${submodelElement.idShort}`
        : submodelElement.idShort;
      const idShortPathIncludingSubmodel = `${submodelIdShort}.${idShortPath}`;
      const path = {
        submodelId: pathOfParent.submodelId,
        idShortPath,
        idShortPathIncludingSubmodel,
      };

      const canHaveChildren = submodelElementCanHaveChildren(submodelElement);
      const children = getChildrenOfSubmodelElement(submodelElement);
      const actions = evaluateActions(canHaveChildren, idShortPathIncludingSubmodel);
      return {
        key,
        data: {
          type: getVisualType(submodelElement),
          value: actions.read.enabled ? getDisplayValue(submodelElement) : undefined,
          label: translateDisplayName(submodelElement.displayName) ?? submodelElement.idShort,
          modelType: submodelElement.modelType,
          plain: submodelElement,
          actions,
          path,
        },
        children: children
          ? convertSubmodelElementsToTree(submodelIdShort, path, children)
          : undefined,
      };
    });
  }

  // Only a Property and a multi-language property have a value to show in the tree. A Property
  // is formatted as in the table editor, but a missing value shows nothing instead of "N/A". A
  // blank string counts as missing, because a blank Double would otherwise be formatted as "0".
  function getDisplayValue(submodelElement: SubmodelElementSharedResponseDto): string | undefined {
    if (submodelElement.modelType === AasSubmodelElements.MultiLanguageProperty) {
      const { value } = MultiLanguagePropertyJsonSchema.pick({ value: true }).parse(
        submodelElement,
      );
      // A blank text must not hide a filled one of another language.
      const filled = value.filter(({ text }) => text.trim() !== "");
      return makeLanguageText(filled).toDisplayText(selectedLanguage) || undefined;
    }
    if (submodelElement.modelType !== AasSubmodelElements.Property) {
      return undefined;
    }
    const { value, valueType } = PropertyJsonSchema.pick({ value: true, valueType: true }).parse(
      submodelElement,
    );
    if (value === null || value === undefined || value.trim() === "") {
      return undefined;
    }
    return formatPropertyValue(value, valueType, selectedLanguage);
  }

  function translateDisplayName(displayName: LanguageTextDto[]): string | undefined {
    return displayName.find((d) => d.language === selectedLanguage)?.text;
  }

  function getVisualType(submodelBase: SubmodelElementSharedResponseDto): string {
    const valueType =
      submodelBase.modelType === AasSubmodelElements.Property
        ? PropertyJsonSchema.pick({ valueType: true }).parse(submodelBase).valueType
        : undefined;
    return getVisualTypeHelper(KeyTypesEnum.parse(submodelBase.modelType), valueType, translate);
  }

  function submodelElementCanHaveChildren(
    submodelElement: SubmodelElementSharedResponseDto,
  ): boolean {
    return submodelElement.modelType === AasSubmodelElements.SubmodelElementCollection;
  }

  function getChildrenOfSubmodelElement(
    submodelElement: SubmodelElementSharedResponseDto,
  ): SubmodelElementSharedResponseDto[] | undefined {
    const ChildrenParser = z.object({ value: SubmodelElementSharedSchema.array() });
    if (submodelElementCanHaveChildren(submodelElement)) {
      return ChildrenParser.parse(submodelElement).value;
    }
    return undefined;
  }

  function evaluateActions(createVisible: boolean, idShortPathIncludingSubmodel: string) {
    const missingPermissionMsg = translate(`${translatePrefix}.security.missingPermission`);
    const readOnlyMsg = translate(`${translatePrefix}.security.readOnlyTooltip`);
    const labels = {
      [Permissions.Read]: "view",
      [Permissions.Edit]: "edit",
      [Permissions.Delete]: "remove",
      [Permissions.Create]: "add",
    };
    // Structural mutations (create/delete a tree node) are frozen while restricted to data,
    // same as while archived — but unlike archived, "edit" stays reachable so a leaf
    // element's value can still be edited (the drawer opened via "edit" locks everything
    // except the value field for leaf types; see PropertyEditor.vue/FileEditor.vue).
    const isStructurallyBlocked = (permission: PermissionType) =>
      (permission === Permissions.Create || permission === Permissions.Delete) &&
      toValue(isRestrictedToData);
    const visible = (permission: PermissionType) => {
      if (toValue(isReadOnly) && permission !== Permissions.Read) {
        return false;
      }
      if (isStructurallyBlocked(permission)) {
        return false;
      }
      if (permission === Permissions.Create) {
        return createVisible;
      }
      if (permission === Permissions.Edit) {
        return can(permission, idShortPathIncludingSubmodel);
      }
      return true;
    };
    // Only Read can be both visible and archived at once (see visible() above) — every other
    // permission that's blocked (archived or structurally-blocked) is hidden entirely, so its
    // tooltip is never rendered and doesn't need a "why" message here.
    const blockedTooltip = () => (toValue(isReadOnly) ? readOnlyMsg : undefined);
    const actions = Object.values(Permissions).reduce(
      (
        acc: Record<string, { visible: boolean; enabled: boolean; tooltip: string }>,
        permission,
      ) => {
        acc[permission.toLowerCase()] = {
          visible: visible(permission),
          enabled:
            (!toValue(isReadOnly) || permission === Permissions.Read) &&
            !isStructurallyBlocked(permission) &&
            can(permission, idShortPathIncludingSubmodel),
          tooltip:
            blockedTooltip() ??
            (can(permission, idShortPathIncludingSubmodel)
              ? translate(`common.${labels[permission]}`)
              : missingPermissionMsg),
        };
        return acc;
      },
      {},
    );
    // Move is a structural action gated by the same permission as Edit — but unlike Edit, it
    // must be hidden while restricted to data (moving changes tree structure, it isn't a leaf
    // value edit like the drawer Edit opens), so it can't just reuse actions.edit as-is.
    const canMove = can(Permissions.Edit, idShortPathIncludingSubmodel);
    const moveBlocked = toValue(isReadOnly) || toValue(isRestrictedToData);
    actions.move = {
      visible: !moveBlocked && canMove,
      enabled: !moveBlocked && canMove,
      tooltip: blockedTooltip() ?? (canMove ? translate("common.move") : missingPermissionMsg),
    };
    return actions;
  }

  function convertSubmodelsToTree(submodels: SubmodelResponseDto[]) {
    return submodels.map((submodel: SubmodelResponseDto) => ({
      key: submodel.id,
      data: {
        label: translateDisplayName(submodel.displayName) ?? submodel.idShort,
        type: getVisualType({ modelType: KeyTypes.Submodel, ...submodel }),
        modelType: KeyTypes.Submodel,
        plain: omit(submodel, "submodelElements"),
        actions: evaluateActions(true, submodel.idShort),
        path: {
          submodelId: submodel.id,
          idShortPathIncludingSubmodel: submodel.idShort,
        },
      },
      children: convertSubmodelElementsToTree(
        submodel.idShort,
        { submodelId: submodel.id },
        submodel.submodelElements,
      ),
    }));
  }

  const buildAddSubmodelElementMenu = (node: TreeNode) => {
    const path = toRaw(node.data.path);
    function buildPropertyEntry(label: string, icon: string, valueType: DataTypeDefType) {
      return {
        label,
        icon,
        command: (_event: MenuItemCommandEvent) => {
          drawer.openDrawer({
            type: KeyTypes.Property,
            data: { valueType },
            mode: EditorMode.CREATE,
            title: label,
            path,
            callback: async (data: PropertyRequestDto) => createProperty(path, data, label),
          });
        },
      };
    }

    submodelElementsToAdd.value = [
      buildPropertyEntry(
        translate(`${translatePrefix}.textField`),
        "icon-[mingcute--align-left-line]",
        DataTypeDef.String,
      ),
      {
        label: translate(`${translatePrefix}.multiLanguageTextField`),
        icon: "icon-[mingcute--translate-2-line]",
        command: (_event: MenuItemCommandEvent) => {
          drawer.openDrawer({
            type: KeyTypes.MultiLanguageProperty,
            data: {},
            mode: EditorMode.CREATE,
            title: translate(`${translatePrefix}.multiLanguageTextField`),
            path,
            callback: async (data: MultiLanguagePropertyRequestDto) =>
              createMultiLanguageProperty(path, data),
          });
        },
      },
      buildPropertyEntry(
        translate(`${translatePrefix}.numberField`),
        "icon-[mingcute--counter-line]",
        DataTypeDef.Double,
      ),
      buildPropertyEntry(
        translate(`${translatePrefix}.booleanField`),
        "icon-[mingcute--checkbox-line]",
        DataTypeDef.Boolean,
      ),
      buildPropertyEntry(
        translate(`${translatePrefix}.dateField`),
        "icon-[mingcute--calendar-line]",
        DataTypeDef.Date,
      ),
      buildPropertyEntry(
        translate(`${translatePrefix}.dateTimeField`),
        "icon-[mingcute--calendar-time-add-line]",
        DataTypeDef.DateTime,
      ),
      buildPropertyEntry(
        translate(`${translatePrefix}.link`),
        "icon-[mingcute--link-line]",
        DataTypeDef.AnyUri,
      ),
      {
        label: translate(`${translatePrefix}.file`),
        icon: "icon-[mingcute--file-new-line]",
        command: (_event: MenuItemCommandEvent) => {
          drawer.openDrawer({
            type: KeyTypes.File,
            data: {},
            mode: EditorMode.CREATE,
            title: translate(`${translatePrefix}.file`),
            path,
            callback: async (data: FileRequestDto) => createFile(path, data),
          });
        },
      },
      {
        label: translate(`${translatePrefix}.submodelElementCollection`),
        icon: "icon-[mingcute--new-folder-line]",
        command: (_event: MenuItemCommandEvent) => {
          drawer.openDrawer({
            type: KeyTypes.SubmodelElementCollection,
            data: {},
            mode: EditorMode.CREATE,
            title: translate(`${translatePrefix}.submodelElementCollection`),
            path,
            callback: async (data: SubmodelElementCollectionRequestDto) =>
              createSubmodelElementCollection(path, data),
          });
        },
      },
      {
        label: translate(`${translatePrefix}.submodelElementList`),
        icon: "icon-[mingcute--table-2-line]",
        command: (_event: MenuItemCommandEvent) => {
          drawer.openDrawer({
            type: KeyTypes.SubmodelElementList,
            data: {},
            mode: EditorMode.CREATE,
            title: translate(`${translatePrefix}.submodelElementList`),
            path,
            callback: async (data: SubmodelElementListRequestDto) =>
              createSubmodelElementList(path, data),
          });
        },
      },
    ];
  };

  const createSubmodel = async () => {
    async function createCallback(data: SubmodelRequestDto) {
      const response = await aasNamespace.createSubmodel(id, data);
      await fetchAssetAdministrationShell();
      await finalizeApiRequest(response);
    }
    drawer.openDrawer({
      type: KeyTypes.Submodel,
      data: {},
      title: translate(`${translatePrefix}.addSubmodel`),
      mode: EditorMode.CREATE,
      path: {},
      callback: createCallback,
    });
  };

  async function deleteSubmodelElement(path: AasEditorPath) {
    const removeLabel = translate("common.remove");
    const cancelLabel = translate("common.cancel");
    openConfirm({
      message: translate(`${translatePrefix}.removeSubmodelElement`),
      header: removeLabel,
      icon: "icon-[mingcute--information-line]",
      rejectLabel: cancelLabel,
      rejectProps: {
        label: cancelLabel,
        severity: "secondary",
        outlined: true,
      },
      acceptProps: {
        label: removeLabel,
        severity: "danger",
      },
      accept: async () => {
        try {
          if (path.submodelId && path.idShortPath) {
            const response = await aasNamespace.deleteSubmodelElementById(
              id,
              path.submodelId,
              path.idShortPath,
            );
            await finalizeApiRequest({ status: response.status });
            await pagination.reloadCurrentPage();
          }
        } catch (error: unknown) {
          errorHandlingStore.logErrorWithNotification(
            translate(`${translatePrefix}.errorRemoveSubmodelElement`),
            error,
          );
        }
      },
    });
  }

  async function deleteSubmodel(submodelId: string) {
    const removeLabel = translate("common.remove");
    const cancelLabel = translate("common.cancel");
    openConfirm({
      message: translate(`${translatePrefix}.removeSubmodel`),
      header: removeLabel,
      icon: "icon-[mingcute--information-line]",
      rejectLabel: cancelLabel,
      rejectProps: {
        label: cancelLabel,
        severity: "secondary",
        outlined: true,
      },
      acceptProps: {
        label: removeLabel,
        severity: "danger",
      },
      accept: async () => {
        try {
          const response = await aasNamespace.deleteSubmodelById(id, submodelId);
          await finalizeApiRequest({ status: response.status });
          await pagination.reloadCurrentPage();
        } catch (error: unknown) {
          errorHandlingStore.logErrorWithNotification(
            translate(`${translatePrefix}.errorRemoveSubmodel`),
            error,
          );
        }
      },
    });
  }

  /** Finds the ordered list of siblings a node belongs to, and its index within
   * them, by walking the tree — the node's own siblings are whichever array
   * (top-level `submodels`, or some ancestor's `children`) actually contains it. */
  function findSiblingsAndIndex(
    key: string,
    nodes: TreeNode[] = submodels.value,
  ): { siblings: TreeNode[]; index: number } | undefined {
    const index = nodes.findIndex((n) => n.key === key);
    if (index !== -1) {
      return { siblings: nodes, index };
    }
    for (const node of nodes) {
      if (node.children && node.children.length > 0) {
        const found = findSiblingsAndIndex(key, node.children);
        if (found) return found;
      }
    }
    return undefined;
  }

  async function moveSubmodelElementTo(path: AasEditorPath, options: MoveSubmodelElementDto) {
    try {
      if (path.submodelId && path.idShortPath) {
        const response = await aasNamespace.moveSubmodelElement(
          id,
          path.submodelId,
          path.idShortPath,
          MoveSubmodelElementSchema.parse(options),
        );
        await finalizeApiRequest({ status: response.status });
        // The move can change idShort paths, so anything keyed by them
        // (access permission rules, presentation config) must be refetched.
        await Promise.all([
          pagination.reloadCurrentPage(),
          fetchAssetAdministrationShell(),
          onAfterMove?.(),
        ]);
      }
    } catch (error: unknown) {
      errorHandlingStore.logErrorWithNotification(
        translate(`${translatePrefix}.errorMoveSubmodelElement`),
        error,
      );
    }
  }

  async function moveSubmodelTo(submodelId: string, position: number) {
    try {
      const response = await aasNamespace.moveSubmodel(id, submodelId, { position });
      await finalizeApiRequest({ status: response.status });
      await Promise.all([
        pagination.reloadCurrentPage(),
        fetchAssetAdministrationShell(),
        onAfterMove?.(),
      ]);
    } catch (error: unknown) {
      errorHandlingStore.logErrorWithNotification(
        translate(`${translatePrefix}.errorMoveSubmodel`),
        error,
      );
    }
  }

  const moveDialog = useAasMoveDialog({
    rawSubmodels,
    errorHandlingStore,
    translate,
    moveSubmodelElementTo,
  });

  function buildMoveMenu(node: TreeNode) {
    const moveUpLabel = translate("common.moveUp");
    const moveDownLabel = translate("common.moveDown");

    if (node.data.modelType === KeyTypes.Submodel) {
      const pageIndex = submodels.value.findIndex((n) => n.key === node.key);
      if (pageIndex === -1) {
        moveMenuItems.value = [];
        return;
      }
      const absolutePosition = pagination.currentPage.value.from + pageIndex;
      const canMoveUp = pageIndex > 0 || pagination.hasPrevious.value;
      const canMoveDown = pageIndex < submodels.value.length - 1 || pagination.hasNext.value;
      moveMenuItems.value = [
        {
          label: moveUpLabel,
          icon: "icon-[mingcute--arrow-up-line]",
          disabled: !canMoveUp,
          command: async () => {
            await moveSubmodelTo(node.key as string, absolutePosition - 1);
          },
        },
        {
          label: moveDownLabel,
          icon: "icon-[mingcute--arrow-down-line]",
          disabled: !canMoveDown,
          command: async () => {
            await moveSubmodelTo(node.key as string, absolutePosition + 1);
          },
        },
      ];
      return;
    }

    const found = findSiblingsAndIndex(node.key as string);
    if (!found) {
      moveMenuItems.value = [];
      return;
    }
    const { siblings, index } = found;
    const path = toRaw(node.data.path) as AasEditorPath;
    moveMenuItems.value = [
      {
        label: moveUpLabel,
        icon: "icon-[mingcute--arrow-up-line]",
        disabled: index <= 0,
        command: async () => {
          await moveSubmodelElementTo(path, { position: index - 1 });
        },
      },
      {
        label: moveDownLabel,
        icon: "icon-[mingcute--arrow-down-line]",
        disabled: index >= siblings.length - 1,
        command: async () => {
          await moveSubmodelElementTo(path, { position: index + 1 });
        },
      },
      // Omitted rather than disabled when there's nothing to move into (e.g.
      // the element has no sibling/ancestor containers besides its own
      // current parent) — a picker with no valid target would be dead weight.
      ...(moveDialog.hasMoveToTarget(path)
        ? [
            {
              label: translate("common.moveTo"),
              icon: "icon-[mingcute--entrance-line]",
              command: () => {
                moveDialog.openMoveToDialog(path);
              },
            },
          ]
        : []),
    ];
  }

  async function createSubmodelElementList(
    path: AasEditorPath,
    data: SubmodelElementListRequestDto,
  ) {
    await createSubmodelElement(
      path,
      { modelType: AasSubmodelElements.SubmodelElementList, ...data },
      "submodelElementList",
      true,
    );
  }

  async function createSubmodelElementCollection(
    path: AasEditorPath,
    data: SubmodelElementCollectionRequestDto,
  ) {
    await createSubmodelElement(
      path,
      { modelType: AasSubmodelElements.SubmodelElementCollection, ...data },
      "submodelElementCollection",
    );
  }

  async function createFile(path: AasEditorPath, data: FileRequestDto) {
    await createSubmodelElement(path, { modelType: AasSubmodelElements.File, ...data }, "file");
  }

  async function createMultiLanguageProperty(
    path: AasEditorPath,
    data: MultiLanguagePropertyRequestDto,
  ) {
    await createSubmodelElement(
      path,
      { modelType: AasSubmodelElements.MultiLanguageProperty, ...data },
      translate(`${translatePrefix}.multiLanguageTextField`),
    );
  }

  async function createProperty(path: AasEditorPath, data: PropertyRequestDto, label: string) {
    await createSubmodelElement(path, { modelType: AasSubmodelElements.Property, ...data }, label);
  }

  async function createSubmodelElement(
    path: AasEditorPath,
    data: SubmodelElementSharedRequestDto,
    label: string,
    selectSubmodelElementAfterCreation: boolean = false,
  ) {
    const errorMessage = translate(`${translatePrefix}.error`, {
      method: translate(`${translatePrefix}.creation`, {
        formItem: label,
      }),
    });
    try {
      if (path.submodelId) {
        const requestBody = SubmodelElementSchema.parse({ ...data });
        const response = path.idShortPath
          ? await aasNamespace.createSubmodelElementAtIdShortPath(
              id,
              path.submodelId!,
              path.idShortPath,
              requestBody,
            )
          : await aasNamespace.createSubmodelElement(id, path.submodelId!, requestBody);
        await finalizeApiRequest(response);

        if (selectSubmodelElementAfterCreation) {
          await pagination.reloadCurrentPage();
          const submodelIdShort =
            submodels.value.find((n) => n.key === path.submodelId)?.data.plain.idShort ?? "";
          const key = path.idShortPath
            ? `${path.idShortPath}.${data.idShort}`
            : `${submodelIdShort}.${data.idShort}`;
          selectTreeNode(key);
        }
      } else {
        errorHandlingStore.logErrorWithNotification(errorMessage);
      }
    } catch (e) {
      errorHandlingStore.logErrorWithNotification(errorMessage, e);
    }
  }

  async function init() {
    await fetchAssetAdministrationShell();
    await pagination.nextPage();
    if (initialSelectedKeys) {
      selectTreeNode(initialSelectedKeys);
    }
  }

  return {
    aasGalleryFiles,
    displayName,
    init,
    submodels,
    submodelElementsToAdd,
    openAssetAdministrationShellEditor,
    buildAddSubmodelElementMenu,
    buildMoveMenu,
    moveMenuItems,
    ...moveDialog,
    createSubmodel,
    deletePolicyBySubjectAndObject,
    deleteSubmodel,
    deleteSubmodelElement,
    findTreeNodeByKey,
    loading,
    selectedKeys,
    selectTreeNode,
    ...pagination,
    ...drawer,
    getAccessPermissionRules,
    modifyShell,
  };
}
