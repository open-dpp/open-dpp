import { Battery_Passport } from "./battery-passport";
import { expect } from "../fixtures";
import { ApiBase } from "../config";
import { ORGANIZATION_ID_HEADER } from "./organizations";

/** The table of the battery template whose first column holds files: section and table. */
export const BATTERY_LABELS_TABLE = "symbolsAndLabels.labels";

/** A submodel element of a template, as far as cutting down a table needs it. */
type TemplateElement = { idShort: string; modelType: string; value?: unknown };

/**
 * The battery template with the labels table cut down to its file column. A table with a single
 * column has no other column to share its width with.
 */
export function batteryTemplateWithOnlyTheFileColumn(): typeof Battery_Passport {
  const [section, table] = BATTERY_LABELS_TABLE.split(".");
  const keepFileCells = (row: TemplateElement): TemplateElement => ({
    ...row,
    value: (row.value as TemplateElement[]).filter((cell) => cell.modelType === "File"),
  });
  const submodels = Battery_Passport.environment.submodels.map((submodel) =>
    submodel.idShort !== section
      ? submodel
      : {
          ...submodel,
          submodelElements: (submodel.submodelElements as TemplateElement[]).map((element) =>
            element.idShort !== table
              ? element
              : { ...element, value: (element.value as TemplateElement[]).map(keepFileCells) },
          ),
        },
  );
  return {
    ...Battery_Passport,
    environment: { ...Battery_Passport.environment, submodels },
  } as typeof Battery_Passport;
}

export async function createBatteryTemplate(
  request: any,
  orgaId: string,
  templateData: typeof Battery_Passport = Battery_Passport,
) {
  const headers = { [ORGANIZATION_ID_HEADER]: orgaId, "Content-Type": "application/json" };
  const response = await request.post(`${ApiBase}/templates/import`, {
    data: templateData,
    headers,
  });
  expect(response.ok()).toBeTruthy();
  return await response.json();
}

export async function deleteTemplate(request: any, orgaId: string, templateId: string) {
  const headers = { [ORGANIZATION_ID_HEADER]: orgaId };
  await request.delete(`${ApiBase}/templates/${templateId}`, { headers });
}
