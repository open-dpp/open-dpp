import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { describe, expect, it, vi } from "vitest";

// FileField.vue / SubmodelBaseForm.vue transitively import media/date utilities that
// reach api-client.ts's module-level config fetch — mocking the module import keeps
// that chain out of this spec's module graph. The stubs stand in for the user: the
// base form stub types an idShort and a display name, the file field stub picks a file.
vi.mock("./SubmodelBaseForm.vue", async () => {
  const { useField } = await import("vee-validate");
  return {
    default: {
      name: "SubmodelBaseForm",
      setup() {
        const { value: idShort } = useField<string>("idShort");
        const { value: displayName } =
          useField<{ language: string; text: string }[]>("displayName");
        function setName(name: string) {
          idShort.value = name;
          displayName.value = [{ language: "en", text: name }];
        }
        return { setName };
      },
      template: `<input data-cy="name" @input="setName($event.target.value)" />`,
    },
  };
});
vi.mock("./form/FileField.vue", () => ({
  default: {
    name: "FileField",
    props: ["modelValue", "contentType", "disabled"],
    emits: ["update:modelValue", "update:contentType"],
    template: `<div data-cy="file-field-stub" />`,
  },
}));
// aas-drawer.ts imports every editor component; this spec only needs its EditorMode enum.
vi.mock("../../composables/aas-drawer.ts", () => ({
  EditorMode: { CREATE: "CREATE", EDIT: "EDIT" },
}));

import FileCreateEditor from "./FileCreateEditor.vue";

const i18n = createI18n({
  locale: "en",
  legacy: false,
  messages: { en: { aasEditor: { formLabels: { value: "Value" } } } },
});

async function mountCreateEditor() {
  const callback = vi.fn().mockResolvedValue(undefined);
  const wrapper = mount(FileCreateEditor, {
    props: { data: {}, path: {}, callback } as any,
    global: { plugins: [i18n] },
  });
  await wrapper.find('[data-cy="name"]').setValue("Manual");
  return { wrapper, callback };
}

describe("FileCreateEditor", () => {
  it("creates a file field without a file", async () => {
    const { wrapper, callback } = await mountCreateEditor();

    await (wrapper.vm as unknown as { submit: () => Promise<void> }).submit();
    await flushPromises();

    expect(callback).toHaveBeenCalledTimes(1);
    const created = callback.mock.calls[0]![0];
    expect(created.idShort).toBe("Manual");
    expect(created.contentType).toBe("application/octet-stream");
    expect(created.value ?? null).toBeNull();
  });

  it("creates a file field with the picked file and its content type", async () => {
    const { wrapper, callback } = await mountCreateEditor();
    const fileField = wrapper.findComponent({ name: "FileField" });
    fileField.vm.$emit("update:contentType", "image/png");
    fileField.vm.$emit("update:modelValue", "media-1");

    await (wrapper.vm as unknown as { submit: () => Promise<void> }).submit();
    await flushPromises();

    expect(callback).toHaveBeenCalledTimes(1);
    const created = callback.mock.calls[0]![0];
    expect(created.contentType).toBe("image/png");
    expect(created.value).toBe("media-1");
  });
});
