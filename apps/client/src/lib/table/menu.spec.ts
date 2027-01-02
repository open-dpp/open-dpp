import { AasSubmodelElements, DataTypeDef } from "@open-dpp/dto";
import { describe, expect, it, vi } from "vitest";
import { buildColumnMenu, buildRowMenu, type TableMenuDeps } from "./menu.ts";
import type { Column } from "./columns.ts";

function makeDeps(overrides: Partial<TableMenuDeps> = {}): TableMenuDeps {
  return {
    translate: (key: string) => key,
    openDrawer: vi.fn(),
    openConfirm: vi.fn(),
    pathToList: {} as any,
    selectedLanguage: "en" as any,
    errorHandlingStore: { logErrorWithNotification: vi.fn() } as any,
    onCreateColumn: vi.fn(),
    onAddColumnToGroup: vi.fn(),
    onModifyTopLevelColumn: vi.fn(),
    onModifyColumnInGroup: vi.fn(),
    onRemoveColumn: vi.fn(),
    onDeleteColumnFromGroup: vi.fn(),
    onMoveColumnToGroup: vi.fn(),
    onReorderColumn: vi.fn(),
    onCreateGroupFromColumn: vi.fn(),
    onAddRow: vi.fn(),
    onRemoveRow: vi.fn(),
    onClearRow: vi.fn(),
    ...overrides,
  };
}

const scalarColumn: Column = {
  idShort: "Column1",
  label: "Column1",
  plain: {
    idShort: "Column1",
    modelType: AasSubmodelElements.Property,
    valueType: DataTypeDef.String,
  },
};
const groupColumn: Column = {
  idShort: "Group1",
  label: "Group1",
  plain: { idShort: "Group1", modelType: AasSubmodelElements.SubmodelElementCollection },
  children: [
    {
      idShort: "Sub1",
      label: "Sub1",
      plain: { idShort: "Sub1", modelType: AasSubmodelElements.Property },
    },
  ],
};
const tableColumn: Column = {
  idShort: "Table1",
  label: "Table1",
  plain: {
    idShort: "Table1",
    modelType: AasSubmodelElements.SubmodelElementList,
    typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
  },
};

// Available when adding a column within a group's sub-columns — "Table"
// columns are top-level only and never offered here.
const fieldLabels = [
  "aasEditor.textField",
  "aasEditor.multiLanguageTextField",
  "aasEditor.numberField",
  "aasEditor.booleanField",
  "aasEditor.dateField",
  "aasEditor.dateTimeField",
  "aasEditor.link",
  "aasEditor.file",
];
// Available when adding a top-level column — includes "Table".
const topLevelFieldLabels = [...fieldLabels, "aasEditor.submodelElementList"];

