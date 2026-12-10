import type {
  LanguageTextDto,
  LanguageType,
  SubmodelElementListResponseDto,
  ValueRequestDto,
} from "@open-dpp/dto";
import {
  AasSubmodelElements,
  LanguageEnum,
  SubmodelElementCollectionJsonSchema,
  ValueSchema,
} from "@open-dpp/dto";
import { match, P } from "ts-pattern";
import { resolveLanguageTexts } from "../../composables/language";
import { EMPTY_FILE_CONTENT_TYPE } from "../submodel-element.ts";

export interface Column {
  idShort: string;
  label: string;
  plain: any;
  /** Sub-columns for group (SubmodelElementCollection) columns. */
  children?: Column[];
}

/** Flat column used for DataTable data Column components. */
export interface FlatColumn extends Column {
  /** Dot-notation field: "ColIdShort" or "GroupIdShort.SubColIdShort". */
  field: string;
  groupIdShort?: string;
}

/** A multi-language cell holds its texts, every other cell a string. */
export type Value = string | LanguageTextDto[] | null;
/**
 * Keyed by the same dot-notation string `flattenColumns` produces as a
 * `FlatColumn.field` — including sub-columns, stored as a literal top-level
 * key (e.g. "Group1.SubCol1"), not nested. This matches what PrimeVue's own
 * `field`-based lookups expect; only `convertRowToRequestDto` reconstructs
 * the nested shape the backend DTO actually needs.
 */
export type Row = Record<string, Value>;
export type RowContext = Record<string, any>;

const ValueMatcher = P.optional(P.union(P.string, null));
const LanguageMatcher = P.when(
  (language: unknown): language is LanguageType => LanguageEnum.safeParse(language).success,
);
const LanguageTextsMatcher = P.optional(
  P.union(P.array({ language: LanguageMatcher, text: P.string }), null),
);

/**
 * Distinguishes a "group" column (flattened into N inline-editable sub-cells),
 * a "table" column (a nested SubmodelElementList, drilled into via the
 * drawer rather than edited inline), from a "scalar" one (a single
 * inline-editable cell). Also used by the read-only presentation view
 * (see apps/client/src/components/presentation/list-columns.ts) to classify
 * columns the same way the editor does.
 */
export type ColumnKind = "scalar" | "group" | "table";

export function columnKindOf(modelType: unknown): ColumnKind {
  if (modelType === AasSubmodelElements.SubmodelElementCollection) return "group";
  if (modelType === AasSubmodelElements.SubmodelElementList) return "table";
  return "scalar";
}

export function isGroupColumn(column: Column): boolean {
  return column.children !== undefined;
}

/** Flattens group columns into their sub-columns for DataTable rendering. */
export function flattenColumns(columns: Column[]): FlatColumn[] {
  return columns.flatMap((col) =>
    col.children
      ? col.children.map((subCol) => ({
          ...subCol,
          field: `${col.idShort}.${subCol.idShort}`,
          groupIdShort: col.idShort,
        }))
      : [{ ...col, field: col.idShort }],
  );
}

/** The value of a string cell. Multi-language cells have none. */
export function resolveFieldValue(rowData: Row, field: string): string | null {
  const value = rowData[field];
  return typeof value === "string" ? value : null;
}

export function setFieldValue(rowData: Row, field: string, value: Value): void {
  rowData[field] = value;
}

/** The value-only shape of a multi-language property: `[{ en: "…" }, { de: "…" }]`. */
function toValueOnlyTexts(texts: LanguageTextDto[] | null | undefined) {
  return (texts ?? []).map(({ language, text }) => ({ [language]: text }));
}

export function convertCell(value: Value, context: RowContext) {
  return match({ value, ...context })
    .with(
      {
        value: ValueMatcher,
        modelType: AasSubmodelElements.File,
        contentType: P.string,
      },
      ({ value, contentType }) => ({ value, contentType }),
    )
    .with(
      {
        value: ValueMatcher,
        modelType: AasSubmodelElements.Property,
      },
      ({ value }) => value,
    )
    .with(
      {
        value: LanguageTextsMatcher,
        modelType: AasSubmodelElements.MultiLanguageProperty,
      },
      ({ value }) => toValueOnlyTexts(value),
    )
    .otherwise(() => null);
}

