import { AasSubmodelElements, DataTypeDef, Language } from "@open-dpp/dto";
import { describe, expect, it } from "vitest";
import {
  clearableFields,
  convertCell,
  convertDataToColumns,
  convertDataToRows,
  convertRowToRequestDto,
  flattenColumns,
  isGroupColumn,
  setFieldValue,
  withEmptyFileContentType,
  withEmptyValues,
  type Column,
  type Row,
  type RowContext,
} from "./columns.ts";
import { makeTableRow } from "./table-row.ts";

describe("setFieldValue", () => {
  it("resolves and sets a top-level field", () => {
    const row: Row = { idShort: "row0", Column1: "Wood" };
    expect(makeTableRow(row, {}).resolveFieldValue("Column1")).toBe("Wood");
    setFieldValue(row, "Column1", "Steel");
    expect(row.Column1).toBe("Steel");
  });

  it("resolves and sets a dot-notation group field as a flat key", () => {
    const row: Row = { idShort: "row0", "Group1.Sub1": "Wood" };
    expect(makeTableRow(row, {}).resolveFieldValue("Group1.Sub1")).toBe("Wood");
    setFieldValue(row, "Group1.Sub1", "Steel");
    expect(row["Group1.Sub1"]).toBe("Steel");
  });

  it("returns null for a missing field and sets it directly", () => {
    const row: Row = { idShort: "row0" };
    expect(makeTableRow(row, {}).resolveFieldValue("Group1.Sub1")).toBeNull();
    setFieldValue(row, "Group1.Sub1", "Wood");
    expect(row["Group1.Sub1"]).toBe("Wood");
  });
});

describe("clearableFields", () => {
  const rowContext: RowContext = {
    idShort: "row0",
    Name: { modelType: AasSubmodelElements.Property },
    Photo: { modelType: AasSubmodelElements.File, contentType: "image/png" },
    "Docs.Manual": { modelType: AasSubmodelElements.File, contentType: "application/pdf" },
    Parts: { modelType: AasSubmodelElements.SubmodelElementList, plain: {} },
  };

  it("keeps value cells and leaves out cells that open a nested table", () => {
    expect(clearableFields(["Name", "Photo", "Docs.Manual", "Parts"], rowContext)).toEqual([
      "Name",
      "Photo",
      "Docs.Manual",
    ]);
  });

  it("keeps a field the row context does not know", () => {
    expect(clearableFields(["Name", "Unknown"], rowContext)).toEqual(["Name", "Unknown"]);
  });
});

describe("withEmptyValues", () => {
  const row: Row = { idShort: "row0", Name: "Wood", "Docs.Manual": "media-1", Parts: "2" };

  it("empties the given fields and keeps the rest of the row", () => {
    expect(withEmptyValues(row, ["Name", "Docs.Manual"])).toEqual({
      idShort: "row0",
      Name: null,
      "Docs.Manual": null,
      Parts: "2",
    });
  });

  it("leaves the given row untouched", () => {
    withEmptyValues(row, ["Name"]);

    expect(row.Name).toBe("Wood");
  });
});

describe("withEmptyFileContentType", () => {
  const rowContext: RowContext = {
    idShort: "row0",
    Photo: { modelType: AasSubmodelElements.File, contentType: "image/png" },
    "Docs.Manual": { modelType: AasSubmodelElements.File, contentType: "application/pdf" },
    Name: { modelType: AasSubmodelElements.Property },
  };

  it("gives the File cells among the fields the content type of an empty file", () => {
    const result = withEmptyFileContentType(rowContext, ["Photo", "Docs.Manual", "Name"]);

    expect(result.Photo).toEqual({
      modelType: AasSubmodelElements.File,
      contentType: "application/octet-stream",
    });
    expect(result["Docs.Manual"]).toEqual({
      modelType: AasSubmodelElements.File,
      contentType: "application/octet-stream",
    });
    expect(result.Name).toEqual({ modelType: AasSubmodelElements.Property });
  });

  it("leaves File cells outside the given fields and the given context untouched", () => {
    const result = withEmptyFileContentType(rowContext, ["Photo"]);

    expect(result["Docs.Manual"]).toEqual({
      modelType: AasSubmodelElements.File,
      contentType: "application/pdf",
    });
    expect(rowContext.Photo).toEqual({
      modelType: AasSubmodelElements.File,
      contentType: "image/png",
    });
  });
});