describe("buildColumnMenu", () => {
  it("builds the top-level 'add column' menu when there are no action options", () => {
    const deps = makeDeps();
    const menu = buildColumnMenu({}, [scalarColumn], deps);
    expect(menu).toBeDefined();
    expect(menu!.map((item) => item.label)).toEqual(topLevelFieldLabels);
  });

  it("actions section holds only edit/remove; move-to-group section is always present", () => {
    const deps = makeDeps();
    const withoutGroups = buildColumnMenu(
      { addColumnActions: true, position: 0 },
      [scalarColumn],
      deps,
    );
    const actionsSection = withoutGroups!.find((item) => item.label === "common.actions");
    expect(actionsSection!.items?.map((i) => i.label)).toEqual([
      "common.edit",
      "common.moveLeft",
      "common.moveRight",
      "common.remove",
    ]);

    const moveToGroupMenuItem = withoutGroups!.find(
      (item) => item.label === "aasEditor.table.moveToGroup",
    );
    expect(moveToGroupMenuItem!.items?.map((i) => i.label)).toEqual(["aasEditor.table.newGroup"]); // just "+ New group"

    const withGroups = buildColumnMenu(
      { addColumnActions: true, position: 0 },
      [scalarColumn, groupColumn],
      deps,
    );
    const moveToGroupSection = withGroups!.find(
      (item) => item.label === "aasEditor.table.moveToGroup",
    );
    expect(moveToGroupSection).toBeDefined();
    expect(moveToGroupSection!.items?.map((i) => i.label)).toEqual([
      "Group1",
      "aasEditor.table.newGroup",
    ]);
  });

  it("omits the move-to-group section entirely for a table column", () => {
    const deps = makeDeps();
    const menu = buildColumnMenu(
      { addColumnActions: true, position: 1 },
      [scalarColumn, tableColumn, groupColumn],
      deps,
    );
    const actionsSection = menu!.find((item) => item.label === "common.actions");
    expect(actionsSection!.items?.map((i) => i.label)).toEqual([
      "common.edit",
      "common.moveLeft",
      "common.moveRight",
      "common.remove",
    ]);

    const moveToGroupSection = menu!.find((item) => item.label === "aasEditor.table.moveToGroup");
    expect(moveToGroupSection).toBeUndefined();
  });

  it("returns undefined (leave menu unchanged) when the column at position can't be resolved", () => {
    const deps = makeDeps();
    const menu = buildColumnMenu({ addColumnActions: true, position: 5 }, [scalarColumn], deps);
    // Base "add column" items are still returned even though action items failed to build.
    expect(menu).toBeDefined();
    expect(deps.errorHandlingStore.logErrorWithNotification).toHaveBeenCalled();
  });

  it("returns undefined when the group header column can't be found", () => {
    const deps = makeDeps();
    const menu = buildColumnMenu(
      { isGroupHeader: true, groupIdShort: "Missing" },
      [scalarColumn],
      deps,
    );
    expect(menu).toBeUndefined();
    expect(deps.errorHandlingStore.logErrorWithNotification).toHaveBeenCalledWith(
      "common.errorOccurred",
    );
  });

  it("builds the group header menu when the group exists", () => {
    const deps = makeDeps();
    const menu = buildColumnMenu(
      { isGroupHeader: true, groupIdShort: "Group1" },
      [scalarColumn, groupColumn],
      deps,
    );
    expect(menu!.map((item) => item.label)).toEqual([
      "aasEditor.table.addSubColumn",
      "common.actions",
    ]);
    // Sub-column type options exclude "columnGroup" — groups can't nest inside groups.
    expect(menu![0]!.items!.map((item) => item.label)).toEqual(fieldLabels);
    expect(menu![1]!.items!.map((item) => item.label)).toEqual([
      "common.edit",
      "common.moveLeft",
      "common.moveRight",
      "common.remove",
    ]);
  });

  it("returns undefined when the sub-column position can't be resolved", () => {
    const deps = makeDeps();
    const menu = buildColumnMenu(
      { groupIdShort: "Group1", addColumnActions: true, position: 9 },
      [scalarColumn, groupColumn],
      deps,
    );
    expect(menu).toBeUndefined();
    expect(deps.errorHandlingStore.logErrorWithNotification).toHaveBeenCalled();
  });

  it("builds the sub-column actions menu when the sub-column exists", () => {
    const deps = makeDeps();
    const menu = buildColumnMenu(
      { groupIdShort: "Group1", addColumnActions: true, position: 0 },
      [scalarColumn, groupColumn],
      deps,
    );
    expect(menu!.map((item) => item.label)).toEqual([
      "aasEditor.table.addColumnLeft",
      "aasEditor.table.addColumnRight",
      "common.actions",
    ]);

    const [addColumnLeftMenu, addColumnRightMenu, actionsMenu] = menu!;
    expect(addColumnLeftMenu!.items!.map((item) => item.label)).toEqual(fieldLabels);
    expect(addColumnRightMenu!.items!.map((item) => item.label)).toEqual(fieldLabels);
    expect(actionsMenu!.items!.map((item) => item.label)).toEqual([
      "common.edit",
      "common.moveLeft",
      "common.moveRight",
      "aasEditor.table.removeFromGroup",
    ]);
  });
});

