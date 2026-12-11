import type {
  AssetAdministrationShellResponseDto,
  FileResponseDto,
  KeyTypes,
  MultiLanguagePropertyResponseDto,
  PermissionType,
  PropertyResponseDto,
  SubmodelElementCollectionResponseDto,
  SubmodelElementListResponseDto,
  SubmodelElementResponseDto,
  SubmodelResponseDto,
} from "@open-dpp/dto";
import {
  AasSubmodelElements,
  AssetAdministrationShellJsonSchema,
  FileJsonSchema,
  KeyTypes as AasKeyTypes,
  MultiLanguagePropertyJsonSchema,
  Permissions,
  PropertyJsonSchema,
  SubmodelElementCollectionJsonSchema,
  SubmodelElementListJsonSchema,
  SubmodelElementSchema,
  SubmodelJsonSchema,
  ValueTypeSchema,
} from "@open-dpp/dto";
import {
  type Component,
  computed,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
  ref,
  toValue,
} from "vue";
import { z } from "zod";
import AssetAdministrationShellEditor from "../components/aas/AssetAdministrationShellEditor.vue";
import ColumnCreateEditor from "../components/aas/ColumnCreateEditor.vue";
import ColumnEditor from "../components/aas/ColumnEditor.vue";
import FileCreateEditor from "../components/aas/FileCreateEditor.vue";
import FileEditor from "../components/aas/FileEditor.vue";
import MultiLanguagePropertyCreateEditor from "../components/aas/MultiLanguagePropertyCreateEditor.vue";
import MultiLanguagePropertyEditor from "../components/aas/MultiLanguagePropertyEditor.vue";
import PropertyCreateEditor from "../components/aas/PropertyCreateEditor.vue";
import PropertyEditor from "../components/aas/PropertyEditor.vue";
import SubmodelCreateEditor from "../components/aas/SubmodelCreateEditor.vue";
import SubmodelEditor from "../components/aas/SubmodelEditor.vue";
import SubmodelElementCollectionCreateEditor from "../components/aas/SubmodelElementCollectionCreateEditor.vue";
import SubmodelElementCollectionEditor from "../components/aas/SubmodelElementCollectionEditor.vue";
import SubmodelElementListCreateEditor from "../components/aas/SubmodelElementListCreateEditor.vue";
import SubmodelElementListEditor from "../components/aas/SubmodelElementListEditor.vue";
import { SCALAR_LEAF_MODEL_TYPES } from "../lib/submodel-element.ts";

export type AssetAdministrationShellEditorProps = AssetAdministrationShellResponseDto;

export type SubmodelEditorProps = SubmodelResponseDto;
const SubmodelBaseCreatePropsSchema = z.object({});
export type SubmodelCreateEditorProps = z.infer<typeof SubmodelBaseCreatePropsSchema>;

export type SubmodelElementCollectionCreateEditorProps = z.infer<
  typeof SubmodelBaseCreatePropsSchema
>;

export type SubmodelElementListCreateEditorProps = z.infer<typeof SubmodelBaseCreatePropsSchema>;

export type FileCreateEditorProps = z.infer<typeof SubmodelBaseCreatePropsSchema>;
export type FileEditorProps = FileResponseDto;

export type MultiLanguagePropertyCreateEditorProps = z.infer<typeof SubmodelBaseCreatePropsSchema>;
export type MultiLanguagePropertyEditorProps = MultiLanguagePropertyResponseDto;

const PropertyCreateEditorPropsSchema = z.object({
  valueType: ValueTypeSchema,
});
export type PropertyEditorProps = PropertyResponseDto;
export type PropertyCreateEditorProps = z.infer<typeof PropertyCreateEditorPropsSchema>;

export type SubmodelElementCollectionEditorProps = SubmodelElementCollectionResponseDto;
export type SubmodelElementListEditorProps = SubmodelElementListResponseDto;

export const ColumnCreateEditorPropsSchema = z.discriminatedUnion("modelType", [
  z.object({ modelType: z.literal(AasSubmodelElements.Property), valueType: ValueTypeSchema }),
  z.object({ modelType: z.literal(AasSubmodelElements.File), contentType: z.string() }),
  z.object({ modelType: z.literal(AasSubmodelElements.MultiLanguageProperty) }),
  z.object({ modelType: z.literal(AasSubmodelElements.SubmodelElementCollection) }),
  z.object({
    modelType: z.literal(AasSubmodelElements.SubmodelElementList),
    typeValueListElement: z.literal(AasSubmodelElements.SubmodelElementCollection),
  }),
]);
export type ColumnCreateEditorProps = z.infer<typeof ColumnCreateEditorPropsSchema>;
export type ColumnEditorProps = SubmodelElementResponseDto;

