import {
  DigitalProductDocumentStatusDto,
  type DigitalProductDocumentStatusDtoType,
  Language,
  type TemplateDto,
} from "@open-dpp/dto";
import { templatesPlainFactory } from "@open-dpp/testing";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { AxiosError, type AxiosResponse } from "axios";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import type { SpotlightCallbacks, SpotlightStation } from "../lib/tour-spotlight.ts";
import { useFirstPassportTourStore } from "../stores/first-passport-tour.ts";
import { useLayoutStore } from "../stores/layout.ts";
import { i18n } from "../translations/i18n.ts";
import { useFirstPassportTour } from "./first-passport-tour.ts";

const api = vi.hoisted(() => ({
  getTemplates: vi.fn(),
  getPassport: vi.fn(),
  saveTourProgress: vi.fn(),
}));
const addInfoNotification = vi.hoisted(() => vi.fn());
const addErrorNotification = vi.hoisted(() => vi.fn());
// What the user sees: the station the spotlight shows, null when there is none
const spotlight = vi.hoisted(() => ({
  station: null as unknown,
  callbacks: null as unknown,
  fails: false,
}));

vi.mock("../lib/api-client.ts", () => ({
  default: {
    dpp: {
      templates: { getAll: api.getTemplates },
      passports: { getById: api.getPassport },
      users: { saveTourProgress: api.saveTourProgress },
    },
  },
}));
vi.mock("../stores/notification.ts", () => ({
  useNotificationStore: () => ({ addInfoNotification, addErrorNotification }),
}));
vi.mock("../lib/tour-spotlight.ts", () => ({
  makeSpotlight: (callbacks: unknown) => {
    if (spotlight.fails) throw new Error("no spotlight");
    spotlight.callbacks = callbacks;
    return {
      show: (station: unknown) => {
        spotlight.station = station;
      },
      clear: () => {
        spotlight.station = null;
      },
    };
  },
}));

const PASSPORTS = "/organizations/org-1/passports";
const TEMPLATES = "/organizations/org-1/templates";
const SAMPLE = `${PASSPORTS}/sample-1`;

const BATTERY_NAME = "Battery passport (Light Means of Transport Feb 2027)";

function template(name: string, overrides: Partial<TemplateDto> = {}): TemplateDto {
  const plain = templatesPlainFactory.build(overrides);
  return {
    ...plain,
    environment: {
      ...plain.environment,
      assetAdministrationShells: [
        { id: `aas-of-${name}`, displayName: [{ language: Language.en, text: name }] },
      ],
    },
  } as unknown as TemplateDto;
}

const batteryTemplate = () =>
  template(BATTERY_NAME, {
    euSemantic: {
      core: { version: "0.1.0" },
      productGroup: { code: "battery", version: "0.1.0" },
      productSubGroup: { code: "lmt", version: "0.1.0-feb-27" },
    },
  });

const archived = (document: TemplateDto): TemplateDto => ({
  ...document,
  lastStatusChange: {
    ...document.lastStatusChange,
    currentStatus: DigitalProductDocumentStatusDto.Archived,
  },
});