describe("add column left/right sections", () => {
  it("wires the top-level 'add column left/right' items to onCreateColumn with the correct position", async () => {
    let capturedCallback: ((data: any) => Promise<void>) | undefined;
    const deps = makeDeps({
      openDrawer: vi.fn((opts: any) => {
        capturedCallback = opts.callback;
      }),
    });
    const menu = buildColumnMenu({ addColumnActions: true, position: 0 }, [scalarColumn], deps);

    const leftSection = menu!.find((item) => item.label === "aasEditor.table.addColumnLeft");
    const rightSection = menu!.find((item) => item.label === "aasEditor.table.addColumnRight");
    expect(leftSection!.items!.map((i) => i.label)).toEqual(topLevelFieldLabels);
    expect(rightSection!.items!.map((i) => i.label)).toEqual(topLevelFieldLabels);

    (leftSection!.items![0]!.command as any)();
    await capturedCallback!({ idShort: "new" });
    expect(deps.onCreateColumn).toHaveBeenLastCalledWith(
      { modelType: AasSubmodelElements.Property, idShort: "new" },
      { position: 0 },
    );

    (rightSection!.items![0]!.command as any)();
    await capturedCallback!({ idShort: "new2" });
    expect(deps.onCreateColumn).toHaveBeenLastCalledWith(
      { modelType: AasSubmodelElements.Property, idShort: "new2" },
      { position: 1 },
    );
  });

  it("the top-level 'Table' item opens the drawer with typeValueListElement and wires to onCreateColumn", async () => {
    let capturedCallback: ((data: any) => Promise<void>) | undefined;
    const deps = makeDeps({
      openDrawer: vi.fn((opts: any) => {
        capturedCallback = opts.callback;
        expect(opts.data).toEqual({
          modelType: AasSubmodelElements.SubmodelElementList,
          typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
        });
      }),
    });
    const menu = buildColumnMenu({ addColumnActions: true, position: 0 }, [scalarColumn], deps);
    const leftSection = menu!.find((item) => item.label === "aasEditor.table.addColumnLeft");
    const tableItem = leftSection!.items!.find(
      (item) => item.label === "aasEditor.submodelElementList",
    );
    expect(tableItem).toBeDefined();

    (tableItem!.command as any)();
    expect(deps.openDrawer).toHaveBeenCalled();
    // ColumnCreateEditor.vue merges `props.data` (passed as `data:` above,
    // including typeValueListElement) into what it hands to this callback —
    // simulate that merge here rather than the bare form values.
    await capturedCallback!({
      idShort: "newTable",
      typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    });
    expect(deps.onCreateColumn).toHaveBeenLastCalledWith(
      {
        modelType: AasSubmodelElements.SubmodelElementList,
        typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
        idShort: "newTable",
      },
      { position: 0 },
    );
  });

  it("the 'Table' item is never offered when adding a sub-column within a group", () => {
    const deps = makeDeps();
    const menu = buildColumnMenu(
      { groupIdShort: "Group1", addColumnActions: true, position: 0 },
      [scalarColumn, groupColumn],
      deps,
    );
    const leftSection = menu!.find((item) => item.label === "aasEditor.table.addColumnLeft");
    expect(leftSection!.items!.some((item) => item.label === "aasEditor.submodelElementList")).toBe(
      false,
    );

    const groupHeaderMenu = buildColumnMenu(
      { isGroupHeader: true, groupIdShort: "Group1" },
      [scalarColumn, groupColumn],
      deps,
    );
    const addSubColumnSection = groupHeaderMenu!.find(
      (item) => item.label === "aasEditor.table.addSubColumn",
    );
    expect(
      addSubColumnSection!.items!.some((item) => item.label === "aasEditor.submodelElementList"),
    ).toBe(false);
  });

  it("wires the sub-column 'add column left/right' items to onAddColumnToGroup with the correct position", async () => {
    let capturedCallback: ((data: any) => Promise<void>) | undefined;
    const deps = makeDeps({
      openDrawer: vi.fn((opts: any) => {
        capturedCallback = opts.callback;
      }),
    });
    const menu = buildColumnMenu(
      { groupIdShort: "Group1", addColumnActions: true, position: 0 },
      [scalarColumn, groupColumn],
      deps,
    );

    const leftSection = menu!.find((item) => item.label === "aasEditor.table.addColumnLeft");
    const rightSection = menu!.find((item) => item.label === "aasEditor.table.addColumnRight");

    (leftSection!.items![0]!.command as any)();
    await capturedCallback!({ idShort: "newLeft" });
    expect(deps.onAddColumnToGroup).toHaveBeenLastCalledWith(
      "Group1",
      { modelType: AasSubmodelElements.Property, idShort: "newLeft" },
      { position: 0 },
    );

    (rightSection!.items![0]!.command as any)();
    await capturedCallback!({ idShort: "newRight" });
    expect(deps.onAddColumnToGroup).toHaveBeenLastCalledWith(
      "Group1",
      { modelType: AasSubmodelElements.Property, idShort: "newRight" },
      { position: 1 },
    );
  });
});

