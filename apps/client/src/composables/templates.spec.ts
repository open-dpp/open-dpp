import { DigitalProductDocumentStatusDto, type LanguageTextDto, Populates } from "@open-dpp/dto";
import { templatesPlainFactory } from "@open-dpp/testing";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { HTTPCode } from "../stores/http-codes.ts";
import { useNotificationStore } from "../stores/notification.ts";
import { useTemplates } from "./templates.ts";

const mocks = vi.hoisted(() => {
  return {
    createTemplate: vi.fn(),
    fetchTemplates: vi.fn(),
    importOfficial: vi.fn(),
    copy: vi.fn(),
    routerPush: vi.fn(),
  };
});

vi.mock("../lib/api-client", () => ({
  default: {
    setActiveOrganizationId: vi.fn(),
    dpp: {
      templates: {
        create: mocks.createTemplate,
        getAll: mocks.fetchTemplates,
        importOfficial: mocks.importOfficial,
        copy: mocks.copy,
      },
    },
  },
}));

vi.mock("vue-router", () => ({
  useRoute: () => ({ path: "/templates" }),
  useRouter: () => ({
    push: mocks.routerPush,
  }),
}));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));

describe("templates", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
  });

  const mountedWrappers: Array<ReturnType<typeof mount>> = [];

  function mountHarness() {
    const Harness = defineComponent({
      name: "use-templates-harness",
      setup() {
        const api = useTemplates();
        return { api };
      },
      template: "<div></div>",
    });

    const wrapper = mount(Harness);
    mountedWrappers.push(wrapper);
    return {
      wrapper,
      ...(wrapper.vm.api as ReturnType<typeof useTemplates>),
    };
  }

  it("should create template", async () => {
    const templatesStore = mountHarness();
    const t1 = templatesPlainFactory.build();

    mocks.createTemplate.mockResolvedValueOnce({ data: t1, status: HTTPCode.CREATED });
    const templates = { paging_metadata: { cursor: t1.id }, result: [t1] };
    mocks.fetchTemplates.mockResolvedValueOnce({ data: templates });
    const displayName: LanguageTextDto[] = [{ language: "en", text: "test" }];
    await templatesStore.createTemplate({ displayName });
    expect(mocks.createTemplate).toHaveBeenCalledWith({
      environment: {
        assetAdministrationShells: [
          {
            displayName,
          },
        ],
      },
    });
    expect(mocks.routerPush).toHaveBeenCalledWith(`/templates/${t1.id}`);
  });

  it("should fetch templates", async () => {
    const { templates, fetchTemplates } = mountHarness();
    const t1 = templatesPlainFactory.build();
    const templatesResponse = { paging_metadata: { cursor: t1.id }, result: [t1] };
    mocks.fetchTemplates.mockResolvedValueOnce({ data: templatesResponse });
    await fetchTemplates(
      { limit: 10, cursor: undefined },
      { status: [DigitalProductDocumentStatusDto.Archived] },
    );
    expect(mocks.fetchTemplates).toHaveBeenCalledWith({
      pagination: { limit: 10, cursor: undefined },
      populate: [Populates.assetAdministrationShells],
      filter: { status: [DigitalProductDocumentStatusDto.Archived] },
    });
    expect(templates.value).toEqual(templatesResponse);
  });

  it("should import official templates and show a success notification when none fail", async () => {
    const { importOfficialTemplates, importingOfficialTemplates } = mountHarness();
    mocks.importOfficial.mockResolvedValueOnce({
      data: { imported: [{ fileName: "battery.json", templateId: "t1" }], failed: [] },
    });

    const promise = importOfficialTemplates();
    expect(importingOfficialTemplates.value).toBe(true);
    await promise;

    expect(importingOfficialTemplates.value).toBe(false);
    const notificationStore = useNotificationStore();
    expect(notificationStore.notifications).toHaveLength(1);
    expect(notificationStore.notifications[0]).toEqual(
      expect.objectContaining({ message: "templates.importOfficialSuccess" }),
    );
  });

  it("should show a warning notification when some official templates fail to import", async () => {
    const { importOfficialTemplates } = mountHarness();
    mocks.importOfficial.mockResolvedValueOnce({
      data: {
        imported: [{ fileName: "battery.json", templateId: "t1" }],
        failed: [{ fileName: "broken.json", reason: "Invalid import data format" }],
      },
    });

    await importOfficialTemplates();

    const notificationStore = useNotificationStore();
    expect(notificationStore.notifications).toHaveLength(1);
    expect(notificationStore.notifications[0]).toEqual(
      expect.objectContaining({ message: "templates.importOfficialPartialFailure" }),
    );
  });

  it("should show an error notification when the import request itself fails", async () => {
    const { importOfficialTemplates } = mountHarness();
    mocks.importOfficial.mockRejectedValueOnce(new Error("network error"));

    await importOfficialTemplates();

    const notificationStore = useNotificationStore();
    expect(notificationStore.notifications).toHaveLength(1);
    expect(notificationStore.notifications[0]).toEqual(
      expect.objectContaining({ message: "templates.importOfficialError" }),
    );
  });

  it("should copy a template, notify and navigate to the copy", async () => {
    const { copyTemplate } = mountHarness();
    const copy = templatesPlainFactory.build();
    mocks.copy.mockResolvedValueOnce({ data: copy, status: HTTPCode.CREATED });

    await copyTemplate("source-id");

    expect(mocks.copy).toHaveBeenCalledWith("source-id");
    const notificationStore = useNotificationStore();
    expect(notificationStore.notifications[0]).toEqual(
      expect.objectContaining({ message: "templates.copySuccess" }),
    );
    expect(mocks.routerPush).toHaveBeenCalledWith(`/templates/${copy.id}`);
  });

  it("should show an error notification and stay on the page when copying fails", async () => {
    const { copyTemplate } = mountHarness();
    mocks.copy.mockRejectedValueOnce(new Error("network error"));

    await copyTemplate("source-id");

    const notificationStore = useNotificationStore();
    expect(notificationStore.notifications).toHaveLength(1);
    expect(notificationStore.notifications[0]).toEqual(
      expect.objectContaining({ message: "templates.copyError" }),
    );
    expect(mocks.routerPush).not.toHaveBeenCalled();
  });
});
