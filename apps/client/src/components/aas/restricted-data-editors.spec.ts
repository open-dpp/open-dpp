import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

// Stands for the name inputs of each editor: it shows what the form holds for them.
const { nameInputs } = vi.hoisted(() => ({
  nameInputs: async () => {
    const { useField } = await import("vee-validate");
    return {
      default: {
        setup: () => ({ displayName: useField<{ text: string }[]>("displayName").value }),
        template: `<span data-cy="name">{{ displayName?.map((name) => name.text).join() }}</span>`,
      },
    };
  },
}));

// Kept out of this spec's module graph: they reach api-client.ts's module-level config fetch
// (forms) or import every editor component (aas-drawer).
vi.mock("./SubmodelBaseForm.vue", () => nameInputs());
vi.mock("./PropertyForm.vue", () => nameInputs());
vi.mock("./FileForm.vue", () => nameInputs());
vi.mock("./form/LanguageTextArrayForm.vue", () => ({ default: { template: "<div />" } }));
vi.mock("./form/FormContainer.vue", () => ({ default: { template: "<div><slot /></div>" } }));
vi.mock("../../composables/aas-drawer.ts", () => ({
  EditorMode: { CREATE: "CREATE", EDIT: "EDIT" },
}));
// The permission system has its own spec (aas-ability.spec.ts); here every edit is allowed.
vi.mock("../../composables/aas-ability.ts", () => ({
  useAasAbility: () => ({ can: () => true }),
}));

import FileEditor from "./FileEditor.vue";
import MultiLanguagePropertyEditor from "./MultiLanguagePropertyEditor.vue";
import PropertyEditor from "./PropertyEditor.vue";

const editors = [
  { name: "PropertyEditor", editor: PropertyEditor, data: { valueType: "String", value: "x" } },
  {
    name: "FileEditor",
    editor: FileEditor,
    data: { contentType: "application/pdf", value: "media-1" },
  },
  {
    name: "MultiLanguagePropertyEditor",
    editor: MultiLanguagePropertyEditor,
    data: { value: [{ language: "en", text: "x" }] },
  },
];

async function open(editor: any, data: object, isEditingRestrictedToData: boolean, name: string) {
  const callback = vi.fn().mockResolvedValue(undefined);
  const wrapper = mount(editor, {
    props: {
      data: {
        idShort: "element",
        displayName: [{ language: "en", text: name }],
        description: [],
        ...data,
      },
      path: { submodelId: "submodel-1", idShortPathIncludingSubmodel: "Docs.element" },
      callback,
      isReadOnly: false,
      isEditingRestrictedToData,
      getAccessPermissionRules: () => [],
      modifyShell: vi.fn(),
      deletePolicyBySubjectAndObject: vi.fn(),
    } as any,
    global: {
      components: {
        PermissionsForm: { template: `<div />`, methods: { savePermissions: async () => {} } },
      },
    },
  });
  await flushPromises();
  return { wrapper, callback };
}

/** Submits an element whose name, taken over from its template, is empty. */
async function submit(editor: any, data: object, isEditingRestrictedToData: boolean) {
  const { wrapper, callback } = await open(editor, data, isEditingRestrictedToData, "");
  await (wrapper.vm as unknown as { submit: () => Promise<void> }).submit();
  await flushPromises();
  return callback;
}

describe.each(editors)("$name", ({ editor, data }) => {
  it("shows the stored name while restricted to data", async () => {
    const { wrapper } = await open(editor, data, true, "Handling");

    expect(wrapper.get('[data-cy="name"]').text()).toBe("Handling");
  });

  it("saves the value despite an empty name while restricted to data", async () => {
    const callback = await submit(editor, data, true);

    expect(callback).toHaveBeenCalledWith(expect.objectContaining({ value: data.value }));
  });

  it("asks for an empty name while it can be edited", async () => {
    const callback = await submit(editor, data, false);

    expect(callback).not.toHaveBeenCalled();
  });
});