describe("convertCell", () => {
  it("returns the raw value for a Property context", () => {
    expect(convertCell("Wood", { modelType: AasSubmodelElements.Property })).toBe("Wood");
  });

  it("returns value+contentType for a File context", () => {
    expect(
      convertCell("pathToFile", {
        modelType: AasSubmodelElements.File,
        contentType: "text/plain",
      }),
    ).toEqual({ value: "pathToFile", contentType: "text/plain" });
  });

  it("returns null for an unrecognized context", () => {
    expect(
      convertCell("Wood", { modelType: AasSubmodelElements.SubmodelElementCollection }),
    ).toBeNull();
  });
});

describe("isGroupColumn", () => {
  it("is true when children is present, false otherwise", () => {
    const scalar: Column = { idShort: "Column1", label: "Column1", plain: {} };
    const group: Column = { idShort: "Group1", label: "Group1", plain: {}, children: [] };
    expect(isGroupColumn(scalar)).toBe(false);
    expect(isGroupColumn(group)).toBe(true);
  });
});

describe("flattenColumns", () => {
  it("passes a scalar column through with its own idShort as the field", () => {
    const scalar: Column = { idShort: "Column1", label: "Column1", plain: {} };
    expect(flattenColumns([scalar])).toEqual([{ ...scalar, field: "Column1" }]);
  });

  it("flattens a group column's children into dot-notation fields", () => {
    const group: Column = {
      idShort: "Group1",
      label: "Group1",
      plain: {},
      children: [{ idShort: "Sub1", label: "Sub1", plain: {} }],
    };
    expect(flattenColumns([group])).toEqual([
      { idShort: "Sub1", label: "Sub1", plain: {}, field: "Group1.Sub1", groupIdShort: "Group1" },
    ]);
  });
});

describe("convertRowToRequestDto", () => {
  it("throws when no row context exists for the row", () => {
    const row: Row = { idShort: "missing" };
    expect(() => convertRowToRequestDto(row, [])).toThrow(/Row context not found/);
  });

  it("converts a scalar row using its context", () => {
    const row: Row = { idShort: "row0", Column1: "Wood" };
    const rowsContext: RowContext[] = [
      { idShort: "row0", Column1: { modelType: AasSubmodelElements.Property } },
    ];
    expect(convertRowToRequestDto(row, rowsContext)).toEqual({ Column1: "Wood" });
  });

  it("reconstructs the nested Group shape from flat dot-notation keys", () => {
    const row: Row = { idShort: "row0", "Group1.Sub1": "Wood", "Group1.Sub2": "50" };
    const rowsContext: RowContext[] = [
      {
        idShort: "row0",
        "Group1.Sub1": { modelType: AasSubmodelElements.Property },
        "Group1.Sub2": { modelType: AasSubmodelElements.Property },
      },
    ];
    expect(convertRowToRequestDto(row, rowsContext)).toEqual({
      Group1: { Sub1: "Wood", Sub2: "50" },
    });
  });

  it("omits a Table (SubmodelElementList) column from the bulk save payload", () => {
    const row: Row = { idShort: "row0", Column1: "Wood", Table1: "3" };
    const rowsContext: RowContext[] = [
      {
        idShort: "row0",
        Column1: { modelType: AasSubmodelElements.Property },
        Table1: { modelType: AasSubmodelElements.SubmodelElementList },
      },
    ];
    expect(convertRowToRequestDto(row, rowsContext)).toEqual({ Column1: "Wood" });
  });
});

