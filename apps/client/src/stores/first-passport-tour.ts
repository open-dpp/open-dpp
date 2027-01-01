import { TourDto, TourStatusDto } from "@open-dpp/dto";
import { defineStore } from "pinia";
import { ref } from "vue";
import apiClient from "../lib/api-client.ts";
import { FIRST_PASSPORT_TOUR_VERSION, isWideEnoughForTour } from "../lib/first-passport-tour.ts";
import { useUserStore } from "./user.ts";

/** What a new passport starts from. */
export type PassportBasis = "template" | "blank";

/** What the user has chosen in the open create dialog, null while there is no choice yet. */
export type PassportCreateDialogState = { choice: PassportBasis | null };

export type PassportCreation = { succeeded: boolean };

/** Passports and templates are deleted with the same controls. */
export type DocumentDeletion = { documentId: string; succeeded: boolean };

/**
 * What the tour shares with the rest of the application: whether it is offered to the user, and
 * what the components on its path report. `useFirstPassportTour` leads through it.
 */
export const useFirstPassportTourStore = defineStore("first-passport-tour", () => {
  const userStore = useUserStore();

  const isOffered = ref(false);
  /** Null while the dialog is closed. */
  const createDialog = ref<PassportCreateDialogState | null>(null);
  const lastCreation = ref<PassportCreation | null>(null);
  const lastDeletion = ref<DocumentDeletion | null>(null);

  // Not only the saved state: saving it can fail, and after the tour the list is empty again
  let offeredToUserId: string | null | undefined;

  async function hasNoPassports(): Promise<boolean> {
    // without a filter, so that archived and published passports count as well
    const { data } = await apiClient.dpp.passports.getAll({ pagination: { limit: 1 } });
    return data.paging_metadata.total_count === 0;
  }

  async function isNotStarted(): Promise<boolean> {
    const { data } = await apiClient.dpp.users.getTours();
    return !data.some(
      ({ tour, version }) =>
        tour === TourDto.FirstPassport && version >= FIRST_PASSPORT_TOUR_VERSION,
    );
  }

  /**
   * Offers the tour on the passport list to a user it is meant for. `isOnList` tells whether the
   * list is still shown once the server has answered.
   */
  async function offer(isOnList: () => boolean): Promise<void> {
    const userId = userStore.user.id;
    if (offeredToUserId === userId || !isWideEnoughForTour()) return;
    try {
      if (!(await hasNoPassports()) || !(await isNotStarted())) return;
    } catch (error) {
      // Nobody asked for the tour, so there is nothing to tell the user
      console.error("Failed to find out whether to offer the tour", error);
      return;
    }
    // The user may have gone on meanwhile, or made the window narrower
    if (!isOnList() || createDialog.value !== null || !isWideEnoughForTour()) return;
    offeredToUserId = userId;
    isOffered.value = true;
  }

  /** The user has started or declined the tour. Either way it is not offered again. */
  function answerOffer(): void {
    isOffered.value = false;
    void saveDone();
  }

  async function saveDone(): Promise<void> {
    try {
      await apiClient.dpp.users.saveTourProgress(TourDto.FirstPassport, {
        status: TourStatusDto.Done,
        version: FIRST_PASSPORT_TOUR_VERSION,
      });
    } catch (error) {
      console.error("Failed to save that the tour is done", error);
    }
  }

  /** The user has left the list without an answer. */
  function withdrawOffer(): void {
    isOffered.value = false;
    offeredToUserId = undefined;
  }

  function reportCreateDialog(state: PassportCreateDialogState | null): void {
    createDialog.value = state;
  }

  function reportCreation(creation: PassportCreation): void {
    lastCreation.value = creation;
  }

  function reportDeletion(deletion: DocumentDeletion): void {
    lastDeletion.value = deletion;
  }

  return {
    isOffered,
    createDialog,
    lastCreation,
    lastDeletion,
    offer,
    answerOffer,
    withdrawOffer,
    reportCreateDialog,
    reportCreation,
    reportDeletion,
  };
});