export const EditorMode = {
  CREATE: "CREATE",
  EDIT: "EDIT",
} as const;
export const EditorModeEnum = z.enum(EditorMode);
export type EditorModeType = z.infer<typeof EditorModeEnum>;
export const ColumnEditorKey = "Column";

interface EditorDataMap {
  [EditorMode.CREATE]: {
    [AasKeyTypes.Submodel]: SubmodelCreateEditorProps;
    [AasKeyTypes.Property]: PropertyCreateEditorProps;
    [AasKeyTypes.SubmodelElementCollection]: SubmodelElementCollectionCreateEditorProps;
    [AasKeyTypes.SubmodelElementList]: SubmodelElementListCreateEditorProps;
    [AasKeyTypes.File]: FileCreateEditorProps;
    [AasKeyTypes.MultiLanguageProperty]: MultiLanguagePropertyCreateEditorProps;
    [ColumnEditorKey]: ColumnCreateEditorProps;
    [AasKeyTypes.AssetAdministrationShell]: null;
  };
  [EditorMode.EDIT]: {
    [AasKeyTypes.Submodel]: SubmodelEditorProps;
    [AasKeyTypes.Property]: PropertyEditorProps;
    [AasKeyTypes.SubmodelElementCollection]: SubmodelElementCollectionEditorProps;
    [AasKeyTypes.SubmodelElementList]: SubmodelElementListEditorProps;
    [AasKeyTypes.File]: FileEditorProps;
    [AasKeyTypes.MultiLanguageProperty]: MultiLanguagePropertyEditorProps;
    [ColumnEditorKey]: ColumnEditorProps;
    [AasKeyTypes.AssetAdministrationShell]: AssetAdministrationShellEditorProps;
  };
}

export type EditorType =
  | typeof KeyTypes.Submodel
  | typeof AasKeyTypes.Property
  | typeof AasKeyTypes.File
  | typeof AasKeyTypes.MultiLanguageProperty
  | typeof AasKeyTypes.SubmodelElementCollection
  | typeof AasKeyTypes.SubmodelElementList
  | typeof AasKeyTypes.AssetAdministrationShell
  | "Column";

export interface AasEditorPath {
  submodelId?: string;
  idShortPath?: string;
  idShortPathIncludingSubmodel?: string;
  /** Set when this path was reached by drilling into a Table column's cell
   * — lets the nested SubmodelElementListEditor navigate back up. */
  parentTablePath?: AasEditorPath;
}

type callbackType = (data: any) => Promise<void>;

export type OpenDrawerCallback<K extends EditorType, M extends EditorModeType> = (config: {
  type: K;
  data: EditorDataMap[M][K];
  title: string;
  mode: M;
  path: AasEditorPath;
  callback?: callbackType;
}) => void;
interface AasDrawerProps {
  onHideDrawer: () => void;
  isReadOnly?: MaybeRefOrGetter<boolean>;
  /** Passport-only: true when editing is restricted to leaf data values. Unlike
   * `isReadOnly`, this only hides the Save button for editors with no leaf value of
   * their own (container/shell/column types) — a Property/File editor's Save stays
   * available since the value field remains editable while restricted. */
  isEditingRestrictedToData?: MaybeRefOrGetter<boolean>;
  can: (action: PermissionType, object: string) => boolean;
}

export type EditorVNodeType = {
  component: Component | undefined;
  props: { path: AasEditorPath; data: any | null; callback: callbackType | null };
} | null;

export interface IAasDrawer {
  openDrawer: OpenDrawerCallback<EditorType, "CREATE" | "EDIT">;
  hideDrawer: () => void;
  drawerHeader: Ref<string>;
  drawerVisible: Ref<boolean>;
  editorVNode: ComputedRef<EditorVNodeType>;
  saveButtonIsVisible: Ref<boolean>;
}