/**
 * The fields of a row that can be emptied: all but the cells that open a nested table. Such a
 * cell holds a row count, not a value of its own.
 */
export function clearableFields(fields: string[], rowContext: RowContext): string[] {
  return fields.filter((field) => columnKindOf(rowContext[field]?.modelType) !== "table");
}

/** Returns the row with `fields` emptied. */
export function withEmptyValues(row: Row, fields: string[]): Row {
  return { ...row, ...Object.fromEntries(fields.map((field) => [field, null])) };
}

/**
 * Returns the row context for emptying `fields`: every File cell among them gets the content
 * type of an empty file, whether it holds a file or not.
 */
export function withEmptyFileContentType(rowContext: RowContext, fields: string[]): RowContext {
  const emptiedFileCells = Object.fromEntries(
    fields
      .filter((field) => rowContext[field]?.modelType === AasSubmodelElements.File)
      .map((field) => [field, { ...rowContext[field], contentType: EMPTY_FILE_CONTENT_TYPE }]),
  );
  return { ...rowContext, ...emptiedFileCells };
}

/** Converts a flat row (dot-notation keys) into the nested request DTO the backend expects. */
export function convertRowToRequestDto(row: Row, rowsContext: RowContext[]): ValueRequestDto {
  const rowContext = rowsContext.find((r) => r.idShort === row.idShort);
  if (!rowContext) {
    throw new Error(`Row context not found for idShort: ${row.idShort}`);
  }

  const requestDto: Record<string, any> = {};
  for (const [field, value] of Object.entries(row)) {
    if (field === "idShort") continue; // skip Id of row
    // Table columns are never edited via the bulk scalar-cell save — their
    // data is mutated through their own column/row endpoints when drilled
    // into. The $value PATCH is a field-level merge, so omitting them here
    // leaves their stored value untouched rather than wiping it.
    if (rowContext[field]?.modelType === AasSubmodelElements.SubmodelElementList) continue;
    const converted = convertCell(value, rowContext[field]);
    const dotIndex = field.indexOf(".");
    if (dotIndex === -1) {
      requestDto[field] = converted;
    } else {
      const groupKey = field.slice(0, dotIndex);
      const subKey = field.slice(dotIndex + 1);
      requestDto[groupKey] = { ...requestDto[groupKey], [subKey]: converted };
    }
  }

  return ValueSchema.parse(requestDto);
}

/** Adds/updates `columns` in place from the list's header row, removing columns no longer present. */
export function convertDataToColumns(
  columns: Column[],
  newData: SubmodelElementListResponseDto,
  selectedLanguage: LanguageType,
): void {
  if (newData.value.length === 0) return;

  const headerRow = SubmodelElementCollectionJsonSchema.parse(newData.value[0]);
  const newColIds = new Set(headerRow.value.map((col: any) => col.idShort));
  // Remove top-level columns no longer present (e.g. moved into a group)
  for (let i = columns.length - 1; i >= 0; i--) {
    if (!newColIds.has(columns[i]!.idShort)) {
      columns.splice(i, 1);
    }
  }

  for (const [index, col] of headerRow.value.entries()) {
    const children: Column[] | undefined =
      columnKindOf(col.modelType) === "group"
        ? ((col.value as any[]) ?? []).map((subCol: any) => ({
            idShort: subCol.idShort,
            label: resolveLanguageTexts(subCol.displayName, selectedLanguage, subCol.idShort),
            plain: subCol,
          }))
        : undefined;

    const column: Column = {
      idShort: col.idShort,
      label: resolveLanguageTexts(col.displayName, selectedLanguage, col.idShort),
      plain: col,
      children,
    };

    const currentIndex = columns.findIndex((c) => c.idShort === col.idShort);
    if (currentIndex === -1) {
      columns.splice(index, 0, column);
    } else {
      const foundColumn = columns[currentIndex]!;
      if (foundColumn.label !== column.label) foundColumn.label = column.label;
      foundColumn.plain = column.plain;
      foundColumn.children = children;
      // Reordering (e.g. reorderColumn) changes position without changing set
      // membership, so the update above alone would leave stale array order.
      if (currentIndex !== index) {
        columns.splice(currentIndex, 1);
        columns.splice(index, 0, foundColumn);
      }
    }
  }
}

