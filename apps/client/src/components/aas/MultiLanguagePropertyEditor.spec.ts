import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

// Kept out of this spec's module graph: they reach api-client.ts's module-level config fetch
// (base form) or import every editor component (aas-drawer).
vi.mock("./SubmodelBaseForm.vue", () => ({
  default: { name: "SubmodelBaseForm", template: `<div />` },
}));
vi.mock("./form/LanguageTextArrayForm.vue", () => ({
  default: { name: "LanguageTextArrayForm", template: `<div />` },
}));
vi.mock("./form/FormContainer.vue", () => ({
  default: { name: "FormContainer", template: "<div><slot /></div>" },
}));
vi.mock("../../composables/aas-drawer.ts", () => ({
  EditorMode: { CREATE: "CREATE", EDIT: "EDIT" },
}));
// The permission system has its own spec (aas-ability.spec.ts); here every edit is allowed.
vi.mock("../../composables/aas-ability.ts", () => ({
  useAasAbility: () => ({ can: () => true }),
}));

import MultiLanguagePropertyEditor from "./MultiLanguagePropertyEditor.vue";

async function submit(isEditingRestrictedToData: boolean) {
  const callback = vi.fn().mockResolvedValue(undefined);
  const savePermissions = vi.fn().mockResolvedValue(undefined);
  const wrapper = mount(MultiLanguagePropertyEditor, {
    props: {
      data: {
        idShort: "Handling",
        displayName: [{ language: "en", text: "Handling" }],
        description: [],
        value: [{ language: "en", text: "Fragile" }],
      },
      path: { submodelId: "submodel-1", idShortPathIncludingSubmodel: "Docs.Handling" },
      callback,
      isReadOnly: false,
      isEditingRestrictedToData,
      getAccessPermissionRules: () => [],
      modifyShell: vi.fn(),
      deletePolicyBySubjectAndObject: vi.fn(),
    } as any,
    global: {
      components: {
        PermissionsForm: {
          name: "PermissionsForm",
          methods: { savePermissions },
          template: `<div />`,
        },
      },
    },
  });
  await (wrapper.vm as unknown as { submit: () => Promise<void> }).submit();
  await flushPromises();
  return { callback, savePermissions };
}

describe("MultiLanguagePropertyEditor", () => {
  it.each([
    { restricted: false, permissionSaves: 1 },
    { restricted: true, permissionSaves: 0 },
  ])(
    "saves the texts, and permissions only when unrestricted (restricted: $restricted)",
    async ({ restricted, permissionSaves }) => {
      const { callback, savePermissions } = await submit(restricted);

      expect(savePermissions).toHaveBeenCalledTimes(permissionSaves);
      expect(callback).toHaveBeenCalledTimes(1);
    },
  );
});