export function useAasDrawer({
  onHideDrawer,
  can,
  isReadOnly,
  isEditingRestrictedToData,
}: AasDrawerProps): IAasDrawer {
  const drawerHeader = ref<string>("");
  const drawerVisible = ref(false);
  const activeEditor = ref<EditorType | null>(null);
  const activeMode = ref<EditorModeType>(EditorMode.EDIT);
  const activeData = ref<any | null>(null);
  const activePath = ref<AasEditorPath>({ idShortPath: "", idShortPathIncludingSubmodel: "" });
  const activeCallback = ref<callbackType | null>(null);
  const saveButtonIsVisible = ref(true);

  const openDrawer: OpenDrawerCallback<EditorType, EditorModeType> = ({
    type,
    data,
    title,
    mode,
    path,
    callback,
  }) => {
    activeEditor.value = type;
    activeData.value = structuredClone(data);
    activeMode.value = structuredClone(mode);
    activePath.value = structuredClone(path);
    activeCallback.value = callback ?? null;
    drawerHeader.value = title;
    drawerVisible.value = true;

    if (toValue(isReadOnly)) {
      saveButtonIsVisible.value = false;
    } else if (
      toValue(isEditingRestrictedToData) &&
      !SCALAR_LEAF_MODEL_TYPES.includes(activeEditor.value)
    ) {
      // Restricted-to-data has no leaf value to save for container/shell/column
      // editors, same as archived — but a Property/File editor's value stays
      // editable, so its Save button must not be hidden here.
      saveButtonIsVisible.value = false;
    } else if (
      activeEditor.value === AasKeyTypes.AssetAdministrationShell ||
      activeEditor.value === ColumnEditorKey
    ) {
      saveButtonIsVisible.value = true;
    } else {
      saveButtonIsVisible.value = activePath.value.idShortPathIncludingSubmodel
        ? can(Permissions.Edit, activePath.value.idShortPathIncludingSubmodel)
        : true;
    }
  };

  const Editors: Record<
    EditorModeType,
    Record<EditorType, { parse: (data: any) => void; component: any } | null>
  > = {
    [EditorMode.CREATE]: {
      [AasKeyTypes.Submodel]: {
        component: SubmodelCreateEditor,
        parse: (data) => SubmodelBaseCreatePropsSchema.parse(data),
      },
      [AasKeyTypes.Property]: {
        component: PropertyCreateEditor,
        parse: (data) => PropertyCreateEditorPropsSchema.parse(data),
      },
      [AasKeyTypes.SubmodelElementCollection]: {
        component: SubmodelElementCollectionCreateEditor,
        parse: (data) => SubmodelBaseCreatePropsSchema.parse(data),
      },
      [AasKeyTypes.SubmodelElementList]: {
        component: SubmodelElementListCreateEditor,
        parse: (data) => SubmodelBaseCreatePropsSchema.parse(data),
      },
      [AasKeyTypes.File]: {
        component: FileCreateEditor,
        parse: (data) => SubmodelBaseCreatePropsSchema.parse(data),
      },
      [AasKeyTypes.MultiLanguageProperty]: {
        component: MultiLanguagePropertyCreateEditor,
        parse: (data) => SubmodelBaseCreatePropsSchema.parse(data),
      },
      [ColumnEditorKey]: {
        component: ColumnCreateEditor,
        parse: (data) => ColumnCreateEditorPropsSchema.parse(data),
      },
      [AasKeyTypes.AssetAdministrationShell]: null,
    },
    [EditorMode.EDIT]: {
      [AasKeyTypes.Submodel]: {
        component: SubmodelEditor,
        parse: (data) => SubmodelJsonSchema.parse(data),
      },
      [AasKeyTypes.Property]: {
        component: PropertyEditor,
        parse: (data) => PropertyJsonSchema.parse(data),
      },
      [AasKeyTypes.SubmodelElementCollection]: {
        component: SubmodelElementCollectionEditor,
        parse: (data) => SubmodelElementCollectionJsonSchema.parse(data),
      },
      [AasKeyTypes.SubmodelElementList]: {
        component: SubmodelElementListEditor,
        parse: (data) => SubmodelElementListJsonSchema.parse(data),
      },
      [AasKeyTypes.File]: {
        component: FileEditor,
        parse: (data) => FileJsonSchema.parse(data),
      },
      [AasKeyTypes.MultiLanguageProperty]: {
        component: MultiLanguagePropertyEditor,
        parse: (data) => MultiLanguagePropertyJsonSchema.parse(data),
      },
      [ColumnEditorKey]: {
        component: ColumnEditor,
        parse: (data) => SubmodelElementSchema.parse(data),
      },
      [AasKeyTypes.AssetAdministrationShell]: {
        component: AssetAdministrationShellEditor,
        parse: (data) => AssetAdministrationShellJsonSchema.parse(data),
      },
    },
  };

  const editorVNode = computed<EditorVNodeType>(() => {
    if (!activeEditor.value || !activeData.value) return null;
    const foundEditor = Editors[activeMode.value]?.[activeEditor.value];
    if (!foundEditor) {
      throw new Error(
        `Editor not supported for type "${activeEditor.value}" in mode "${activeMode.value}"`,
      );
    }

    const parsed = foundEditor.parse(activeData.value);
    const data =
      activeMode.value === EditorMode.EDIT &&
      parsed &&
      typeof parsed === "object" &&
      !("modelType" in (parsed as object))
        ? { ...(parsed as object), modelType: activeEditor.value }
        : parsed;

    return {
      component: foundEditor.component,
      props: {
        path: activePath.value,
        data,
        callback: activeCallback.value,
      },
    };
  });

  const hideDrawer = () => {
    drawerVisible.value = false;
    onHideDrawer();
  };

  return { openDrawer, hideDrawer, drawerHeader, drawerVisible, editorVNode, saveButtonIsVisible };
}