describe("convertDataToColumns", () => {
  const headerRow = {
    idShort: "row0",
    modelType: AasSubmodelElements.SubmodelElementCollection,
    value: [
      {
        idShort: "Column1",
        valueType: DataTypeDef.String,
        modelType: AasSubmodelElements.Property,
        displayName: [{ language: "en", text: "Material" }],
      },
    ],
  };

  it("is a no-op when there are no rows yet", () => {
    const columns: Column[] = [];
    convertDataToColumns(columns, { value: [] } as any, Language.en);
    expect(columns).toEqual([]);
  });

  it("adds a new column from the header row", () => {
    const columns: Column[] = [];
    convertDataToColumns(columns, { value: [headerRow] } as any, Language.en);
    expect(columns).toHaveLength(1);
    expect(columns[0]).toMatchObject({ idShort: "Column1", label: "Material" });
    expect(columns[0]!.children).toBeUndefined();
  });

  it("builds children for a group (SubmodelElementCollection) column", () => {
    const groupHeaderRow = {
      idShort: "row0",
      modelType: AasSubmodelElements.SubmodelElementCollection,
      value: [
        {
          idShort: "Group1",
          modelType: AasSubmodelElements.SubmodelElementCollection,
          displayName: [{ language: "en", text: "Group" }],
          value: [
            {
              idShort: "Sub1",
              modelType: AasSubmodelElements.Property,
              valueType: DataTypeDef.String,
              displayName: [{ language: "en", text: "Sub" }],
            },
          ],
        },
      ],
    };
    const columns: Column[] = [];
    convertDataToColumns(columns, { value: [groupHeaderRow] } as any, Language.en);
    expect(columns[0]!.children).toEqual([
      expect.objectContaining({ idShort: "Sub1", label: "Sub" }),
    ]);
  });

  it("updates an existing column's label/plain in place and removes columns no longer present", () => {
    const columns: Column[] = [
      { idShort: "Column1", label: "Old label", plain: {} },
      { idShort: "Stale", label: "Stale", plain: {} },
    ];
    convertDataToColumns(columns, { value: [headerRow] } as any, Language.en);
    expect(columns).toHaveLength(1);
    expect(columns[0]!.label).toBe("Material");
  });

  it("repositions existing columns in the array to match a reordered header row", () => {
    const columnA = {
      idShort: "ColumnA",
      valueType: DataTypeDef.String,
      modelType: AasSubmodelElements.Property,
      displayName: [],
    };
    const columnB = {
      idShort: "ColumnB",
      valueType: DataTypeDef.String,
      modelType: AasSubmodelElements.Property,
      displayName: [],
    };
    const columnC = {
      idShort: "ColumnC",
      valueType: DataTypeDef.String,
      modelType: AasSubmodelElements.Property,
      displayName: [],
    };
    const columns: Column[] = [
      { idShort: "ColumnA", label: "ColumnA", plain: columnA },
      { idShort: "ColumnB", label: "ColumnB", plain: columnB },
      { idShort: "ColumnC", label: "ColumnC", plain: columnC },
    ];
    const originalColumnC = columns[2];

    // No membership change — ColumnC moved from the end to the front.
    const reorderedHeaderRow = {
      idShort: "row0",
      modelType: AasSubmodelElements.SubmodelElementCollection,
      value: [columnC, columnA, columnB],
    };
    convertDataToColumns(columns, { value: [reorderedHeaderRow] } as any, Language.en);

    expect(columns.map((c) => c.idShort)).toEqual(["ColumnC", "ColumnA", "ColumnB"]);
    // The existing object is repositioned, not replaced.
    expect(columns[0]).toBe(originalColumnC);
  });

  it("treats a Table (SubmodelElementList) column as flat, not a group", () => {
    const tableHeaderRow = {
      idShort: "row0",
      modelType: AasSubmodelElements.SubmodelElementCollection,
      value: [
        {
          idShort: "Table1",
          modelType: AasSubmodelElements.SubmodelElementList,
          typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
          displayName: [{ language: "en", text: "Cells" }],
          value: [],
        },
      ],
    };
    const columns: Column[] = [];
    convertDataToColumns(columns, { value: [tableHeaderRow] } as any, Language.en);
    expect(columns).toHaveLength(1);
    expect(columns[0]).toMatchObject({ idShort: "Table1", label: "Cells" });
    expect(columns[0]!.children).toBeUndefined();
  });
});

