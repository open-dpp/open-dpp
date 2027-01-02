import { AasSubmodelElements, KeyTypes } from "@open-dpp/dto";
import { submodelDesignOfProductPlainFactory, submodelPlainToResponse } from "@open-dpp/testing";
import { DOMWrapper, mount } from "@vue/test-utils";
import Button from "primevue/button";
import Card from "primevue/card";
import Column from "primevue/column";
import PrimeVue from "primevue/config";
import Dialog from "primevue/dialog";
import FloatLabel from "primevue/floatlabel";
import Menu from "primevue/menu";
import Tooltip from "primevue/tooltip";
import type { TreeNode } from "primevue/treenode";
import TreeSelect from "primevue/treeselect";
import TreeTable from "primevue/treetable";
import { v4 as uuid4 } from "uuid";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import AasSubmodelTree from "./AasSubmodelTree.vue";

const i18n = createI18n({
  locale: "en",
  legacy: false,
  messages: {
    en: {
      aasEditor: {
        submodel: "Submodels",
        addSubmodel: "Add submodel",
        type: "Type",
        value: "Value",
        security: {
          editingRestrictedTooltip: "Structural changes are restricted to data by the template.",
        },
      },
      common: {
        add: "Add",
        move: "Move",
        remove: "Remove",
        moveTo: "Move to",
        cancel: "Cancel",
      },
      pagination: {
        footer: "{from} - {to} of {count}",
        footerWithTotal: "{from} - {to} of {total}",
        firstPage: "First page",
        previousPage: "Previous page",
        nextPage: "Next page",
      },
    },
  },
});

function makeActions(
  overrides: Partial<
    Record<"read" | "edit" | "create" | "delete" | "move", { visible: boolean; enabled: boolean }>
  > = {},
) {
  return {
    read: { visible: true, enabled: true, tooltip: "View", ...overrides.read },
    edit: { visible: true, enabled: true, tooltip: "Edit", ...overrides.edit },
    create: { visible: true, enabled: true, tooltip: "Add element", ...overrides.create },
    delete: { visible: true, enabled: true, tooltip: "Delete", ...overrides.delete },
    move: { visible: true, enabled: true, tooltip: "Move", ...overrides.move },
  };
}

function makeSubmodelNode(overrides: Partial<TreeNode> = {}): TreeNode {
  return {
    key: "submodel-1",
    data: {
      label: "My Submodel",
      type: "Submodel",
      modelType: KeyTypes.Submodel,
      path: { submodelId: "submodel-1", idShortPathIncludingSubmodel: "MySubmodel" },
      actions: makeActions(),
    },
    ...overrides,
  };
}

function makeElementNode(overrides: Partial<TreeNode> = {}): TreeNode {
  return {
    key: "submodel-1.MyProperty",
    data: {
      label: "My Property",
      type: "Text",
      modelType: AasSubmodelElements.Property,
      path: {
        submodelId: "submodel-1",
        idShortPath: "MyProperty",
        idShortPathIncludingSubmodel: "MySubmodel.MyProperty",
      },
      actions: makeActions(),
    },
    ...overrides,
  };
}

let activeWrapper: ReturnType<typeof mount> | undefined;

// AasMoveDialog teleports into <body>, so a wrapper left mounted from a previous test would leak
// its content into every later document.body query in this file.
afterEach(() => {
  activeWrapper?.unmount();
  activeWrapper = undefined;
});

function mountTree(props: Record<string, unknown> = {}) {
  activeWrapper = mount(AasSubmodelTree, {
    global: {
      plugins: [i18n, PrimeVue],
      components: { Card, TreeTable, Column, Menu, Button, Dialog, FloatLabel, TreeSelect },
      directives: { tooltip: Tooltip },
    },
    props: {
      submodels: [],
      loading: false,
      isReadOnly: false,
      isEditingRestrictedToData: false,
      selectedKeys: undefined,
      selectTreeNode: vi.fn(),
      createSubmodel: vi.fn(),
      deleteSubmodel: vi.fn(),
      deleteSubmodelElement: vi.fn(),
      buildAddSubmodelElementMenu: vi.fn(),
      submodelElementsToAdd: [],
      buildMoveMenu: vi.fn(),
      moveMenuItems: [],
      moveToDialogVisible: false,
      moveToDialogSelected: null,
      moveToDialogSubmodels: [],
      moveToDialogClassify: () => "selectable",
      confirmMoveTo: vi.fn(),
      currentPage: { from: 0, to: 9, itemCount: 0, cursor: null },
      hasPrevious: false,
      hasNext: false,
      resetCursor: vi.fn(),
      previousPage: vi.fn(),
      nextPage: vi.fn(),
      ...props,
    },
  });
  return activeWrapper;
}

