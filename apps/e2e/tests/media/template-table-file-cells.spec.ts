import { test } from "@playwright/test";
import {
  BATTERY_LABELS_TABLE,
  batteryTemplateWithOnlyTheFileColumn,
  createBatteryTemplate,
  deleteTemplate,
} from "../api/templates";
import { getOrganizationId } from "../helpers/organizations";
import { TemplateTableFileCells } from "./template-table-file-cells";

test("a table with only a file column offers to choose a file without scrolling to the side", async ({
  page,
}) => {
  const orgId = await getOrganizationId(page);
  if (!orgId) throw new Error("the setup should have selected an organization");
  // Through the API: the file cells are under test here, not the editor that builds a table.
  const template = await createBatteryTemplate(
    page.request,
    orgId,
    batteryTemplateWithOnlyTheFileColumn(),
  );
  try {
    const fileCells = new TemplateTableFileCells(page, {
      orgId,
      templateId: template.id,
      path: BATTERY_LABELS_TABLE,
    });
    await fileCells.goto();

    await fileCells.expectEditButtonInView(1);
  } finally {
    await deleteTemplate(page.request, orgId, template.id);
  }
});