describe("convertDataToRows", () => {
  const scalarRow = {
    idShort: "row0",
    modelType: AasSubmodelElements.SubmodelElementCollection,
    value: [
      {
        idShort: "Column1",
        modelType: AasSubmodelElements.Property,
        valueType: DataTypeDef.String,
        value: "Wood",
      },
    ],
  };

  it("adds a new row with its value and context", () => {
    const rows: Row[] = [];
    const rowsContext: RowContext[] = [];
    convertDataToRows(rows, rowsContext, { value: [scalarRow] } as any);
    expect(rows).toEqual([{ idShort: "row0", Column1: "Wood" }]);
    expect(rowsContext).toEqual([
      { idShort: "row0", Column1: { modelType: AasSubmodelElements.Property } },
    ]);
  });

  it("builds a flat dot-notation value/context for a group cell", () => {
    const groupRow = {
      idShort: "row0",
      modelType: AasSubmodelElements.SubmodelElementCollection,
      value: [
        {
          idShort: "Group1",
          modelType: AasSubmodelElements.SubmodelElementCollection,
          value: [
            {
              idShort: "Sub1",
              modelType: AasSubmodelElements.Property,
              valueType: DataTypeDef.String,
              value: "Wood",
            },
          ],
        },
      ],
    };
    const rows: Row[] = [];
    const rowsContext: RowContext[] = [];
    convertDataToRows(rows, rowsContext, { value: [groupRow] } as any);
    expect(rows[0]!["Group1.Sub1"]).toBe("Wood");
    expect(rowsContext[0]!["Group1.Sub1"]).toEqual({
      modelType: AasSubmodelElements.Property,
    });
  });

  it("removes fields no longer present in an existing row", () => {
    const rows: Row[] = [{ idShort: "row0", Stale: "value" }];
    const rowsContext: RowContext[] = [
      { idShort: "row0", Stale: { modelType: AasSubmodelElements.Property } },
    ];
    convertDataToRows(rows, rowsContext, { value: [scalarRow] } as any);
    expect(rows[0]).not.toHaveProperty("Stale");
    expect(rowsContext[0]).not.toHaveProperty("Stale");
  });

  it("removes a stale dot-notation sub-column key no longer present in the group", () => {
    const rows: Row[] = [{ idShort: "row0", "Group1.StaleSub": "value" }];
    const rowsContext: RowContext[] = [
      { idShort: "row0", "Group1.StaleSub": { modelType: AasSubmodelElements.Property } },
    ];
    const groupRow = {
      idShort: "row0",
      modelType: AasSubmodelElements.SubmodelElementCollection,
      value: [
        {
          idShort: "Group1",
          modelType: AasSubmodelElements.SubmodelElementCollection,
          value: [
            {
              idShort: "Sub1",
              modelType: AasSubmodelElements.Property,
              valueType: DataTypeDef.String,
              value: "Wood",
            },
          ],
        },
      ],
    };
    convertDataToRows(rows, rowsContext, { value: [groupRow] } as any);
    expect(rows[0]).not.toHaveProperty("Group1.StaleSub");
    expect(rowsContext[0]).not.toHaveProperty("Group1.StaleSub");
    expect(rows[0]!["Group1.Sub1"]).toBe("Wood");
  });

  it("computes a Table column's row count and stores it as context, without throwing", () => {
    const tableRow = {
      idShort: "row0",
      modelType: AasSubmodelElements.SubmodelElementCollection,
      value: [
        {
          idShort: "Table1",
          modelType: AasSubmodelElements.SubmodelElementList,
          typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
          value: [
            // Element 0 doubles as the column-defining header row *and* a
            // real, user-visible first row — it counts too.
            {
              idShort: "row0",
              modelType: AasSubmodelElements.SubmodelElementCollection,
              value: [],
            },
            {
              idShort: "row1",
              modelType: AasSubmodelElements.SubmodelElementCollection,
              value: [],
            },
            {
              idShort: "row2",
              modelType: AasSubmodelElements.SubmodelElementCollection,
              value: [],
            },
          ],
        },
      ],
    };
    const rows: Row[] = [];
    const rowsContext: RowContext[] = [];
    convertDataToRows(rows, rowsContext, { value: [tableRow] } as any);
    expect(rows[0]!.Table1).toBe("3");
    expect(rowsContext[0]!.Table1).toMatchObject({
      modelType: AasSubmodelElements.SubmodelElementList,
    });
  });

  it("computes a 0 row count for an empty Table column", () => {
    const emptyTableRow = {
      idShort: "row0",
      modelType: AasSubmodelElements.SubmodelElementCollection,
      value: [
        {
          idShort: "Table1",
          modelType: AasSubmodelElements.SubmodelElementList,
          typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
          value: [],
        },
      ],
    };
    const rows: Row[] = [];
    const rowsContext: RowContext[] = [];
    convertDataToRows(rows, rowsContext, { value: [emptyTableRow] } as any);
    expect(rows[0]!.Table1).toBe("0");
  });

  it("throws for a leaf column whose model type isn't Property or File", () => {
    const badRow = {
      idShort: "row0",
      modelType: AasSubmodelElements.SubmodelElementCollection,
      value: [
        {
          idShort: "Column1",
          modelType: AasSubmodelElements.ReferenceElement,
          value: null,
        },
      ],
    };
    expect(() => convertDataToRows([], [], { value: [badRow] } as any)).toThrow(
      /Unsupported model type/,
    );
  });
});

