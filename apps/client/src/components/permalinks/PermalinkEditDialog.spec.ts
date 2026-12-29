import type { PermalinkPublicDto } from "@open-dpp/dto";
import { PermalinkKind } from "@open-dpp/dto";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import Button from "primevue/button";
import PrimeVue from "primevue/config";
import Dialog from "primevue/dialog";
import InputText from "primevue/inputtext";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import enUS from "../../translations/en-US.json";
import PermalinkEditDialog from "./PermalinkEditDialog.vue";

const mocks = vi.hoisted(() => ({ updateById: vi.fn() }));

vi.mock("../../lib/api-client", () => ({
  default: { dpp: { permalinks: { updateById: mocks.updateById } } },
}));

const i18n = createI18n({ legacy: false, locale: "en", messages: { en: enUS } });

const permalink: PermalinkPublicDto = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: PermalinkKind.OPEN_DPP,
  passportId: "22222222-2222-4222-8222-222222222222",
  // Given before "api" was reserved, so a request that contains it is refused
  slug: "api",
  baseUrl: null,
  publishedUrl: null,
  presentationConfigurationId: null,
  uniqueProductIdentifierId: null,
  gs1DataAttributes: null,
  isOfficial: true,
  createdAt: "2026-10-27T10:00:00.000Z",
  updatedAt: "2026-10-27T10:00:00.000Z",
  publicUrl: "https://instance.example.com/p/api",
  fallbackBaseUrl: "https://instance.example.com/p",
  fallbackBaseUrlSource: "instance",
};

describe("PermalinkEditDialog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
    mocks.updateById.mockResolvedValue({ data: permalink });
  });

  async function save(changes: { slug?: string; baseUrl?: string }) {
    const wrapper = mount(PermalinkEditDialog, {
      props: { visible: true, permalink },
      global: {
        plugins: [i18n, PrimeVue],
        components: { Button, Dialog, InputText },
        stubs: { teleport: true, transition: true },
      },
    });
    await flushPromises();
    if (changes.slug !== undefined) {
      await wrapper.find('[data-testid="permalink-edit-slug"]').setValue(changes.slug);
    }
    if (changes.baseUrl !== undefined) {
      await wrapper.find('[data-testid="permalink-edit-base-url"]').setValue(changes.baseUrl);
    }
    await wrapper.find('[data-testid="permalink-edit-save"]').trigger("click");
    await flushPromises();
  }

  it("does not send a slug that was not changed", async () => {
    await save({ baseUrl: "https://id.example.com" });

    expect(mocks.updateById).toHaveBeenCalledExactlyOnceWith(permalink.id, {
      baseUrl: "https://id.example.com",
    });
  });

  it.each([
    ["widget", "widget"],
    ["", null],
  ])("sends the changed slug %j", async (entered, slug) => {
    await save({ slug: entered });

    expect(mocks.updateById).toHaveBeenCalledExactlyOnceWith(permalink.id, { slug, baseUrl: null });
  });
});
