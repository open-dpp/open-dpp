import {
  MultiLanguagePropertyJsonSchema,
  AasSubmodelElements,
  type AssetAdministrationShellResponseDto,
  AssetKind,
  DataTypeDef,
  KeyTypes,
  Language,
  MemberRoleDto,
  ReferenceTypes,
  SubmodelElementCollectionJsonSchema,
  SubmodelElementSchema,
  type SubmodelResponseDto,
  UserRoleDto,
} from "@open-dpp/dto";
import type { ConfirmationOptions } from "primevue/confirmationoptions";
import type { MenuItem, MenuItemCommandEvent } from "primevue/menuitem";
import type { Component } from "vue";
import { defineComponent } from "vue";
import type { AasEditorProps, IAasEditor } from "./aas-editor.ts";
import { useAasEditor } from "./aas-editor.ts";
import {
  allPermissionsPlainAllow,
  propertyOutputPlainFactory,
  securityPlainFactory,
  submodelCarbonFootprintPlainFactory,
  submodelDesignOfProductPlainFactory,
  submodelPlainToResponse,
} from "@open-dpp/testing";
import { waitFor } from "@testing-library/vue";
import { mount } from "@vue/test-utils";
import { omit } from "lodash";
import { createPinia, setActivePinia } from "pinia";
import { v4 as uuid4 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AssetAdministrationShellEditor from "../components/aas/AssetAdministrationShellEditor.vue";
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
import apiClient from "../lib/api-client.ts";
import { HTTPCode } from "../stores/http-codes.ts";
import { generatedErrorHandlingStoreMock } from "../testing-utils/error-handling-store-mock.ts";

const mocks = vi.hoisted(() => {
  return {
    getShells: vi.fn(),
    modifyShell: vi.fn(),
    createSubmodel: vi.fn(),
    deleteSubmodelById: vi.fn(),
    createSubmodelElement: vi.fn(),
    createSubmodelElementAtIdShortPath: vi.fn(),
    getSubmodels: vi.fn(),
    modifySubmodel: vi.fn(),
    modifySubmodelElement: vi.fn(),
    modifyValueOfSubmodelElement: vi.fn(),
    moveSubmodel: vi.fn(),
    moveSubmodelElement: vi.fn(),
    logErrorNotification: vi.fn(),
    deleteSubmodelElementById: vi.fn(),
    asSubject: vi.fn(),
  };
});

vi.mock("../lib/api-client", () => ({
  default: {
    setActiveOrganizationId: vi.fn(),
    dpp: {
      templates: {
        aas: {
          getShells: mocks.getShells,
          modifyShell: mocks.modifyShell,
          createSubmodel: mocks.createSubmodel,
          deleteSubmodelById: mocks.deleteSubmodelById,
          modifySubmodel: mocks.modifySubmodel,
          moveSubmodel: mocks.moveSubmodel,
          getSubmodels: mocks.getSubmodels,
          createSubmodelElement: mocks.createSubmodelElement,
          createSubmodelElementAtIdShortPath: mocks.createSubmodelElementAtIdShortPath,
          modifySubmodelElement: mocks.modifySubmodelElement,
          modifyValueOfSubmodelElement: mocks.modifyValueOfSubmodelElement,
          moveSubmodelElement: mocks.moveSubmodelElement,
          deleteSubmodelElementById: mocks.deleteSubmodelElementById,
        },
      },
    },
  },
}));

const { fetchMediaMock } = vi.hoisted(() => ({
  fetchMediaMock:
    vi.fn<(mediaId: string) => Promise<{ blob: Blob | null; mediaInfo: { id: string } }>>(),
}));

vi.mock("../stores/media.ts", () => ({
  useMediaStore: () => ({
    fetchMedia: fetchMediaMock,
  }),
}));

vi.mock("../stores/user.ts", () => ({
  useUserStore: () => ({
    asSubject: mocks.asSubject,
  }),
}));

describe("aasEditor composable", () => {
  const mountedWrappers: Array<ReturnType<typeof mount>> = [];

  function mountHarness(aasEditorProps: AasEditorProps) {
    const Harness = defineComponent({
      name: "MediaFileCollectionHarness",
      setup() {
        const api = useAasEditor(aasEditorProps);
        return { api };
      },
      template: "<div />",
    });

    const wrapper = mount(Harness);
    mountedWrappers.push(wrapper);
    return {
      wrapper,
      ...(wrapper.vm.api as ReturnType<typeof useAasEditor>),
    };
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
  });

  afterEach(() => {
    mountedWrappers.splice(0).forEach((w) => {
      w.unmount();
    });
  });
  const translate = (key: string) => key;
  const changeQueryParams = vi.fn();
  const errorHandlingStore = generatedErrorHandlingStoreMock(mocks.logErrorNotification);

  const aasWrapperId = "1";
  const iriDomain = `https://open-dpp.de/${uuid4()}`;

  const submodel1: SubmodelResponseDto = submodelPlainToResponse(
    submodelDesignOfProductPlainFactory.transient({ iriDomain }).build(),
  );
  const submodel2: SubmodelResponseDto = submodelPlainToResponse(
    submodelCarbonFootprintPlainFactory.transient({ iriDomain }).build(),
  );

  const assetAdministrationShell1: AssetAdministrationShellResponseDto = {
    id: "aas-id-1",
    displayName: [
      { language: "de", text: "Mein AAS" },
      { language: "en", text: "My AAS" },
    ],
    description: [],
    embeddedDataSpecifications: [],
    assetInformation: {
      assetKind: AssetKind.Instance,
      specificAssetIds: [],
      defaultThumbnails: [],
    },
    extensions: [],
    submodels: [
      {
        type: ReferenceTypes.ModelReference,
        keys: [{ type: KeyTypes.Submodel, value: submodel1.id }],
      },
      {
        type: ReferenceTypes.ModelReference,
        keys: [{ type: KeyTypes.Submodel, value: submodel2.id }],
      },
    ],
    security: securityPlainFactory.build(
      {},
      {
        transient: {
          policies: [
            {
              subject: {
                userRole: UserRoleDto.USER,
                memberRole: MemberRoleDto.MEMBER,
              },
              object: { idShortPath: submodel1.idShort },
              permissions: allPermissionsPlainAllow,
            },
            {
              subject: {
                userRole: UserRoleDto.USER,
                memberRole: MemberRoleDto.MEMBER,
              },
              object: { idShortPath: submodel2.idShort },
              permissions: [],
            },
          ],
        },
      },
    ),
  };

  const selectedLanguage = Language["en"];
  const mockOpenConfirm = vi.fn();
  const isReadOnly = false;

  it("should return displayName", async () => {
    const submodelsResponse = {
      paging_metadata: { cursor: null },
      result: [submodel1, submodel2],
    };

    mocks.getSubmodels.mockResolvedValue({
      data: submodelsResponse,
      status: HTTPCode.OK,
    });

    const aasResponse = {
      paging_metadata: { cursor: null },
      result: [assetAdministrationShell1],
    };

    mocks.getShells.mockResolvedValue({
      data: aasResponse,
      status: HTTPCode.OK,
    });

    const { init, displayName } = mountHarness({
      id: aasWrapperId,
      aasNamespace: apiClient.dpp.templates.aas,
      changeQueryParams,
      errorHandlingStore,
      selectedLanguage,
      openConfirm: mockOpenConfirm,
      translate,
      isReadOnly,
    });
    await init();
    expect(mocks.getShells).toHaveBeenCalledWith(aasWrapperId, {
      cursor: undefined,
      limit: 1,
    });
    expect(displayName.value).toEqual("My AAS");
  });

  it("should modify displayName", async () => {
    const submodelsResponse = {
      paging_metadata: { cursor: null },
      result: [submodel1, submodel2],
    };

    mocks.getSubmodels.mockResolvedValue({
      data: submodelsResponse,
      status: HTTPCode.OK,
    });

    const aasResponse = {
      paging_metadata: { cursor: null },
      result: [assetAdministrationShell1],
    };

    mocks.getShells.mockResolvedValue({
      data: aasResponse,
      status: HTTPCode.OK,
    });

    const { init, openAssetAdministrationShellEditor, displayName, editorVNode, drawerVisible } =
      mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });
    await init();
    openAssetAdministrationShellEditor();
    expect(drawerVisible.value).toBeTruthy();
    expect(editorVNode.value!.props.path).toEqual({});
    expect(editorVNode.value!.props.data).toEqual({
      ...assetAdministrationShell1,
      modelType: KeyTypes.AssetAdministrationShell,
    });
    expect(editorVNode.value!.component).toEqual(AssetAdministrationShellEditor);
    const newDisplayName = [
      { language: "de", text: "Neuer Name" },
      { language: "en", text: "New Name" },
    ];
    const data = { displayName: newDisplayName };

    mocks.modifyShell.mockResolvedValue({
      data: { ...assetAdministrationShell1, displayName: newDisplayName },
      status: HTTPCode.OK,
    });
    await editorVNode.value!.props.callback!(data);

    expect(mocks.modifyShell).toHaveBeenCalledWith(aasWrapperId, assetAdministrationShell1.id, {
      displayName: newDisplayName,
    });
    expect(displayName.value).toEqual("New Name");
    expect(drawerVisible.value).toBeFalsy();
    openAssetAdministrationShellEditor();
    mocks.modifyShell.mockRejectedValue({ status: HTTPCode.BAD_REQUEST });
    await editorVNode.value!.props.callback!(data);
    expect(mocks.logErrorNotification).toHaveBeenCalledWith("aasEditor.error", {
      status: HTTPCode.BAD_REQUEST,
    });
  });

  it("should initialize submodels", async () => {
    const response = {
      paging_metadata: { cursor: null },
      result: [submodel1, submodel2],
    };
    mocks.getSubmodels.mockResolvedValue({
      data: response,
      status: HTTPCode.OK,
    });

    mocks.getShells.mockResolvedValue({
      data: { paging_metadata: { cursor: null }, result: [assetAdministrationShell1] },
      status: HTTPCode.OK,
    });

    mocks.asSubject.mockReturnValue({
      userRole: UserRoleDto.USER,
      memberRole: MemberRoleDto.MEMBER,
    });

    const { init, submodels, findTreeNodeByKey } = mountHarness({
      id: aasWrapperId,
      aasNamespace: apiClient.dpp.templates.aas,
      changeQueryParams,
      errorHandlingStore,
      selectedLanguage,
      openConfirm: mockOpenConfirm,
      translate,
      isReadOnly,
    });
    await init();

    expect(mocks.getShells).toHaveBeenCalledWith(aasWrapperId, {
      cursor: undefined,
      limit: 1,
    });

    expect(mocks.getSubmodels).toHaveBeenCalledWith(aasWrapperId, {
      cursor: undefined,
      limit: 10,
    });
    expect(changeQueryParams).toHaveBeenCalledWith({ cursor: undefined });
    const actionsOfParent = {
      read: { visible: true, enabled: true, tooltip: "common.view" },
      edit: { visible: true, enabled: true, tooltip: "common.edit" },
      create: { visible: true, enabled: true, tooltip: "common.add" },
      delete: { visible: true, enabled: true, tooltip: "common.remove" },
      move: { visible: true, enabled: true, tooltip: "common.move" },
    };
    const actionsOfLeaveNode = {
      read: { visible: true, enabled: true, tooltip: "common.view" },
      edit: { visible: true, enabled: true, tooltip: "common.edit" },
      create: { visible: false, enabled: true, tooltip: "common.add" },
      delete: { visible: true, enabled: true, tooltip: "common.remove" },
      move: { visible: true, enabled: true, tooltip: "common.move" },
    };
    const missingPermissionsMsg = "aasEditor.security.missingPermission";
    const actionsOfParentWithoutPermissions = {
      read: {
        visible: true,
        enabled: false,
        tooltip: missingPermissionsMsg,
      },
      edit: {
        visible: false,
        enabled: false,
        tooltip: missingPermissionsMsg,
      },
      create: { visible: true, enabled: false, tooltip: missingPermissionsMsg },
      delete: { visible: true, enabled: false, tooltip: missingPermissionsMsg },
      move: { visible: false, enabled: false, tooltip: missingPermissionsMsg },
    };

    const withoutChildren = (value: any) => omit(value, "children");
    const expectedSubmodel1 = {
      key: `${submodel1.id}`,
      data: {
        label: submodel1.idShort,
        modelType: KeyTypes.Submodel,
        plain: omit(submodel1, "submodelElements"),
        path: { submodelId: submodel1.id, idShortPathIncludingSubmodel: submodel1.idShort },
        type: "aasEditor.submodel",
        actions: actionsOfParent,
      },
    };

    const expectedSubmodel2 = {
      key: `${submodel2.id}`,
      data: {
        label: "Carbon Footprint",
        modelType: KeyTypes.Submodel,
        plain: omit(submodel2, "submodelElements"),
        path: {
          submodelId: submodel2.id,
          idShortPathIncludingSubmodel: submodel2.idShort,
        },
        type: "aasEditor.submodel",
        actions: actionsOfParentWithoutPermissions,
      },
    };
    expect(submodels.value!.map(withoutChildren)).toEqual([expectedSubmodel1, expectedSubmodel2]);
    const actualDesignV01 = findTreeNodeByKey(`${submodel1.idShort}.Design_V01`);
    const expectedDesignV01 = {
      key: `${submodel1.idShort}.Design_V01`,
      data: {
        label: "Design_V01",
        modelType: "SubmodelElementCollection",
        path: {
          submodelId: submodel1.id,
          idShortPath: `Design_V01`,
          idShortPathIncludingSubmodel: `${submodel1.idShort}.Design_V01`,
        },
        plain: submodel1.submodelElements[0],
        type: "aasEditor.submodelElementCollection",
        actions: actionsOfParent,
      },
    };
    expect(withoutChildren(actualDesignV01)).toEqual(expectedDesignV01);

    // Test property
    const actualAuthorName = findTreeNodeByKey(`Design_V01.Author.AuthorName`);
    const expectedAuthorName = {
      key: `Design_V01.Author.AuthorName`,
      data: {
        label: "AuthorName",
        modelType: "Property",
        path: {
          submodelId: submodel1.id,
          idShortPath: `Design_V01.Author.AuthorName`,
          idShortPathIncludingSubmodel: `${submodel1.idShort}.Design_V01.Author.AuthorName`,
        },
        plain: SubmodelElementCollectionJsonSchema.parse(
          SubmodelElementCollectionJsonSchema.parse(submodel1.submodelElements[0]).value[0],
        ).value[0],
        type: "aasEditor.textField",
        value: "Fabrikvordenker:in ER28-0652",
        actions: actionsOfLeaveNode,
      },
    };
    expect(withoutChildren(actualAuthorName)).toEqual(expectedAuthorName);

    // Test file
    let key = `Design_V01.AdditionalInformation.FileProp`;
    const actualFile = findTreeNodeByKey(key);
    const expectedFile = {
      key,
      data: {
        label: "FileProp",
        modelType: KeyTypes.File,
        path: {
          submodelId: submodel1.id,
          idShortPath: key,
          idShortPathIncludingSubmodel: `${submodel1.idShort}.${key}`,
        },
        plain: SubmodelElementCollectionJsonSchema.parse(
          SubmodelElementCollectionJsonSchema.parse(submodel1.submodelElements[0]).value[1],
        ).value[3],
        type: "aasEditor.file",
        actions: actionsOfLeaveNode,
      },
    };
    expect(withoutChildren(actualFile)).toEqual(expectedFile);

    key = `Design_V01.Author.ListProp`;
    const actualListProp = findTreeNodeByKey(key);
    const expectedListProp = {
      key,
      data: {
        label: "ListProp",
        modelType: KeyTypes.SubmodelElementList,
        path: {
          submodelId: submodel1.id,
          idShortPath: key,
          idShortPathIncludingSubmodel: `${submodel1.idShort}.${key}`,
        },
        plain: SubmodelElementCollectionJsonSchema.parse(
          SubmodelElementCollectionJsonSchema.parse(submodel1.submodelElements[0]).value[0],
        ).value[2],
        type: "aasEditor.submodelElementList",
        actions: actionsOfLeaveNode,
      },
    };
    expect(withoutChildren(actualListProp)).toEqual(expectedListProp);
  });

  describe("display value of tree nodes", () => {
    const property = (idShort: string, valueType: string, value: string | null) => ({
      ...propertyOutputPlainFactory.build({ idShort, value }),
      modelType: AasSubmodelElements.Property,
      valueType,
    });

    const collection = (idShort: string, value: unknown[]) => ({
      ...SubmodelElementCollectionJsonSchema.parse({
        modelType: AasSubmodelElements.SubmodelElementCollection,
        idShort,
        value,
      }),
      modelType: AasSubmodelElements.SubmodelElementCollection,
    });

    async function initWithElements(
      elementsOfReadableSubmodel: unknown[],
      elementsOfUnreadableSubmodel: unknown[] = [],
    ) {
      const readable = { ...submodel1, submodelElements: elementsOfReadableSubmodel };
      const unreadable = { ...submodel2, submodelElements: elementsOfUnreadableSubmodel };
      mocks.getSubmodels.mockResolvedValue({
        data: { paging_metadata: { cursor: null }, result: [readable, unreadable] },
        status: HTTPCode.OK,
      });
      mocks.getShells.mockResolvedValue({
        data: { paging_metadata: { cursor: null }, result: [assetAdministrationShell1] },
        status: HTTPCode.OK,
      });
      mocks.asSubject.mockReturnValue({
        userRole: UserRoleDto.USER,
        memberRole: MemberRoleDto.MEMBER,
      });
      const editor = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });
      await editor.init();
      return editor;
    }

    const multiLanguage = (idShort: string, value: { language: string; text: string }[]) => ({
      ...property(idShort, "String", null),
      modelType: AasSubmodelElements.MultiLanguageProperty,
      value,
    });

    it.each([
      {
        texts: [
          { language: "de", text: "Zerbrechlich" },
          { language: "en", text: "Fragile" },
        ],
        expected: "Fragile",
      },
      { texts: [{ language: "de", text: "Zerbrechlich" }], expected: "Zerbrechlich" },
      {
        texts: [
          { language: "en", text: " " },
          { language: "de", text: "Zerbrechlich" },
        ],
        expected: "Zerbrechlich",
      },
      { texts: [], expected: undefined },
    ])("shows one text of a multi-language property: $expected", async ({ texts, expected }) => {
      const { findTreeNodeByKey } = await initWithElements([multiLanguage("Handling", texts)]);

      expect(findTreeNodeByKey(`${submodel1.idShort}.Handling`)?.data.value).toBe(expected);
    });

    it("formats the value of a property like the table editor does", async () => {
      const { findTreeNodeByKey } = await initWithElements([
        property("Text", DataTypeDef.String, "Hello"),
        property("Number", DataTypeDef.Double, "1234.5"),
        property("Flag", DataTypeDef.Boolean, "true"),
      ]);

      expect(findTreeNodeByKey(`${submodel1.idShort}.Text`)?.data.value).toBe("Hello");
      expect(findTreeNodeByKey(`${submodel1.idShort}.Number`)?.data.value).toBe("1,234.5");
      expect(findTreeNodeByKey(`${submodel1.idShort}.Flag`)?.data.value).toBe("true");
    });

    it("shows the value of a property nested in a collection", async () => {
      const { findTreeNodeByKey } = await initWithElements([
        collection("Group", [property("Nested", DataTypeDef.String, "deep")]),
      ]);

      expect(findTreeNodeByKey("Group.Nested")?.data.value).toBe("deep");
    });

    it("shows nothing for a property without a value", async () => {
      const { findTreeNodeByKey } = await initWithElements([
        property("Empty", DataTypeDef.String, null),
      ]);

      expect(findTreeNodeByKey(`${submodel1.idShort}.Empty`)?.data.value).toBeUndefined();
    });

    it("shows nothing for a property with a blank value", async () => {
      const { findTreeNodeByKey } = await initWithElements([
        property("BlankNumber", DataTypeDef.Double, ""),
        property("SpacesNumber", DataTypeDef.Double, "  "),
        property("BlankText", DataTypeDef.String, ""),
      ]);

      for (const idShort of ["BlankNumber", "SpacesNumber", "BlankText"]) {
        const node = findTreeNodeByKey(`${submodel1.idShort}.${idShort}`);
        expect(node).toBeDefined();
        expect(node?.data.value).toBeUndefined();
      }
    });

    it("shows nothing for elements that are not properties", async () => {
      const { findTreeNodeByKey, submodels } = await initWithElements([collection("Group", [])]);

      expect(findTreeNodeByKey(`${submodel1.idShort}.Group`)?.data.value).toBeUndefined();
      expect(submodels.value[0].data.value).toBeUndefined();
    });

    it("shows nothing for a property the user is not allowed to read", async () => {
      const { findTreeNodeByKey } = await initWithElements(
        [],
        [property("Secret", DataTypeDef.String, "classified")],
      );

      expect(findTreeNodeByKey(`${submodel2.idShort}.Secret`)?.data.value).toBeUndefined();
    });
  });

  it("hides structural actions (create/delete) but keeps edit reachable when isEditingRestrictedToData is true", async () => {
    const response = {
      paging_metadata: { cursor: null },
      result: [submodel1, submodel2],
    };
    mocks.getSubmodels.mockResolvedValue({
      data: response,
      status: HTTPCode.OK,
    });
    mocks.getShells.mockResolvedValue({
      data: { paging_metadata: { cursor: null }, result: [assetAdministrationShell1] },
      status: HTTPCode.OK,
    });
    mocks.asSubject.mockReturnValue({
      userRole: UserRoleDto.USER,
      memberRole: MemberRoleDto.MEMBER,
    });

    const { init, findTreeNodeByKey } = mountHarness({
      id: aasWrapperId,
      aasNamespace: apiClient.dpp.templates.aas,
      changeQueryParams,
      errorHandlingStore,
      selectedLanguage,
      openConfirm: mockOpenConfirm,
      translate,
      isReadOnly,
      isEditingRestrictedToData: true,
    });
    await init();

    // submodel1's policy grants full permissions, so any remaining restriction here is
    // solely the effect of isEditingRestrictedToData, not a permission gap. Create/delete/move
    // are hidden (not just disabled), so their tooltip value is never actually rendered — it
    // falls through to the normal label rather than a "restricted" message, since nothing needs
    // it. Move is structural (like create/delete) even though it shares edit's permission gate.
    const restrictedActions = {
      read: { visible: true, enabled: true, tooltip: "common.view" },
      edit: { visible: true, enabled: true, tooltip: "common.edit" },
      create: { visible: false, enabled: false, tooltip: "common.add" },
      delete: { visible: false, enabled: false, tooltip: "common.remove" },
      move: { visible: false, enabled: false, tooltip: "common.move" },
    };

    const submodelNode = findTreeNodeByKey(submodel1.id)!;
    expect(submodelNode.data.actions).toEqual(restrictedActions);

    const leafNode = findTreeNodeByKey("Design_V01.Author.AuthorName")!;
    expect(leafNode.data.actions).toEqual(restrictedActions);
  });

  it("routes Property/File value edits through modifyValueOfSubmodelElement when isEditingRestrictedToData is true, but leaves container edits on the full endpoint", async () => {
    const response = {
      paging_metadata: { cursor: null },
      result: [submodel1, submodel2],
    };
    mocks.getSubmodels.mockResolvedValue({ data: response, status: HTTPCode.OK });
    mocks.asSubject.mockReturnValue({
      userRole: UserRoleDto.USER,
      memberRole: MemberRoleDto.MEMBER,
    });

    const { init, selectTreeNode, editorVNode } = mountHarness({
      id: aasWrapperId,
      aasNamespace: apiClient.dpp.templates.aas,
      changeQueryParams,
      errorHandlingStore,
      selectedLanguage,
      openConfirm: mockOpenConfirm,
      translate,
      isReadOnly,
      isEditingRestrictedToData: true,
    });
    await init();

    // Property: only `value` is extracted from the full form submission.
    selectTreeNode("Design_V01.Author.AuthorName");
    mocks.modifyValueOfSubmodelElement.mockResolvedValue({ status: HTTPCode.OK });
    await editorVNode.value!.props.callback!({ idShort: "AuthorName", value: "New Name" });
    expect(mocks.modifyValueOfSubmodelElement).toHaveBeenCalledWith(
      aasWrapperId,
      submodel1.id,
      "Design_V01.Author.AuthorName",
      "New Name",
    );
    expect(mocks.modifySubmodelElement).not.toHaveBeenCalled();

    // File: `value` and `contentType` are extracted, other metadata dropped.
    selectTreeNode("Design_V01.AdditionalInformation.FileProp");
    mocks.modifyValueOfSubmodelElement.mockResolvedValue({ status: HTTPCode.OK });
    await editorVNode.value!.props.callback!({
      idShort: "FileProp",
      value: "new/path",
      contentType: "application/pdf",
    });
    expect(mocks.modifyValueOfSubmodelElement).toHaveBeenCalledWith(
      aasWrapperId,
      submodel1.id,
      "Design_V01.AdditionalInformation.FileProp",
      { value: "new/path", contentType: "application/pdf" },
    );

    // Container (SubmodelElementCollection): no leaf value — stays on the full endpoint.
    selectTreeNode(`${submodel2.idShort}.ProductCarbonFootprint_A4`);
    mocks.modifySubmodelElement.mockResolvedValue({ status: HTTPCode.OK });
    await editorVNode.value!.props.callback!({ idShort: "ProductCarbonFootprint_A4" });
    expect(mocks.modifySubmodelElement).toHaveBeenCalledWith(
      aasWrapperId,
      submodel2.id,
      "ProductCarbonFootprint_A4",
      { idShort: "ProductCarbonFootprint_A4" },
    );
    expect(mocks.modifyValueOfSubmodelElement).toHaveBeenCalledTimes(2);
  });

  // The backend reads a missing value as "leave the file as it is", so a removal has to
  // arrive as an explicit null on the value endpoint too.
  it("sends a removed file as an explicit empty value when isEditingRestrictedToData is true", async () => {
    mocks.getSubmodels.mockResolvedValue({
      data: { paging_metadata: { cursor: null }, result: [submodel1, submodel2] },
      status: HTTPCode.OK,
    });
    mocks.asSubject.mockReturnValue({
      userRole: UserRoleDto.USER,
      memberRole: MemberRoleDto.MEMBER,
    });
    const { init, selectTreeNode, editorVNode } = mountHarness({
      id: aasWrapperId,
      aasNamespace: apiClient.dpp.templates.aas,
      changeQueryParams,
      errorHandlingStore,
      selectedLanguage,
      openConfirm: mockOpenConfirm,
      translate,
      isReadOnly,
      isEditingRestrictedToData: true,
    });
    await init();

    selectTreeNode("Design_V01.AdditionalInformation.FileProp");
    mocks.modifyValueOfSubmodelElement.mockResolvedValue({ status: HTTPCode.OK });
    await editorVNode.value!.props.callback!({
      idShort: "FileProp",
      value: null,
      contentType: "application/octet-stream",
    });

    expect(mocks.modifyValueOfSubmodelElement).toHaveBeenCalledWith(
      aasWrapperId,
      submodel1.id,
      "Design_V01.AdditionalInformation.FileProp",
      { value: null, contentType: "application/octet-stream" },
    );
  });

  describe("multi language text field", () => {
    const texts = [
      { language: "en" as const, text: "Fragile" },
      { language: "de" as const, text: "Zerbrechlich" },
    ];
    const handling = {
      ...MultiLanguagePropertyJsonSchema.parse({ idShort: "handling", value: texts }),
      modelType: KeyTypes.MultiLanguageProperty,
    };
    const idShortPath = "handling";

    async function selectHandling({ isEditingRestrictedToData = false } = {}) {
      const submodel = {
        ...submodel1,
        submodelElements: [...submodel1.submodelElements, handling],
      };
      mocks.getSubmodels.mockResolvedValue({
        data: { paging_metadata: { cursor: null }, result: [submodel, submodel2] },
        status: HTTPCode.OK,
      });
      mocks.asSubject.mockReturnValue({
        userRole: UserRoleDto.USER,
        memberRole: MemberRoleDto.MEMBER,
      });
      const aasEditor = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
        isEditingRestrictedToData,
      });
      await aasEditor.init();
      aasEditor.selectTreeNode(`${submodel1.idShort}.${idShortPath}`);
      return aasEditor;
    }

    it("opens the editor and saves name and texts together", async () => {
      const { editorVNode } = await selectHandling();
      mocks.modifySubmodelElement.mockResolvedValue({ status: HTTPCode.OK });
      const modification = { idShort: "handling", displayName: [], value: texts };

      expect(editorVNode.value!.component).toEqual(MultiLanguagePropertyEditor);
      expect(editorVNode.value!.props.data.value).toEqual(texts);
      await editorVNode.value!.props.callback!(modification);

      expect(mocks.modifySubmodelElement).toHaveBeenCalledWith(
        aasWrapperId,
        submodel1.id,
        idShortPath,
        modification,
      );
    });

    it.each([
      { value: texts, expected: [{ en: "Fragile" }, { de: "Zerbrechlich" }] },
      { value: [], expected: [] },
    ])(
      "saves only the texts $expected while editing is restricted to data",
      async ({ value, expected }) => {
        const { editorVNode } = await selectHandling({ isEditingRestrictedToData: true });
        mocks.modifyValueOfSubmodelElement.mockResolvedValue({ status: HTTPCode.OK });

        await editorVNode.value!.props.callback!({ idShort: "handling", value });

        expect(mocks.modifyValueOfSubmodelElement).toHaveBeenCalledWith(
          aasWrapperId,
          submodel1.id,
          idShortPath,
          expected,
        );
        expect(mocks.modifySubmodelElement).not.toHaveBeenCalled();
      },
    );
  });

  it.each([
    {
      keyToSelect: submodel2.id,
      expected: {
        path: {
          submodelId: submodel2.id,
          idShortPathIncludingSubmodel: submodel2.idShort,
        },
        component: SubmodelEditor,
        haveBeenCalled: mocks.modifySubmodel,
      },
    },
    {
      keyToSelect: `${submodel2.idShort}.ProductCarbonFootprint_A4`,
      expected: {
        path: {
          submodelId: submodel2.id,
          idShortPath: `ProductCarbonFootprint_A4`,
          idShortPathIncludingSubmodel: `${submodel2.idShort}.ProductCarbonFootprint_A4`,
        },
        component: SubmodelElementCollectionEditor,
        haveBeenCalled: mocks.modifySubmodelElement,
      },
    },
    {
      keyToSelect: `Design_V01.Author.AuthorName`,
      expected: {
        path: {
          submodelId: submodel1.id,
          idShortPath: `Design_V01.Author.AuthorName`,
          idShortPathIncludingSubmodel: `${submodel1.idShort}.Design_V01.Author.AuthorName`,
        },
        component: PropertyEditor,
        haveBeenCalled: mocks.modifySubmodelElement,
      },
    },
    {
      keyToSelect: `Design_V01.AdditionalInformation.FileProp`,
      expected: {
        path: {
          submodelId: submodel1.id,
          idShortPath: `Design_V01.AdditionalInformation.FileProp`,
          idShortPathIncludingSubmodel: `${submodel1.idShort}.Design_V01.AdditionalInformation.FileProp`,
        },
        component: FileEditor,
        haveBeenCalled: mocks.modifySubmodelElement,
      },
    },
    {
      keyToSelect: `Design_V01.Author.ListProp`,
      expected: {
        path: {
          submodelId: submodel1.id,
          idShortPath: `Design_V01.Author.ListProp`,
          idShortPathIncludingSubmodel: `${submodel1.idShort}.Design_V01.Author.ListProp`,
        },
        component: SubmodelElementListEditor,
        haveBeenCalled: mocks.modifySubmodelElement,
      },
    },
  ])("should select node $keyToSelect", async ({ keyToSelect, expected }) => {
    const response = {
      paging_metadata: { cursor: null },
      result: [submodel1, submodel2],
    };
    mocks.getSubmodels.mockResolvedValue({
      data: response,
      status: HTTPCode.OK,
    });

    const { init, selectTreeNode, selectedKeys, editorVNode } = mountHarness({
      id: aasWrapperId,
      aasNamespace: apiClient.dpp.templates.aas,
      changeQueryParams,
      errorHandlingStore,
      selectedLanguage,
      openConfirm: mockOpenConfirm,
      translate,
      isReadOnly,
    });
    await init();
    selectTreeNode(keyToSelect);
    expect(changeQueryParams).toHaveBeenCalledWith({
      edit: keyToSelect,
      cursor: undefined,
    });
    expect(selectedKeys.value).toEqual({ [keyToSelect]: true });
    expect(editorVNode.value!.props.path).toEqual(expected.path);
    expect(editorVNode.value!.component).toEqual(expected.component);
    if (expected.haveBeenCalled) {
      expected.haveBeenCalled.mockResolvedValue({ status: HTTPCode.OK });
      const data = { displayName: [] };
      await editorVNode.value!.props.callback!(data);
      expect(expected.haveBeenCalled).toHaveBeenCalled();
    }
  });

  describe("should create", () => {
    const submodel: SubmodelResponseDto = submodelPlainToResponse(
      submodelDesignOfProductPlainFactory.transient({ iriDomain }).build(),
    );
    const paginationResponse = {
      paging_metadata: { cursor: null },
      result: [submodel],
    };
    const paginationResponseShells = {
      paging_metadata: { cursor: null },
      result: [assetAdministrationShell1],
    };
    beforeEach(() => {
      vi.resetAllMocks();
    });
    it("should create submodel", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: paginationResponse,
        status: HTTPCode.OK,
      });
      mocks.getShells.mockResolvedValue({
        data: paginationResponseShells,
        status: HTTPCode.OK,
      });
      mocks.createSubmodel.mockResolvedValue({ status: HTTPCode.CREATED });
      const { createSubmodel, init, drawerVisible, editorVNode } = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });
      await init();
      await createSubmodel();
      expect(drawerVisible.value).toBeTruthy();
      expect(editorVNode.value!.props.path).toEqual({});
      expect(editorVNode.value!.props.data).toEqual({});
      expect(editorVNode.value!.component).toEqual(SubmodelCreateEditor);
      const data = { idShort: "newSubmodel" };
      await editorVNode.value!.props.callback!(data);
      expect(mocks.createSubmodel).toHaveBeenCalledWith(aasWrapperId, data);
      expect(mocks.getShells).toHaveBeenNthCalledWith(2, aasWrapperId, { limit: 1 });
    });

    const sharedCreationProps = {
      description: [],
      displayName: [],
      embeddedDataSpecifications: [],
      qualifiers: [],
      supplementalSemanticIds: [],
      extensions: [],
    };

    async function assertCreationOfSubmodelElement(
      aasEditor: IAasEditor,
      data: any,
      expectedRequestBody: any,
      label: string,
      expectedEditor: Component,
      expectedCreationData?: any,
    ) {
      await aasEditor.init();
      // --- Test creation of submodel element directly at a submodel ---
      // find the corresponding menu item and click on it
      aasEditor.buildAddSubmodelElementMenu(aasEditor.findTreeNodeByKey(submodel1.id)!);
      const addPropertyMenuItem: MenuItem = aasEditor.submodelElementsToAdd.value.find(
        (e) => e.label === label,
      )!;
      addPropertyMenuItem.command!({} as MenuItemCommandEvent);
      // assert the correct creation editor appears in the drawer after clicking on the menu item
      expect(aasEditor.drawerVisible.value).toBeTruthy();
      expect(aasEditor.editorVNode.value!.props.path).toEqual({
        submodelId: submodel1.id,
        idShortPathIncludingSubmodel: submodel1.idShort,
      });
      expect(aasEditor.editorVNode.value!.props.data).toEqual(expectedCreationData ?? {});
      expect(aasEditor.editorVNode.value!.component).toEqual(expectedEditor);
      // simulate and assert the api request which would be triggered if the submit button in creation editor has been clicked
      await aasEditor.editorVNode.value!.props.callback!(data);
      expect(mocks.createSubmodelElement).toHaveBeenCalledWith(
        aasWrapperId,
        submodel1.id,
        expectedRequestBody,
      );
    }

    async function assertCreationOfSubmodelElementAtSubmodelElementLevel(
      aasEditor: IAasEditor,
      data: any,
      expectedRequestBody: any,
      label: string,
    ) {
      await aasEditor.init();
      // --- Test creation of submodel element within the submodel element Design_V01.Author

      // find the corresponding menu item and click on it
      aasEditor.buildAddSubmodelElementMenu(aasEditor.findTreeNodeByKey("Design_V01.Author")!);
      const addPropertyMenuItem = aasEditor.submodelElementsToAdd.value.find(
        (e) => e.label === label,
      )!;
      addPropertyMenuItem.command!({} as MenuItemCommandEvent);
      // simulate and assert that createSubmodelElementAtIdShortPath is called instead of createSubmodelElement on submit button click
      await aasEditor.editorVNode.value!.props.callback!(data);
      expect(mocks.createSubmodelElementAtIdShortPath).toHaveBeenCalledWith(
        aasWrapperId,
        submodel1.id,
        "Design_V01.Author",
        expectedRequestBody,
      );
    }

    it.each([
      { label: "aasEditor.textField", valueType: DataTypeDef.String },
      { label: "aasEditor.numberField", valueType: DataTypeDef.Double },
      { label: "aasEditor.booleanField", valueType: DataTypeDef.Boolean },
    ])("should create property for $label", async ({ label, valueType }) => {
      mocks.getSubmodels.mockResolvedValue({
        data: paginationResponse,
        status: HTTPCode.OK,
      });

      mocks.createSubmodelElement.mockResolvedValue({
        status: HTTPCode.CREATED,
      });
      mocks.createSubmodelElementAtIdShortPath.mockResolvedValue({
        status: HTTPCode.CREATED,
      });

      const aasEditor = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });

      const data = { idShort: "newProperty", valueType };
      const expectedRequestBody = {
        ...data,
        modelType: KeyTypes.Property,
        valueType,
        ...sharedCreationProps,
      };
      await assertCreationOfSubmodelElement(
        aasEditor,
        data,
        expectedRequestBody,
        label,
        PropertyCreateEditor,
        { valueType },
      );
      await assertCreationOfSubmodelElementAtSubmodelElementLevel(
        aasEditor,
        data,
        expectedRequestBody,
        label,
      );
    });

    it("should create multi language text field", async () => {
      mocks.getSubmodels.mockResolvedValue({ data: paginationResponse, status: HTTPCode.OK });
      mocks.createSubmodelElement.mockResolvedValue({ status: HTTPCode.CREATED });
      mocks.createSubmodelElementAtIdShortPath.mockResolvedValue({ status: HTTPCode.CREATED });

      const aasEditor = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });

      const data = {
        idShort: "newText",
        value: [{ language: "en", text: "Fragile" }],
      };
      const expectedRequestBody = {
        ...sharedCreationProps,
        ...data,
        modelType: KeyTypes.MultiLanguageProperty,
        extensions: [],
      };
      const label = "aasEditor.multiLanguageTextField";
      await assertCreationOfSubmodelElement(
        aasEditor,
        data,
        expectedRequestBody,
        label,
        MultiLanguagePropertyCreateEditor,
      );
      const labels = aasEditor.submodelElementsToAdd.value.map((e) => e.label);
      expect(labels.indexOf(label)).toBe(labels.indexOf("aasEditor.textField") + 1);
      await assertCreationOfSubmodelElementAtSubmodelElementLevel(
        aasEditor,
        data,
        expectedRequestBody,
        label,
      );
    });

    it("should create submodel element collection", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: paginationResponse,
        status: HTTPCode.OK,
      });

      mocks.createSubmodelElement.mockResolvedValue({
        status: HTTPCode.CREATED,
      });
      mocks.createSubmodelElementAtIdShortPath.mockResolvedValue({
        status: HTTPCode.CREATED,
      });

      const aasEditor = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });

      const data = { idShort: "newProperty" };
      const expectedRequestBody = {
        ...data,
        modelType: KeyTypes.SubmodelElementCollection,
        ...sharedCreationProps,
        value: [],
      };
      await assertCreationOfSubmodelElement(
        aasEditor,
        data,
        expectedRequestBody,
        "aasEditor.submodelElementCollection",
        SubmodelElementCollectionCreateEditor,
      );
      await assertCreationOfSubmodelElementAtSubmodelElementLevel(
        aasEditor,
        data,
        expectedRequestBody,
        "aasEditor.submodelElementCollection",
      );
    });

    it("should create submodel element list", async () => {
      mocks.getSubmodels.mockResolvedValueOnce({
        data: paginationResponse,
        status: HTTPCode.OK,
      });

      const data = {
        idShort: "newList",
        typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
        modelType: KeyTypes.SubmodelElementList,
      };
      mocks.createSubmodelElement.mockResolvedValue({
        status: HTTPCode.CREATED,
      });
      mocks.createSubmodelElementAtIdShortPath.mockResolvedValue({
        status: HTTPCode.CREATED,
      });

      const aasEditor = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });

      const expectedRequestBody = {
        ...data,
        modelType: KeyTypes.SubmodelElementList,
        ...sharedCreationProps,
        value: [],
      };
      const mockedResponse = {
        paging_metadata: { cursor: null },
        result: [
          {
            ...submodel,
            submodelElements: [...submodel.submodelElements, SubmodelElementSchema.parse(data)],
          },
        ],
      };
      mocks.getSubmodels.mockResolvedValueOnce({
        data: mockedResponse,
        status: HTTPCode.OK,
      });
      await assertCreationOfSubmodelElement(
        aasEditor,
        data,
        expectedRequestBody,
        "aasEditor.submodelElementList",
        SubmodelElementListCreateEditor,
      );
      // Assert that the list editor is opened after creation of the list element to allow the user to add list elements
      await waitFor(() =>
        expect(aasEditor.editorVNode.value!.component).toEqual(SubmodelElementListEditor),
      );

      mocks.getSubmodels.mockResolvedValue({
        data: paginationResponse,
        status: HTTPCode.OK,
      });
      await assertCreationOfSubmodelElementAtSubmodelElementLevel(
        aasEditor,
        data,
        expectedRequestBody,
        "aasEditor.submodelElementList",
      );
    });

    it("should create file", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: paginationResponse,
        status: HTTPCode.OK,
      });

      mocks.createSubmodelElement.mockResolvedValue({
        status: HTTPCode.CREATED,
      });
      mocks.createSubmodelElementAtIdShortPath.mockResolvedValue({
        status: HTTPCode.CREATED,
      });

      const aasEditor = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });

      const data = {
        idShort: "newProperty",
        contentType: "application/pdf",
        value: "path",
      };
      const expectedRequestBody = {
        ...data,
        modelType: KeyTypes.File,
        ...sharedCreationProps,
      };
      await assertCreationOfSubmodelElement(
        aasEditor,
        data,
        expectedRequestBody,
        "aasEditor.file",
        FileCreateEditor,
      );
      await assertCreationOfSubmodelElementAtSubmodelElementLevel(
        aasEditor,
        data,
        expectedRequestBody,
        "aasEditor.file",
      );
    });

    it("should create link", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: paginationResponse,
        status: HTTPCode.OK,
      });

      mocks.createSubmodelElement.mockResolvedValue({
        status: HTTPCode.CREATED,
      });
      mocks.createSubmodelElementAtIdShortPath.mockResolvedValue({
        status: HTTPCode.CREATED,
      });

      const aasEditor = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        translate,
        openConfirm: mockOpenConfirm,
        isReadOnly,
      });

      const data = {
        idShort: "newProperty",
        value: "https://example.com",
        modelType: KeyTypes.Property,
        valueType: DataTypeDef.AnyUri,
      };
      const expectedRequestBody = {
        ...data,
        ...sharedCreationProps,
      };
      await assertCreationOfSubmodelElement(
        aasEditor,
        data,
        expectedRequestBody,
        "aasEditor.link",
        PropertyCreateEditor,
        { valueType: DataTypeDef.AnyUri },
      );
      await assertCreationOfSubmodelElementAtSubmodelElementLevel(
        aasEditor,
        data,
        expectedRequestBody,
        "aasEditor.link",
      );
    });
  });

  describe("should delete", () => {
    const submodel: SubmodelResponseDto = submodelPlainToResponse(
      submodelDesignOfProductPlainFactory.transient({ iriDomain }).build(),
    );
    const paginationResponse = {
      paging_metadata: { cursor: null },
      result: [submodel],
    };
    beforeEach(() => {
      vi.resetAllMocks();
    });
    it("should delete submodel", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: paginationResponse,
        status: HTTPCode.OK,
      });
      const openAutoConfirm = async (data: ConfirmationOptions) => {
        data.accept!();
      };
      const { deleteSubmodel, init, drawerVisible } = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: openAutoConfirm,
        translate,
        isReadOnly,
      });
      await init();
      mocks.deleteSubmodelById.mockResolvedValueOnce({
        status: HTTPCode.NO_CONTENT,
      });
      await deleteSubmodel(submodel.id!);
      expect(drawerVisible.value).toBeFalsy();
      expect(mocks.deleteSubmodelById).toHaveBeenCalledWith(aasWrapperId, submodel.id!);
      mocks.deleteSubmodelById.mockRejectedValueOnce({
        status: HTTPCode.INTERNAL_SERVER_ERROR,
      });
      await deleteSubmodel(submodel.id!);
      expect(mocks.logErrorNotification).toHaveBeenCalledWith("aasEditor.errorRemoveSubmodel", {
        status: HTTPCode.INTERNAL_SERVER_ERROR,
      });
    });

    it("should delete submodel element", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: paginationResponse,
        status: HTTPCode.OK,
      });
      const openAutoConfirm = async (data: ConfirmationOptions) => {
        data.accept!();
      };
      const { deleteSubmodelElement, init, drawerVisible } = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: openAutoConfirm,
        translate,
        isReadOnly,
      });
      await init();
      mocks.deleteSubmodelElementById.mockResolvedValueOnce({
        status: HTTPCode.NO_CONTENT,
      });
      const pathToDelete = {
        submodelId: submodel.id!,
        idShortPath: submodel.submodelElements[0]!.idShort!,
        idShortPathIncludingSubmodel: `${submodel.idShort}.${submodel.submodelElements[0]!.idShort}`,
      };
      await deleteSubmodelElement(pathToDelete);
      expect(drawerVisible.value).toBeFalsy();
      expect(mocks.deleteSubmodelElementById).toHaveBeenCalledWith(
        aasWrapperId,
        submodel.id!,
        submodel.submodelElements[0]!.idShort!,
      );
      mocks.deleteSubmodelElementById.mockRejectedValueOnce({
        status: HTTPCode.INTERNAL_SERVER_ERROR,
      });
      await deleteSubmodelElement(pathToDelete);
      expect(mocks.logErrorNotification).toHaveBeenCalledWith(
        "aasEditor.errorRemoveSubmodelElement",
        { status: HTTPCode.INTERNAL_SERVER_ERROR },
      );
    });
  });

  describe("should move", () => {
    beforeEach(() => {
      vi.resetAllMocks();
    });

    it("builds an up/down menu for a submodel node, gated on its position on the page", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: { paging_metadata: { cursor: null }, result: [submodel1, submodel2] },
        status: HTTPCode.OK,
      });
      const { init, findTreeNodeByKey, buildMoveMenu, moveMenuItems } = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });
      await init();

      buildMoveMenu(findTreeNodeByKey(submodel1.id)!);
      expect(moveMenuItems.value.map((i) => ({ label: i.label, disabled: !!i.disabled }))).toEqual([
        { label: "common.moveUp", disabled: true },
        { label: "common.moveDown", disabled: false },
      ]);

      mocks.moveSubmodel.mockResolvedValueOnce({ status: HTTPCode.OK });
      await (moveMenuItems.value[1]!.command as any)();
      expect(mocks.moveSubmodel).toHaveBeenCalledWith(aasWrapperId, submodel1.id, { position: 1 });
      expect(mocks.getSubmodels).toHaveBeenCalledTimes(2); // initial load + reload after move

      buildMoveMenu(findTreeNodeByKey(submodel2.id)!);
      expect(moveMenuItems.value.map((i) => ({ label: i.label, disabled: !!i.disabled }))).toEqual([
        { label: "common.moveUp", disabled: false },
        { label: "common.moveDown", disabled: true },
      ]);

      mocks.moveSubmodel.mockRejectedValueOnce({ status: HTTPCode.INTERNAL_SERVER_ERROR });
      await (moveMenuItems.value[0]!.command as any)();
      expect(mocks.logErrorNotification).toHaveBeenCalledWith("aasEditor.errorMoveSubmodel", {
        status: HTTPCode.INTERNAL_SERVER_ERROR,
      });
    });

    it("builds an up/down menu for a submodel element, gated on its position among siblings", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: { paging_metadata: { cursor: null }, result: [submodel1, submodel2] },
        status: HTTPCode.OK,
      });
      const { init, findTreeNodeByKey, buildMoveMenu, moveMenuItems } = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
      });
      await init();

      // "Author" is the first of Design_V01's 8 children.
      buildMoveMenu(findTreeNodeByKey("Design_V01.Author")!);
      expect(moveMenuItems.value.map((i) => ({ label: i.label, disabled: !!i.disabled }))).toEqual([
        { label: "common.moveUp", disabled: true },
        { label: "common.moveDown", disabled: false },
        { label: "common.moveTo", disabled: false },
      ]);

      mocks.moveSubmodelElement.mockResolvedValueOnce({ status: HTTPCode.OK });
      await (moveMenuItems.value[1]!.command as any)();
      expect(mocks.moveSubmodelElement).toHaveBeenCalledWith(
        aasWrapperId,
        submodel1.id,
        "Design_V01.Author",
        { position: 1 },
      );
      expect(mocks.getSubmodels).toHaveBeenCalledTimes(2); // initial load + reload after move

      // "ModelName" is the last of Design_V01's 8 children.
      buildMoveMenu(findTreeNodeByKey("Design_V01.ModelName")!);
      expect(moveMenuItems.value.map((i) => ({ label: i.label, disabled: !!i.disabled }))).toEqual([
        { label: "common.moveUp", disabled: false },
        { label: "common.moveDown", disabled: true },
        { label: "common.moveTo", disabled: false },
      ]);

      mocks.moveSubmodelElement.mockRejectedValueOnce({ status: HTTPCode.INTERNAL_SERVER_ERROR });
      await (moveMenuItems.value[0]!.command as any)();
      expect(mocks.logErrorNotification).toHaveBeenCalledWith(
        "aasEditor.errorMoveSubmodelElement",
        { status: HTTPCode.INTERNAL_SERVER_ERROR },
      );
    });

    it("refetches the shell (security) and invokes onAfterMove (presentation) after a successful move", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: { paging_metadata: { cursor: null }, result: [submodel1, submodel2] },
        status: HTTPCode.OK,
      });
      mocks.getShells.mockResolvedValue({
        data: {
          paging_metadata: { cursor: null },
          result: [
            {
              ...assetAdministrationShell1,
              security: securityPlainFactory.build({}, { transient: { policies: [] } }),
            },
          ],
        },
        status: HTTPCode.OK,
      });
      const onAfterMove = vi.fn();
      const { init, findTreeNodeByKey, buildMoveMenu, moveMenuItems } = mountHarness({
        id: aasWrapperId,
        aasNamespace: apiClient.dpp.templates.aas,
        changeQueryParams,
        errorHandlingStore,
        selectedLanguage,
        openConfirm: mockOpenConfirm,
        translate,
        isReadOnly,
        onAfterMove,
      });
      await init();
      expect(mocks.getShells).toHaveBeenCalledTimes(1); // initial load

      buildMoveMenu(findTreeNodeByKey("Design_V01.Author")!);
      mocks.moveSubmodelElement.mockResolvedValueOnce({ status: HTTPCode.OK });
      await (moveMenuItems.value[1]!.command as any)();

      // idShort paths can change as a result of the move, so security (part of
      // the shell) and presentation (via onAfterMove) must both be refetched.
      expect(mocks.getShells).toHaveBeenCalledTimes(2);
      expect(onAfterMove).toHaveBeenCalledTimes(1);
    });

    it("wires the 'Move to...' menu item to open the move dialog", async () => {
      mocks.getSubmodels.mockResolvedValue({
        data: { paging_metadata: { cursor: null }, result: [submodel1, submodel2] },
        status: HTTPCode.OK,
      });
      const { init, findTreeNodeByKey, buildMoveMenu, moveMenuItems, moveToDialogVisible } =
        mountHarness({
          id: aasWrapperId,
          aasNamespace: apiClient.dpp.templates.aas,
          changeQueryParams,
          errorHandlingStore,
          selectedLanguage,
          openConfirm: mockOpenConfirm,
          translate,
          isReadOnly,
        });
      await init();

      buildMoveMenu(findTreeNodeByKey("Design_V01.Author")!);
      const moveToItem = moveMenuItems.value.find((i) => i.label === "common.moveTo")!;
      expect(moveToDialogVisible.value).toBe(false);
      (moveToItem.command as any)();
      expect(moveToDialogVisible.value).toBe(true);
    });
  });
});