describe("column menu commands delegate to the injected callbacks", () => {
  it("removing a top-level column calls onRemoveColumn after confirmation", async () => {
    const deps = makeDeps({
      openConfirm: vi.fn((options: any) => options.accept()),
    });
    const menu = buildColumnMenu({ addColumnActions: true, position: 0 }, [scalarColumn], deps);
    const actionsSection = menu!.find((item) => item.label === "common.actions");
    const removeItem = actionsSection!.items!.find((item) => item.label === "common.remove");
    await (removeItem!.command as any)();
    expect(deps.onRemoveColumn).toHaveBeenCalledWith(scalarColumn);
  });

  it("moving a column to a group calls onMoveColumnToGroup", async () => {
    const deps = makeDeps();
    const menu = buildColumnMenu(
      { addColumnActions: true, position: 0 },
      [scalarColumn, groupColumn],
      deps,
    );
    const moveSection = menu!.find((item) => item.label === "aasEditor.table.moveToGroup");
    await (moveSection!.items![0]!.command as any)();
    expect(deps.onMoveColumnToGroup).toHaveBeenCalledWith(scalarColumn, "Group1");
  });

  it("moving a top-level column left/right calls onReorderColumn with the adjacent position", async () => {
    const deps = makeDeps();
    // middle column: both directions enabled
    const menu = buildColumnMenu(
      { addColumnActions: true, position: 1 },
      [scalarColumn, tableColumn, groupColumn],
      deps,
    );
    const actionsSection = menu!.find((item) => item.label === "common.actions");
    const moveLeft = actionsSection!.items!.find((i) => i.label === "common.moveLeft")!;
    const moveRight = actionsSection!.items!.find((i) => i.label === "common.moveRight")!;
    expect(moveLeft.disabled).toBeFalsy();
    expect(moveRight.disabled).toBeFalsy();

    await (moveLeft.command as any)();
    expect(deps.onReorderColumn).toHaveBeenCalledWith(tableColumn, 0, undefined);

    await (moveRight.command as any)();
    expect(deps.onReorderColumn).toHaveBeenCalledWith(tableColumn, 2, undefined);
  });

  it("disables move-left for the first column and move-right for the last column", () => {
    const deps = makeDeps();
    const firstMenu = buildColumnMenu(
      { addColumnActions: true, position: 0 },
      [scalarColumn, tableColumn],
      deps,
    );
    const firstActions = firstMenu!.find((item) => item.label === "common.actions");
    expect(firstActions!.items!.find((i) => i.label === "common.moveLeft")!.disabled).toBe(true);
    expect(firstActions!.items!.find((i) => i.label === "common.moveRight")!.disabled).toBeFalsy();

    const lastMenu = buildColumnMenu(
      { addColumnActions: true, position: 1 },
      [scalarColumn, tableColumn],
      deps,
    );
    const lastActions = lastMenu!.find((item) => item.label === "common.actions");
    expect(lastActions!.items!.find((i) => i.label === "common.moveLeft")!.disabled).toBeFalsy();
    expect(lastActions!.items!.find((i) => i.label === "common.moveRight")!.disabled).toBe(true);
  });

  it("moving a sub-column left/right calls onReorderColumn with the group idShort", async () => {
    const groupWithTwoChildren: Column = {
      idShort: "Group1",
      label: "Group1",
      plain: { idShort: "Group1", modelType: AasSubmodelElements.SubmodelElementCollection },
      children: [
        {
          idShort: "Sub1",
          label: "Sub1",
          plain: { idShort: "Sub1", modelType: AasSubmodelElements.Property },
        },
        {
          idShort: "Sub2",
          label: "Sub2",
          plain: { idShort: "Sub2", modelType: AasSubmodelElements.Property },
        },
      ],
    };
    const deps = makeDeps();
    const menu = buildColumnMenu(
      { groupIdShort: "Group1", addColumnActions: true, position: 0 },
      [scalarColumn, groupWithTwoChildren],
      deps,
    );
    const actionsSection = menu!.find((item) => item.label === "common.actions");
    const moveRight = actionsSection!.items!.find((i) => i.label === "common.moveRight")!;
    expect(actionsSection!.items!.find((i) => i.label === "common.moveLeft")!.disabled).toBe(true);
    expect(moveRight.disabled).toBeFalsy();

    await (moveRight.command as any)();
    expect(deps.onReorderColumn).toHaveBeenCalledWith(
      groupWithTwoChildren.children![0],
      1,
      "Group1",
    );
  });

  it("'+ New group' opens the drawer and its callback invokes onCreateGroupFromColumn", async () => {
    let capturedCallback: ((data: any) => Promise<void>) | undefined;
    const deps = makeDeps({
      openDrawer: vi.fn((opts: any) => {
        capturedCallback = opts.callback;
      }),
    });
    const menu = buildColumnMenu({ addColumnActions: true, position: 0 }, [scalarColumn], deps);
    const moveToGroupSection = menu!.find((item) => item.label === "aasEditor.table.moveToGroup");
    const newGroupItem = moveToGroupSection!.items!.at(-1)!;
    expect(newGroupItem.label).toEqual("aasEditor.table.newGroup");

    (newGroupItem.command as any)();
    expect(deps.openDrawer).toHaveBeenCalled();

    await capturedCallback!({ idShort: "group1" });
    expect(deps.onCreateGroupFromColumn).toHaveBeenCalledWith(scalarColumn, {
      modelType: AasSubmodelElements.SubmodelElementCollection,
      idShort: "group1",
    });
  });
});

