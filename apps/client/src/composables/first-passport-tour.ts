import { DigitalProductDocumentStatusDto, Populates, type TemplateDto } from "@open-dpp/dto";
import { useEventListener } from "@vueuse/core";
import { isAxiosError } from "axios";
import { onScopeDispose, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import apiClient from "../lib/api-client.ts";
import {
  findConfirmButton,
  findDocumentRow,
  findTourTarget,
  isTourTemplate,
  TEMPLATES_ON_FIRST_PAGE,
  TourTarget,
  type TourTargetType,
} from "../lib/first-passport-tour.ts";
import type { Spotlight, SpotlightStation } from "../lib/tour-spotlight.ts";
import { useFirstPassportTourStore } from "../stores/first-passport-tour.ts";
import { HTTPCode } from "../stores/http-codes.ts";
import { useLayoutStore } from "../stores/layout.ts";
import { useNotificationStore } from "../stores/notification.ts";
import { useAasUtils } from "./aas-utils.ts";

const TEMPLATE_TIMEOUT_MS = 10_000;
const TEMPLATE_POLL_MS = 1_000;
// More than the first page, so that the tour does not wait for a template that is further behind
const TEMPLATES_TO_SEARCH = 100;

type Station =
  // on the passport list
  | "openTemplates"
  // on the template list
  | "template"
  | "openPassports"
  // on the passport list
  | "add"
  | "choose"
  | "create"
  // in the editor of the sample passport
  | "values"
  | "qrCode"
  | "delete"
  | "confirmDelete"
  | "notDeletable"
  // back on the passport list
  | "done";

/**
 * Leads the user through their first passport: from the templates to a sample passport, which they
 * delete again at the end. Most stations end when the user operates the highlighted control, which
 * the tour notices by the route or by what the components report to the store.
 */
export function useFirstPassportTour() {
  const { t } = useI18n();
  const route = useRoute();
  const store = useFirstPassportTourStore();
  const layoutStore = useLayoutStore();
  const notificationStore = useNotificationStore();
  const { parseDisplayNameFromEnvironment } = useAasUtils();

  /** The user has started the tour, and it still looks for the template. */
  const preparing = ref(false);
  let preparation = new AbortController();
  let spotlight: Spotlight | undefined;
  let station: Station | undefined;
  let samplePassportId: string | undefined;
  let isSampleBlank = false;

  async function fetchTemplates(limit: number, populate: string[] = []): Promise<TemplateDto[]> {
    try {
      const { data } = await apiClient.dpp.templates.getAll({
        pagination: { limit },
        ...(populate.length > 0 && { populate }),
        filter: {
          status: [
            DigitalProductDocumentStatusDto.Draft,
            DigitalProductDocumentStatusDto.Published,
          ],
        },
      });
      return data.result;
    } catch (error) {
      // The tour does without: it goes on as if there was no template
      console.error("Failed to load the templates for the tour", error);
      return [];
    }
  }

  /** A new organization gets its templates in the background. Answers whether there is any. */
  async function waitForTemplates(signal: AbortSignal): Promise<boolean> {
    const deadline = Date.now() + TEMPLATE_TIMEOUT_MS;
    for (;;) {
      const templates = await fetchTemplates(TEMPLATES_TO_SEARCH);
      if (signal.aborted || templates.some(isTourTemplate) || Date.now() >= deadline) {
        return templates.length > 0;
      }
      await new Promise((resolve) => setTimeout(resolve, TEMPLATE_POLL_MS));
    }
  }

  /** The template the tour talks about, among those the user sees without paging. */
  async function findShownTemplate(): Promise<{ id: string; name: string } | undefined> {
    const templates = await fetchTemplates(TEMPLATES_ON_FIRST_PAGE, [
      Populates.assetAdministrationShells,
    ]);
    const template = templates.find(isTourTemplate) ?? templates[0];
    return (
      template && {
        id: template.id,
        name: parseDisplayNameFromEnvironment(template.environment),
      }
    );
  }

  const next = (onClick: () => void) => ({ label: t("tour.firstPassport.next"), onClick });

  const usable = (target: TourTargetType) => ({
    target: () => findTourTarget(target),
    isTargetUsable: true,
  });

  const texts = (key: string, params: { control?: string; template?: string } = {}) => ({
    title: t(`tour.firstPassport.${key}.title`, params),
    text: t(`tour.firstPassport.${key}.text`, params),
  });

  async function describe(of: Station): Promise<SpotlightStation> {
    switch (of) {
      case "openTemplates":
        return {
          ...texts("openTemplates", { control: t("templates.label", 2) }),
          ...usable(TourTarget.TemplatesLink),
        };
      case "template": {
        const template = await findShownTemplate();
        return {
          ...texts("template", { template: template?.name ?? t("templates.label", 1) }),
          target: () => findDocumentRow(template?.id),
          next: next(() => enter("openPassports")),
        };
      }
      case "openPassports":
        return {
          ...texts("openPassports", { control: t("passports.label", 2) }),
          ...usable(TourTarget.PassportsLink),
        };
      case "add":
        return {
          ...texts("add", { control: t("common.add") }),
          ...usable(TourTarget.AddPassport),
        };
      case "choose": {
        const template = await findShownTemplate();
        return {
          ...(template
            ? texts("chooseTemplate", { template: template.name })
            : texts("chooseBlank", { control: t("passports.blank") })),
          ...usable(TourTarget.ChooseTemplate),
          // The options open below
          side: "top",
          // The dialog remembers the choice when it is closed and opened again
          ...(store.createDialog?.choice && { next: next(() => enter("create")) }),
        };
      }
      case "create":
        return {
          ...texts("create", { control: t("common.create") }),
          ...usable(TourTarget.CreatePassport),
        };
      case "values":
        return {
          ...texts(isSampleBlank ? "valuesBlank" : "values"),
          target: () => findTourTarget(TourTarget.PassportValues),
          next: next(() => enter("qrCode")),
        };
      case "qrCode":
        return {
          ...texts("qrCode", { control: t("common.qrCode") }),
          target: () => findTourTarget(TourTarget.QrCode),
          next: next(enterDeletion),
        };
      case "delete":
        return {
          ...texts("delete"),
          ...usable(TourTarget.DeletePassport),
          onTargetClick: () => enter("confirmDelete"),
        };
      case "confirmDelete":
        return {
          ...texts("confirmDelete", { control: t("common.remove") }),
          target: findConfirmButton,
          isTargetUsable: true,
        };
      case "notDeletable":
        return {
          ...texts("notDeletable"),
          next: { label: t("tour.firstPassport.finish"), onClick: end },
        };
      case "done":
        return {
          ...texts("done", { control: t("common.add") }),
          next: { label: t("tour.firstPassport.finish"), onClick: end },
        };
    }
  }

  async function enter(to: Station) {
    station = to;
    const description = await describe(to);
    // The user may have gone on or ended the tour while the template was looked up
    if (station === to) spotlight?.show(description);
  }

  /** Only a draft can be deleted, and someone else may have published the sample passport. */
  async function enterDeletion() {
    const from = station;
    const passportId = samplePassportId;
    if (!passportId) return;
    let isDraft = true;
    let isGone = false;
    try {
      const { data } = await apiClient.dpp.passports.getById(passportId);
      isDraft = data.lastStatusChange.currentStatus === DigitalProductDocumentStatusDto.Draft;
    } catch (error) {
      isGone = isAxiosError(error) && error.response?.status === HTTPCode.NOT_FOUND;
      if (!isGone) console.error("Failed to load the status of the sample passport", error);
    }
    if (station !== from || samplePassportId !== passportId) return;
    if (isGone) {
      end();
    } else {
      // The last station says itself that the passport stays
      await enter(isDraft ? "delete" : "notDeletable");
    }
  }

  function end() {
    station = undefined;
    samplePassportId = undefined;
    spotlight?.clear();
  }

  /** Ends the tour before its last station. */
  function quit() {
    const isSampleLeft = samplePassportId !== undefined && station !== "notDeletable";
    end();
    if (isSampleLeft) {
      notificationStore.addInfoNotification(t("tour.firstPassport.sampleStays"));
    }
  }

  function cancelPreparation() {
    preparation.abort();
    preparing.value = false;
  }

  // Hand-written rather than useAsyncState: declining or leaving the list while the tour looks for
  // the template has to drop the answer.
  async function start() {
    if (preparing.value) return;
    preparing.value = true;
    store.answerOffer();
    const { signal } = (preparation = new AbortController());
    try {
      const [hasTemplates, { makeSpotlight }] = await Promise.all([
        waitForTemplates(signal),
        import("../lib/tour-spotlight.ts"),
      ]);
      if (signal.aborted) return;
      spotlight = makeSpotlight({
        closeLabel: t("tour.firstPassport.close"),
        onClose: quit,
        onMissing: quit,
      });
      preparing.value = false;
      await enter(hasTemplates ? "openTemplates" : "add");
    } catch (error) {
      console.error("Failed to start the tour", error);
      if (!signal.aborted) preparing.value = false;
    }
  }

  function decline() {
    if (preparing.value) {
      cancelPreparation();
    } else {
      store.answerOffer();
    }
  }

  function isInCreateDialog() {
    return station === "choose" || station === "create";
  }

  function isSampleDeleted() {
    const deletion = store.lastDeletion;
    return deletion?.succeeded === true && deletion.passportId === samplePassportId;
  }

  function onPageChange() {
    const page = route.name;
    if (store.isOffered) store.withdrawOffer();
    if (preparing.value) cancelPreparation();
    if (!station) return;
    if (station === "openTemplates" && page === "templates") {
      void enter("template");
    } else if (station === "openPassports" && page === "passports") {
      void enter("add");
    } else if (station === "create" && page === "passport") {
      samplePassportId = String(route.params.passportId);
      void enter("values");
    } else if (station === "confirmDelete" && page === "passports" && isSampleDeleted()) {
      samplePassportId = undefined;
      void enter("done");
    } else {
      quit();
    }
  }

  // The query is left out: the lists and the editor keep their own state there
  watch(() => route.path, onPageChange, { flush: "sync" });

  watch(
    () => store.createDialog,
    (dialog) => {
      if (dialog?.choice) isSampleBlank = dialog.choice === "blank";
      if (station === "add" && dialog) {
        void enter("choose");
      } else if (station === "choose" && dialog?.choice) {
        void enter("create");
      } else if (!dialog && !layoutStore.isPageLoading && isInCreateDialog()) {
        // While a page loads, the dialog is gone because the passport was created
        void enter("add");
      }
    },
  );

  watch(
    () => store.lastDeletion,
    (deletion) => {
      if (station !== "confirmDelete" || deletion?.passportId !== samplePassportId) return;
      if (!deletion?.succeeded) void enterDeletion();
    },
  );

  // Before the dialogs get the key, so that the station is still the one the user is at
  useEventListener(
    window,
    "keydown",
    (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !station) return;
      // Closing the create dialog leads back to the add button
      if (!isInCreateDialog()) quit();
    },
    { capture: true },
  );

  onScopeDispose(() => {
    cancelPreparation();
    if (station) quit();
  });

  return { preparing, start, decline };
}