function convertLeafColumn(v: any): { value: Value; context: any } {
  return match(v)
    .returnType<{ value: Value; context: any }>()
    .with(
      {
        contentType: P.string,
        modelType: AasSubmodelElements.File,
        value: ValueMatcher,
      },
      ({ value, contentType, modelType }) => ({
        value: value ?? null,
        context: { contentType, modelType },
      }),
    )
    .with(
      {
        modelType: AasSubmodelElements.Property,
        value: ValueMatcher,
      },
      ({ value, modelType }) => ({
        value: value ?? null,
        context: { modelType },
      }),
    )
    .with(
      {
        modelType: AasSubmodelElements.MultiLanguageProperty,
        value: LanguageTextsMatcher,
      },
      ({ value, modelType }) => ({
        value: value ?? [],
        context: { modelType },
      }),
    )
    .otherwise(() => {
      throw new Error(`Unsupported model type: ${v.modelType}`);
    });
}

/** Adds/updates `rows`/`rowsContext` in place from the list's data rows. */
export function convertDataToRows(
  rows: Row[],
  rowsContext: RowContext[],
  newData: SubmodelElementListResponseDto,
): void {
  const newRowIds = new Set(newData.value.map((row: any) => row.idShort));
  // Remove rows no longer present in the response
  for (let i = rows.length - 1; i >= 0; i--) {
    if (!newRowIds.has(rows[i]!.idShort)) {
      rows.splice(i, 1);
    }
  }
  // Remove rowsContext entries no longer present in the response
  for (let i = rowsContext.length - 1; i >= 0; i--) {
    if (!newRowIds.has(rowsContext[i]!.idShort)) {
      rowsContext.splice(i, 1);
    }
  }

  for (const [index, row] of newData.value.entries()) {
    const parsedRow = SubmodelElementCollectionJsonSchema.parse(row);
    const foundRow = rows.find((r) => r.idShort === row.idShort);
    const foundRowContext = rowsContext.find((r) => r.idShort === row.idShort);
    const rowToModify: Row = foundRow || { idShort: row.idShort };
    const rowContextToModify: RowContext = foundRowContext || { idShort: row.idShort };

    // dot-notation flat key (e.g. "Group1.SubCol1"), matching FlatColumn.field.
    const newFieldKeys = new Set<string>();

    for (const col of parsedRow.value) {
      if (columnKindOf(col.modelType) === "group") {
        for (const subCol of (col.value as any[]) ?? []) {
          const { value, context } = convertLeafColumn(subCol);
          const flatKey = `${col.idShort}.${subCol.idShort}`;
          rowToModify[flatKey] = value;
          rowContextToModify[flatKey] = context;
          newFieldKeys.add(flatKey);
        }
      } else if (columnKindOf(col.modelType) === "table") {
        // A nested table's element 0 doubles as both its column-defining
        // header *and* a real, user-visible first row (mirroring how the
        // outer table itself displays its own row 0) — so every element
        // counts as a row, none are structural-only.
        const rowCount = (col.value as any[])?.length ?? 0;
        rowToModify[col.idShort] = String(rowCount);
        rowContextToModify[col.idShort] = { modelType: col.modelType, plain: col };
        newFieldKeys.add(col.idShort);
      } else {
        const { value, context } = convertLeafColumn(col);
        rowToModify[col.idShort] = value;
        rowContextToModify[col.idShort] = context;
        newFieldKeys.add(col.idShort);
      }
    }

    for (const key of Object.keys(rowToModify)) {
      if (key !== "idShort" && !newFieldKeys.has(key)) {
        delete rowToModify[key];
        delete rowContextToModify[key];
      }
    }

    if (!foundRow) {
      rows.splice(index, 0, rowToModify);
    }
    if (!foundRowContext) {
      rowsContext.splice(index, 0, rowContextToModify);
    }
  }
}