describe("buildRowMenu", () => {
  it("adding a row above/below calls onAddRow with the right position", async () => {
    const deps = makeDeps();
    const menu = buildRowMenu({ position: 2 }, 5, 2, deps);
    await (menu[0]!.command as any)();
    expect(deps.onAddRow).toHaveBeenCalledWith({ position: 2 });
    await (menu[1]!.command as any)();
    expect(deps.onAddRow).toHaveBeenCalledWith({ position: 3 });
  });

  it("defaults 'add row below' position to rowsLength when position is undefined", async () => {
    const deps = makeDeps();
    const menu = buildRowMenu({}, 5, 2, deps);
    await (menu[1]!.command as any)();
    expect(deps.onAddRow).toHaveBeenCalledWith({ position: 5 });
  });

  it("removing a row calls onRemoveRow after confirmation", async () => {
    const deps = makeDeps({
      openConfirm: vi.fn((options: any) => options.accept()),
    });
    const menu = buildRowMenu({ position: 3 }, 5, 2, deps);
    await (menu[2]!.command as any)();
    expect(deps.onRemoveRow).toHaveBeenCalledWith(3);
  });
  it("disables adding rows while the table has no columns", () => {
    const menu = buildRowMenu({ position: 0 }, 1, 0, makeDeps());
    expect(menu[0]!.disabled).toBe(true);
    expect(menu[1]!.disabled).toBe(true);
  });

  it("keeps adding rows enabled once the table has a column", () => {
    const menu = buildRowMenu({ position: 0 }, 1, 1, makeDeps());
    expect(menu[0]!.disabled).toBeFalsy();
    expect(menu[1]!.disabled).toBeFalsy();
  });

  it("disables removing the last remaining row", () => {
    const menu = buildRowMenu({ position: 0 }, 1, 1, makeDeps());
    expect(menu[2]!.disabled).toBe(true);
  });

  it("allows removing a row while others remain", () => {
    const menu = buildRowMenu({ position: 0 }, 2, 1, makeDeps());
    expect(menu[2]!.disabled).toBeFalsy();
  });

  it("clearing row values calls onClearRow with the row position", async () => {
    const deps = makeDeps();
    const menu = buildRowMenu({ position: 1 }, 3, 2, deps);
    await (menu[3]!.command as any)();
    expect(deps.onClearRow).toHaveBeenCalledWith(1);
  });

  it("disables clearing row values without permission to edit values", () => {
    const menu = buildRowMenu({ position: 1 }, 3, 2, makeDeps({ disableRowValueEditing: true }));
    expect(menu[3]!.disabled).toBe(true);
  });
});
