import { DigitalProductDocumentStatusDto, type TemplateDto } from "@open-dpp/dto";
import { useEventListener } from "@vueuse/core";
import { isAxiosError } from "axios";
import { onScopeDispose, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import apiClient from "../lib/api-client.ts";
import { isTourTemplate, isWideEnoughForTour } from "../lib/first-passport-tour.ts";
import type { Spotlight } from "../lib/tour-spotlight.ts";
import { useErrorHandlingStore } from "../stores/error.handling.ts";
import { useFirstPassportTourStore } from "../stores/first-passport-tour.ts";
import { HTTPCode } from "../stores/http-codes.ts";
import { useLayoutStore } from "../stores/layout.ts";
import { useNotificationStore } from "../stores/notification.ts";
import {
  fetchUsableTemplates,
  type Station,
  useFirstPassportStations,
} from "./first-passport-stations.ts";

const TEMPLATE_TIMEOUT_MS = 10_000;
const TEMPLATE_POLL_MS = 1_000;
// More than the first page, so that the tour does not wait for a template that is further behind
const TEMPLATES_TO_SEARCH = 100;

async function searchTemplates(): Promise<TemplateDto[]> {
  try {
    return await fetchUsableTemplates(TEMPLATES_TO_SEARCH);
  } catch (error) {
    // The tour does without: it goes on as if there was no template
    console.error("Failed to load the templates for the tour", error);
    return [];
  }
}

/** A new organization gets its templates in the background. Answers whether there is any. */
async function waitForTemplates(signal: AbortSignal): Promise<boolean> {
  let templates: TemplateDto[] = [];
  let isTimeUp = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function search() {
    while (!signal.aborted && !isTimeUp) {
      templates = await searchTemplates();
      if (templates.some(isTourTemplate)) return;
      await new Promise((resolve) => setTimeout(resolve, TEMPLATE_POLL_MS));
    }
  }

  // Ends the wait for a request without an answer as well
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, TEMPLATE_TIMEOUT_MS);
  });
  await Promise.race([search(), timeout]);
  clearTimeout(timer);
  isTimeUp = true;
  return templates.length > 0;
}

/**
 * Only a draft can be deleted, and someone else may have published or deleted the passport. When
 * the status cannot be read, the user may try.
 */
async function checkDeletable(passportId: string): Promise<"draft" | "notDraft" | "gone"> {
  try {
    const { data } = await apiClient.dpp.passports.getById(passportId);
    const { currentStatus } = data.lastStatusChange;
    return currentStatus === DigitalProductDocumentStatusDto.Draft ? "draft" : "notDraft";
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === HTTPCode.NOT_FOUND) return "gone";
    console.error("Failed to load the status of the sample passport", error);
    return "draft";
  }
}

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
  const errorHandlingStore = useErrorHandlingStore();

  /** The user has started the tour, and it still looks for the template. */
  const preparing = ref(false);
  let preparation = new AbortController();
  let spotlight: Spotlight | undefined;
  let station: Station | undefined;
  let samplePassportId: string | undefined;
  let isSampleBlank = false;
  // Both requests go on when the user ends the tour or leaves the page meanwhile, and only then is
  // it known whether the sample passport stays
  let isSampleRequested = false;
  let passportIdInDeletion: string | undefined;

  const { describe } = useFirstPassportStations({
    enter: (to) => void enter(to),
    enterDeletion: () => void enterDeletion(),
    onCreate: () => {
      isSampleRequested = true;
    },
    onDelete: () => {
      passportIdInDeletion = samplePassportId;
    },
    isSampleBlank: () => isSampleBlank,
    end,
  });

  async function enter(to: Station) {
    station = to;
    const description = await describe(to);
    // The user may have gone on or ended the tour while the template was looked up
    if (station !== to) return;
    if (typeof description === "string") {
      await enter(description);
    } else {
      spotlight?.show(description);
    }
  }

  async function enterDeletion() {
    const from = station;
    const passportId = samplePassportId;
    if (!passportId) return;
    const state = await checkDeletable(passportId);
    if (station !== from || samplePassportId !== passportId) return;
    if (state === "gone") {
      end();
    } else {
      await enter(state === "draft" ? "delete" : "notDeletable");
    }
  }

  function end() {
    station = undefined;
    samplePassportId = undefined;
    spotlight?.clear();
  }

  const notifySampleStays = () =>
    notificationStore.addInfoNotification(t("tour.firstPassport.sampleStays"));

  /** Ends the tour before its last station. */
  function quit() {
    const isSampleLeft =
      samplePassportId !== undefined &&
      samplePassportId !== passportIdInDeletion &&
      // this station says itself that the passport stays
      station !== "notDeletable";
    end();
    if (isSampleLeft) notifySampleStays();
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
    isSampleRequested = false;
    passportIdInDeletion = undefined;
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
      if (signal.aborted) return;
      preparing.value = false;
      errorHandlingStore.logErrorWithNotification(t("tour.firstPassport.startFailed"), error);
    }
  }

  function decline() {
    if (preparing.value) {
      cancelPreparation();
    } else {
      store.answerOffer();
    }
  }

  /** Before the tour has shown a station. */
  function dropOffer() {
    if (store.isOffered) store.withdrawOffer();
    if (preparing.value) cancelPreparation();
  }

  function isInCreateDialog() {
    return station === "choose" || station === "create";
  }

  function isSampleDeleted() {
    const deletion = store.lastDeletion;
    return deletion?.succeeded === true && deletion.documentId === samplePassportId;
  }

  function onPageChange() {
    const page = route.name;
    const isSampleCreated = page === "passport" && isSampleRequested;
    if (isSampleCreated) isSampleRequested = false;
    dropOffer();
    if (isSampleCreated || (station === "create" && page === "passport")) {
      onSampleCreated();
    } else if (station === "openTemplates" && page === "templates") {
      void enter("template");
    } else if (station === "openPassports" && page === "passports") {
      void enter("add");
    } else if (station === "confirmDelete" && page === "passports" && isSampleDeleted()) {
      samplePassportId = undefined;
      void enter("done");
    } else if (station) {
      quit();
    }
  }

  function onSampleCreated() {
    if (station) {
      samplePassportId = String(route.params.passportId);
      void enter("values");
    } else {
      notifySampleStays();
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
      } else if (station === "choose" && dialog) {
        void enter(dialog.choice ? "create" : "choose");
      } else if (!dialog && !layoutStore.isPageLoading && isInCreateDialog()) {
        // While a page loads, the dialog is gone because the passport was created
        void enter("add");
      }
    },
  );

  watch(
    () => store.lastCreation,
    (creation) => {
      // Usually the editor has opened by now, and the request is no longer open
      if (isSampleRequested && creation?.succeeded && !station) notifySampleStays();
      isSampleRequested = false;
    },
  );

  watch(
    () => store.lastDeletion,
    (deletion) => {
      if (!deletion || deletion.succeeded || deletion.documentId !== passportIdInDeletion) return;
      passportIdInDeletion = undefined;
      if (station === "confirmDelete") {
        void enterDeletion();
      } else {
        notifySampleStays();
      }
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

  // The sidebar, which the first stations point at, is hidden in a narrow window
  useEventListener(window, "resize", () => {
    if (isWideEnoughForTour()) return;
    dropOffer();
    if (station === "openTemplates" || station === "openPassports") quit();
  });

  onScopeDispose(() => {
    cancelPreparation();
    if (station) quit();
  });

  return { preparing, start, decline };
}