describe("AasSubmodelTree", () => {
  it("renders the tree from the submodels prop", () => {
    const wrapper = mountTree({ submodels: [makeSubmodelNode()] });
    expect(wrapper.text()).toContain("My Submodel");
    expect(wrapper.find("#row-submodel-1").exists()).toBe(true);
  });

  describe("value column", () => {
    it("shows the value of a node under a Value header", () => {
      const wrapper = mountTree({
        submodels: [makeElementNode({ data: { ...makeElementNode().data, value: "Hello" } })],
      });
      expect(wrapper.text()).toContain("Value");
      expect(wrapper.find('[data-cy="value-submodel-1.MyProperty"]').text()).toBe("Hello");
    });

    it("keeps the full text in the title so a truncated value can be read", () => {
      const longText = "x".repeat(300);
      const wrapper = mountTree({
        submodels: [makeElementNode({ data: { ...makeElementNode().data, value: longText } })],
      });
      const cell = wrapper.find('[data-cy="value-submodel-1.MyProperty"]');
      expect(cell.attributes("title")).toBe(longText);
      expect(cell.classes()).toContain("truncate");
    });

    it("sizes the columns with Tailwind classes", () => {
      const wrapper = mountTree({ submodels: [makeElementNode()] });
      const headers = wrapper.findAll("th");
      expect(headers.slice(0, 3).map((h) => h.classes().find((c) => c.startsWith("w-")))).toEqual([
        "w-3/10",
        "w-1/5",
        "w-3/10",
      ]);
    });

    it("shows nothing for a node without a value", () => {
      const wrapper = mountTree({ submodels: [makeSubmodelNode(), makeElementNode()] });
      expect(wrapper.find('[data-cy^="value-"]').exists()).toBe(false);
    });
  });

  it("hides the Add Submodel button when editing is restricted to data", () => {
    const wrapper = mountTree({
      submodels: [makeSubmodelNode()],
      isEditingRestrictedToData: true,
    });
    expect(wrapper.text()).not.toContain("Add submodel");
  });

  it("clicking a row's edit icon calls selectTreeNode with the node key", async () => {
    const selectTreeNode = vi.fn();
    const wrapper = mountTree({ submodels: [makeSubmodelNode()], selectTreeNode });
    await wrapper.find('[aria-label="Edit"]').trigger("click");
    expect(selectTreeNode).toHaveBeenCalledWith("submodel-1");
  });

  it("clicking delete on a Submodel node calls deleteSubmodel with the submodel id", async () => {
    const deleteSubmodel = vi.fn();
    const deleteSubmodelElement = vi.fn();
    const wrapper = mountTree({
      submodels: [makeSubmodelNode()],
      deleteSubmodel,
      deleteSubmodelElement,
    });
    await wrapper.find('[aria-label="Remove"]').trigger("click");
    expect(deleteSubmodel).toHaveBeenCalledWith("submodel-1");
    expect(deleteSubmodelElement).not.toHaveBeenCalled();
  });

  it("clicking delete on a submodel element node calls deleteSubmodelElement with its path", async () => {
    const deleteSubmodel = vi.fn();
    const deleteSubmodelElement = vi.fn();
    const elementNode = makeElementNode();
    const wrapper = mountTree({
      submodels: [elementNode],
      deleteSubmodel,
      deleteSubmodelElement,
    });
    await wrapper.find('[aria-label="Remove"]').trigger("click");
    expect(deleteSubmodelElement).toHaveBeenCalledWith(elementNode.data.path);
    expect(deleteSubmodel).not.toHaveBeenCalled();
  });

  it("clicking the add icon calls buildAddSubmodelElementMenu with the node", async () => {
    const buildAddSubmodelElementMenu = vi.fn();
    const wrapper = mountTree({
      submodels: [makeSubmodelNode()],
      buildAddSubmodelElementMenu,
    });
    await wrapper.find('[aria-label="Add"]').trigger("click");
    expect(buildAddSubmodelElementMenu).toHaveBeenCalledWith(
      expect.objectContaining({ key: "submodel-1" }),
    );
  });

  it("clicking the move icon calls buildMoveMenu with the node", async () => {
    const buildMoveMenu = vi.fn();
    const wrapper = mountTree({ submodels: [makeSubmodelNode()], buildMoveMenu });
    await wrapper.find('[aria-label="Move"]').trigger("click");
    expect(buildMoveMenu).toHaveBeenCalledWith(expect.objectContaining({ key: "submodel-1" }));
  });

  it("hides the move button when its move action is not visible", () => {
    const buildMoveMenu = vi.fn();
    const node = makeSubmodelNode();
    node.data.actions.move = { visible: false, enabled: false, tooltip: "Move" };
    const wrapper = mountTree({ submodels: [node], buildMoveMenu });

    expect(wrapper.find('[aria-label="Move"]').exists()).toBe(false);
  });

  it("pagination controls call the corresponding props", async () => {
    const resetCursor = vi.fn();
    const previousPage = vi.fn();
    const nextPage = vi.fn();
    const wrapper = mountTree({
      submodels: [makeSubmodelNode()],
      hasPrevious: true,
      hasNext: true,
      resetCursor,
      previousPage,
      nextPage,
    });
    await wrapper.get('[aria-label="First page"]').trigger("click");
    expect(resetCursor).toHaveBeenCalled();
    await wrapper.get('[aria-label="Previous page"]').trigger("click");
    expect(previousPage).toHaveBeenCalled();
    await wrapper.get('[aria-label="Next page"]').trigger("click");
    expect(nextPage).toHaveBeenCalled();
  });

  it("confirming the move dialog calls confirmMoveTo", async () => {
    const confirmMoveTo = vi.fn();
    const submodel = submodelPlainToResponse(
      submodelDesignOfProductPlainFactory.build(undefined, {
        transient: { iriDomain: `https://open-dpp.de/${uuid4()}` },
      }),
    );
    mountTree({
      submodels: [makeSubmodelNode()],
      moveToDialogVisible: true,
      moveToDialogSelected: { submodelIdShort: submodel.idShort, idShortPath: "" },
      moveToDialogSubmodels: [submodel],
      confirmMoveTo,
    });
    await new Promise((resolve) => setTimeout(resolve));

    // PrimeVue's Dialog teleports its content to <body>, outside the mounted wrapper's own tree.
    const body = new DOMWrapper(document.body);
    const moveButton = body.findAll("button").find((button) => button.text() === "Move");
    expect(moveButton).toBeTruthy();
    await moveButton!.trigger("click");
    expect(confirmMoveTo).toHaveBeenCalled();
  });
});