describe("multi-language columns", () => {
  const multiLanguageProperty = (idShort: string) => ({
    modelType: AasSubmodelElements.MultiLanguageProperty,
    idShort,
    value: [{ language: "en", text: "Fragile" }],
  });
  const property = {
    modelType: AasSubmodelElements.Property,
    idShort: "Material",
    valueType: DataTypeDef.String,
    value: "Wood",
  };
  const list = {
    idShort: "list",
    typeValueListElement: AasSubmodelElements.SubmodelElementCollection,
    value: [
      {
        modelType: AasSubmodelElements.SubmodelElementCollection,
        idShort: "row0",
        value: [
          property,
          multiLanguageProperty("Handling"),
          {
            modelType: AasSubmodelElements.SubmodelElementCollection,
            idShort: "Group",
            value: [multiLanguageProperty("Note")],
          },
        ],
      },
    ],
  } as unknown as Parameters<typeof convertDataToRows>[2];

  function rows() {
    const result: Row[] = [];
    const context: RowContext[] = [];
    convertDataToRows(result, context, list);
    return { rows: result, context };
  }

  const fragile = [{ language: "en", text: "Fragile" }];

  it("holds the texts of multi-language cells in the rows", () => {
    expect(rows().rows).toEqual([
      { idShort: "row0", Material: "Wood", Handling: fragile, "Group.Note": fragile },
    ]);
  });

  it("sends multi-language cells with a row save in the value-only shape", () => {
    const { rows: result, context } = rows();

    expect(convertRowToRequestDto(result[0]!, context)).toEqual({
      Material: "Wood",
      Handling: [{ en: "Fragile" }],
      Group: { Note: [{ en: "Fragile" }] },
    });
  });

  it("empties multi-language cells with the other values of a row", () => {
    const { rows: result, context } = rows();
    const fields = clearableFields(["Material", "Handling"], context[0]!);

    expect(fields).toEqual(["Material", "Handling"]);
    expect(convertRowToRequestDto(withEmptyValues(result[0]!, fields), context)).toMatchObject({
      Material: null,
      Handling: [],
    });
  });
});
