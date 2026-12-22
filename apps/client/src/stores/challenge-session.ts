import type { ChallengeProgressDto, ClockStepDtoType, TaskRatingRequestDto } from "@open-dpp/dto";
import { isAxiosError } from "axios";
import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import apiClient from "../lib/api-client.ts";
import { makeChallengeProgress, type TaskEnd } from "../lib/challenge-progress.ts";
import { HTTPCode } from "./http-codes.ts";
import { useSimulatedClockStore } from "./simulated-clock.ts";

/** How the backend says that this browser has no Challenge Session: none here, or the mode is off. */
const NO_SESSION_STATUSES: readonly number[] = [HTTPCode.FORBIDDEN, HTTPCode.NOT_FOUND];
/** Every call of the dock answers 404 while Challenge Mode is off, as if nothing were there. */
const MODE_OFF_STATUS = HTTPCode.NOT_FOUND;
/**
 * An action refused because what it acted on has changed: another tab got there first (409), or
 * the session or the mode is gone (403, 404). Asking again shows what is there now.
 */
const STALE_ACTION_STATUSES: readonly number[] = [HTTPCode.CONFLICT, ...NO_SESSION_STATUSES];

function statusOf(error: unknown): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined;
}

/**
 * The Challenge Session running in this browser, as the backend's latest answer about it gave it.
 * The Challenge cookie is HttpOnly, so only the backend can tell whether there is one.
 */
export const useChallengeSessionStore = defineStore("challenge-session", () => {
  const simulatedClock = useSimulatedClockStore();
  /** Null while this browser has no Challenge Session, or Challenge Mode is off. */
  const progress = shallowRef<ChallengeProgressDto | null>(null);
  const isRunning = computed(
    () => progress.value !== null && makeChallengeProgress(progress.value).isRunning(),
  );
  /** The latest answer said that Challenge Mode is off on this instance. */
  const challengeModeOff = ref(false);
  /** The last action the Participant took failed, and asking again would not help. */
  const failed = ref(false);
  /** The Tasks that ended with the latest answer that ended any, for screen readers. */
  const lastTaskEnds = shallowRef<TaskEnd[]>([]);
  /** Every question gets a number, so an answer to an older one never overwrites a newer one. */
  let asked = 0;
  let shown = 0;

  /**
   * Shows an answer, and runs the Simulated Clock as it says: ahead while the session runs, on
   * real time without one or after its end. An offset the clock refuses keeps what was shown.
   */
  function show(question: number, next: ChallengeProgressDto | null): void {
    if (question < shown) {
      return;
    }
    const nextProgress = next && makeChallengeProgress(next);
    simulatedClock.follow(nextProgress?.isRunning() ? next!.clockOffsetMs : undefined);
    const taskEnds = nextProgress?.taskEndsSince(progress.value) ?? [];
    if (taskEnds.length > 0) {
      lastTaskEnds.value = taskEnds;
    }
    shown = question;
    progress.value = next;
  }

  /** Asks the backend about this browser's Challenge Session; the dock's poll. */
  async function check(): Promise<void> {
    const question = ++asked;
    try {
      const { data } = await apiClient.dpp.challengeMode.getProgress();
      challengeModeOff.value = false;
      show(question, data);
    } catch (error) {
      const status = statusOf(error);
      if (status !== undefined && NO_SESSION_STATUSES.includes(status)) {
        challengeModeOff.value = status === MODE_OFF_STATUS;
        show(question, null);
        return;
      }
      console.warn("Could not ask about the Challenge Session of this browser", error);
    }
  }

  /** Sends one of the Participant's actions and shows what it leaves: the session, or none. */
  async function act(send: () => Promise<ChallengeProgressDto | null>): Promise<void> {
    failed.value = false;
    const question = ++asked;
    try {
      show(question, await send());
    } catch (error) {
      const status = statusOf(error);
      if (status !== undefined && STALE_ACTION_STATUSES.includes(status)) {
        await check();
        return;
      }
      console.warn("A Challenge Session action failed", error);
      failed.value = true;
    }
  }

  /** An action whose answer is the progress. */
  function actOnProgress(send: () => Promise<{ data: ChallengeProgressDto }>): Promise<void> {
    return act(async () => (await send()).data);
  }

  /** "I've done this", on the active Task. */
  function markDone(taskId: string): Promise<void> {
    return actOnProgress(() => apiClient.dpp.challengeMode.markTaskDone(taskId));
  }

  /** Gives up the active Task; there is no way back to it. */
  function giveUp(taskId: string): Promise<void> {
    return actOnProgress(() => apiClient.dpp.challengeMode.giveUpTask(taskId));
  }

  /** Answers the rating question of a completed Task, or skips it. */
  function rate(taskId: string, rating: TaskRatingRequestDto): Promise<void> {
    return actOnProgress(() => apiClient.dpp.challengeMode.rateTask(taskId, rating));
  }

  /** Moves the Simulated Clock forward by one step; it moves only once the answer is there. */
  function moveClock(step: ClockStepDtoType): Promise<void> {
    return actOnProgress(() => apiClient.dpp.challengeMode.moveClock(step));
  }

  /**
   * "Stop and delete recording" while the session runs, "Delete recording" after its end: deletes
   * the Replay, the Participant's name and every outcome.
   */
  function withdraw(): Promise<void> {
    return actOnProgress(() => apiClient.dpp.challengeMode.withdrawCurrentSession());
  }

  /** Close, after the end: the backend drops the Challenge cookie, so the dock goes. */
  function close(): Promise<void> {
    return act(async () => {
      await apiClient.dpp.challengeMode.closeCurrentSession();
      return null;
    });
  }

  return {
    progress,
    isRunning,
    challengeModeOff,
    failed,
    lastTaskEnds,
    check,
    markDone,
    giveUp,
    rate,
    moveClock,
    withdraw,
    close,
  };
});