describe("the first passport tour", () => {
  let router: Router;
  let wrapper: VueWrapper;
  let tour: ReturnType<typeof useFirstPassportTour>;
  let store: ReturnType<typeof useFirstPassportTourStore>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    spotlight.station = null;
    spotlight.fails = false;
    vi.stubGlobal("innerWidth", 1280);
    (i18n.global.locale as unknown as { value: string }).value = "en";
    api.saveTourProgress.mockResolvedValue({});
    templatesAre([template("Textile passport"), batteryTemplate()]);
    passportIs(DigitalProductDocumentStatusDto.Draft);

    setActivePinia(createPinia());
    store = useFirstPassportTourStore();
    store.isOffered = true;
    const view = { template: "<div />" };
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/organizations/:organizationId/passports", name: "passports", component: view },
        {
          path: "/organizations/:organizationId/passports/:passportId",
          name: "passport",
          component: view,
        },
        { path: "/organizations/:organizationId/templates", name: "templates", component: view },
        { path: "/media", name: "media", component: view },
      ],
    });
    await router.push(PASSPORTS);
    wrapper = mount(
      defineComponent({
        setup() {
          tour = useFirstPassportTour();
          return () => h("div");
        },
      }),
      { global: { plugins: [router, i18n] } },
    );
  });

  afterEach(() => {
    wrapper.unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function templatesAre(templates: TemplateDto[]) {
    api.getTemplates.mockImplementation(async ({ pagination, filter }) => ({
      data: {
        paging_metadata: { cursor: null },
        result: templates
          .filter(
            ({ lastStatusChange }) =>
              !filter || filter.status.includes(lastStatusChange.currentStatus),
          )
          .slice(0, pagination.limit),
      },
    }));
  }

  function passportIs(currentStatus: DigitalProductDocumentStatusDtoType) {
    api.getPassport.mockResolvedValue({ data: { lastStatusChange: { currentStatus } } });
  }

  const station = () => spotlight.station as SpotlightStation | null;
  const title = () => station()?.title;

  async function next() {
    station()!.next!.onClick();
    await flushPromises();
  }

  async function go(path: string) {
    await router.push(path);
    await flushPromises();
  }

  async function start() {
    void tour.start();
    await vi.dynamicImportSettled();
    await flushPromises();
  }

  async function reportDialog(choice: "template" | "blank" | null) {
    store.reportCreateDialog({ choice });
    await flushPromises();
  }

  async function goToAdd() {
    await start();
    await go(TEMPLATES);
    await next();
    await go(PASSPORTS);
  }

  async function createSample(choice: "template" | "blank" = "template") {
    await goToAdd();
    await reportDialog(null);
    await reportDialog(choice);
    await go(SAMPLE);
  }

  async function goToDelete() {
    await createSample();
    await next();
    await next();
  }

  async function clickTarget() {
    station()!.onTargetClick!();
    await flushPromises();
  }

  const clickX = () => (spotlight.callbacks as SpotlightCallbacks).onClose();

  async function narrowWindow() {
    vi.stubGlobal("innerWidth", 1000);
    window.dispatchEvent(new Event("resize"));
    await flushPromises();
  }

  async function pressEscape() {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
  }

  it("leads from the templates to a sample passport and deletes it again", async () => {
    const titles: (string | undefined)[] = [];
    const note = () => titles.push(title());

    await start();
    note();
    await go(TEMPLATES);
    note();
    await next();
    note();
    await go(PASSPORTS);
    note();
    await reportDialog(null);
    note();
    await reportDialog("template");
    note();
    await go(SAMPLE);
    note();
    await next();
    note();
    await next();
    note();
    await clickTarget();
    note();
    store.reportDeletion({ documentId: "sample-1", succeeded: true });
    await go(PASSPORTS);
    note();
    await next();

    expect(titles).toEqual([
      "Start with the templates",
      BATTERY_NAME,
      "On to the passports",
      "Add a passport",
      "Choose a template",
      "Create the passport",
      "Your passport is ready",
      "See it the way your customer does",
      "Delete the sample",
      "Confirm the deletion",
      "You know the way now",
    ]);
    expect(station()).toBeNull();
    expect(addInfoNotification).not.toHaveBeenCalled();
  });

  it("saves that the tour is done as soon as it starts", async () => {
    await start();

    expect(api.saveTourProgress).toHaveBeenCalledOnce();
  });

  it("saves that the tour is done and shows no station when it is declined", async () => {
    tour.decline();
    await flushPromises();

    expect(api.saveTourProgress).toHaveBeenCalledOnce();
    expect(store.isOffered).toBe(false);
    expect(station()).toBeNull();
  });

  it("withdraws the offer without an answer when the user leaves the list", async () => {
    await go("/media");

    expect(store.isOffered).toBe(false);
    expect(api.saveTourProgress).not.toHaveBeenCalled();
  });

  describe("the template", () => {
    it("waits for the battery template while the templates are imported", async () => {
      templatesAre([]);
      await start();
      expect(tour.preparing.value).toBe(true);
      expect(station()).toBeNull();

      templatesAre([batteryTemplate()]);
      await vi.advanceTimersByTimeAsync(2_000);

      expect(title()).toBe("Start with the templates");
      expect(store.isOffered).toBe(false);
    });

    it("uses the first template after 10 seconds without the battery template", async () => {
      templatesAre([template("Textile passport"), template("Steel passport")]);
      await start();
      await vi.advanceTimersByTimeAsync(9_000);
      expect(station()).toBeNull();
      await vi.advanceTimersByTimeAsync(2_000);

      await go(TEMPLATES);
      expect(title()).toBe("Textile passport");
      await next();
      await go(PASSPORTS);
      await reportDialog(null);
      expect(station()!.text).toContain("“Textile passport”");
    });

    it("uses the first template without waiting when the battery template is not on the first page", async () => {
      const others = Array.from({ length: 10 }, (_, i) => template(`Template ${i}`));
      templatesAre([...others, batteryTemplate()]);
      await start();
      await go(TEMPLATES);

      expect(title()).toBe("Template 0");
    });

    it("goes straight to the blank passport when there is no template", async () => {
      templatesAre([]);
      await start();
      await vi.advanceTimersByTimeAsync(11_000);

      expect(title()).toBe("Add a passport");
      await reportDialog(null);
      expect(title()).toBe("Start without a template");
    });

    it("takes an organization with archived templates only for one without templates", async () => {
      templatesAre([archived(template("Old passport"))]);
      await start();
      await vi.advanceTimersByTimeAsync(11_000);

      expect(title()).toBe("Add a passport");
    });

    it("names a template that is visible in the list, where archived ones take up room", async () => {
      const old = Array.from({ length: 9 }, (_, i) => archived(template(`Old ${i}`)));
      templatesAre([...old, template("Textile passport"), batteryTemplate()]);
      await start();
      await go(TEMPLATES);

      expect(title()).toBe("Textile passport");
    });

    it("skips the explanation when the first page shows only archived templates", async () => {
      const old = Array.from({ length: 10 }, (_, i) => archived(template(`Old ${i}`)));
      templatesAre([...old, batteryTemplate()]);
      await start();
      await go(TEMPLATES);

      expect(title()).toBe("On to the passports");
    });

    it("stays ended when the user ends the tour while the template is looked up", async () => {
      await start();
      let answer = (_response: unknown) => {};
      api.getTemplates.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      await go(TEMPLATES);
      clickX();

      answer({ data: { paging_metadata: { cursor: null }, result: [] } });
      await flushPromises();

      expect(station()).toBeNull();
    });

    it("goes on without a template when the search is not answered within 10 seconds", async () => {
      api.getTemplates.mockReturnValue(new Promise(() => {}));
      await start();
      await vi.advanceTimersByTimeAsync(9_900);
      expect(tour.preparing.value).toBe(true);

      await vi.advanceTimersByTimeAsync(200);

      expect(tour.preparing.value).toBe(false);
      expect(title()).toBe("Add a passport");
    });

    it("does not start when the offer is declined while it waits", async () => {
      templatesAre([]);
      await start();
      tour.decline();
      await vi.advanceTimersByTimeAsync(20_000);

      expect(station()).toBeNull();
      expect(tour.preparing.value).toBe(false);
      expect(api.saveTourProgress).toHaveBeenCalledOnce();
    });
  });

  describe("the create dialog", () => {
    it("goes back to the add button when the dialog is closed", async () => {
      await goToAdd();
      await reportDialog(null);
      await pressEscape();
      store.reportCreateDialog(null);
      await flushPromises();

      expect(title()).toBe("Add a passport");
    });

    it("offers to keep the choice of a dialog that is opened again", async () => {
      await goToAdd();
      await reportDialog("template");
      expect(title()).toBe("Choose a template");

      await next();

      expect(title()).toBe("Create the passport");
    });

    it("does not take the dialog for closed when the created passport loads", async () => {
      await goToAdd();
      await reportDialog(null);
      await reportDialog("blank");

      // the layout takes the list and its dialog away before the route changes
      useLayoutStore().isPageLoading = true;
      store.reportCreateDialog(null);
      await flushPromises();
      expect(title()).toBe("Create the passport");

      await go(SAMPLE);
      expect(title()).toBe("Your passport is ready");
    });

    it("takes the button back when the remembered choice is undone", async () => {
      await goToAdd();
      await reportDialog("blank");
      expect(station()!.next).toBeDefined();

      await reportDialog(null);

      expect(title()).toBe("Choose a template");
      expect(station()!.next).toBeUndefined();
    });

    it("goes on in the editor when the dialog is closed while the passport is created", async () => {
      await goToAdd();
      await reportDialog(null);
      await reportDialog("template");
      await clickTarget();
      store.reportCreateDialog(null);
      await flushPromises();

      await go(SAMPLE);

      expect(title()).toBe("Your passport is ready");
    });

    it("says that a blank passport is empty", async () => {
      await createSample("blank");

      expect(station()!.text).toContain("still empty");
    });
  });

  describe("ending it early", () => {
    it.each([
      ["X", clickX],
      ["Escape", pressEscape],
      ["leaving the path", () => go("/media")],
      ["a missing control", () => (spotlight.callbacks as SpotlightCallbacks).onMissing()],
    ])("ends with %s and says that the sample passport stays", async (_way, end) => {
      await createSample();

      await end();

      expect(station()).toBeNull();
      expect(addInfoNotification).toHaveBeenCalledExactlyOnceWith(
        "The sample passport stays in your list. You can remove it there.",
      );
    });

    it("says that the sample passport stays when it is created after the end", async () => {
      await goToAdd();
      await reportDialog(null);
      await reportDialog("template");
      await clickTarget();
      clickX();
      expect(addInfoNotification).not.toHaveBeenCalled();

      await go(SAMPLE);

      expect(station()).toBeNull();
      expect(addInfoNotification).toHaveBeenCalledOnce();
    });

    async function goBackDuringCreation() {
      await goToAdd();
      await reportDialog(null);
      await reportDialog("template");
      await clickTarget();
      await go(TEMPLATES);
      expect(station()).toBeNull();
      expect(addInfoNotification).not.toHaveBeenCalled();
    }

    it("says that the sample passport stays when the user goes back while it is created", async () => {
      await goBackDuringCreation();

      await go(SAMPLE);
      store.reportCreation({ succeeded: true });
      await flushPromises();

      expect(addInfoNotification).toHaveBeenCalledOnce();
    });

    it("says that the sample passport stays when its editor does not open", async () => {
      await goBackDuringCreation();

      store.reportCreation({ succeeded: true });
      await flushPromises();

      expect(addInfoNotification).toHaveBeenCalledOnce();
    });

    it("does not take another passport for the sample when the creation has failed", async () => {
      await goBackDuringCreation();

      store.reportCreation({ succeeded: false });
      await flushPromises();
      await go(`${PASSPORTS}/other-1`);

      expect(addInfoNotification).not.toHaveBeenCalled();
    });

    it("does not say that the sample passport stays while it is deleted", async () => {
      await goToDelete();
      await clickTarget();
      await clickTarget();
      clickX();

      store.reportDeletion({ documentId: "sample-1", succeeded: true });
      await go(PASSPORTS);

      expect(addInfoNotification).not.toHaveBeenCalled();
    });

    it("says that the sample passport stays when its deletion fails after the end", async () => {
      await goToDelete();
      await clickTarget();
      await clickTarget();
      clickX();

      store.reportDeletion({ documentId: "sample-1", succeeded: false });
      await flushPromises();

      expect(addInfoNotification).toHaveBeenCalledOnce();
    });

    it("ends when the window gets too narrow for the sidebar it points at", async () => {
      await start();

      await narrowWindow();

      expect(station()).toBeNull();
    });

    it("withdraws the offer when the window gets too narrow", async () => {
      await narrowWindow();

      expect(store.isOffered).toBe(false);
      expect(api.saveTourProgress).not.toHaveBeenCalled();
    });

    it("says so when the tour cannot start", async () => {
      spotlight.fails = true;

      await start();

      expect(tour.preparing.value).toBe(false);
      expect(addErrorNotification).toHaveBeenCalledExactlyOnceWith(
        "The tour could not be started.",
      );
    });

    it("says nothing when there is no sample passport", async () => {
      await start();

      await pressEscape();

      expect(station()).toBeNull();
      expect(addInfoNotification).not.toHaveBeenCalled();
    });

    it("does not take going back in the browser for the deletion", async () => {
      await goToDelete();
      await clickTarget();

      await go(PASSPORTS);

      expect(station()).toBeNull();
      expect(addInfoNotification).toHaveBeenCalledOnce();
    });
  });

  describe("deleting the sample passport", () => {
    it("ends with a note when the passport is no longer a draft", async () => {
      await createSample();
      await next();
      passportIs(DigitalProductDocumentStatusDto.Published);
      await next();

      expect(title()).toBe("The tour ends here");
      await next();
      expect(station()).toBeNull();
      expect(addInfoNotification).not.toHaveBeenCalled();
    });

    it("returns to the trash icon when the deletion fails", async () => {
      await goToDelete();
      await clickTarget();
      await clickTarget();

      store.reportDeletion({ documentId: "sample-1", succeeded: false });
      await flushPromises();

      expect(title()).toBe("Delete the sample");
    });

    it("ends without a word about the list when someone else has deleted the passport", async () => {
      await createSample();
      await next();
      api.getPassport.mockRejectedValue(
        new AxiosError("gone", undefined, undefined, undefined, { status: 404 } as AxiosResponse),
      );
      await next();

      expect(station()).toBeNull();
      expect(addInfoNotification).not.toHaveBeenCalled();
    });
  });
});
