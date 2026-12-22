import { useEventListener } from "@vueuse/core";
import { onBeforeUnmount, onMounted, watch } from "vue";
import { useRouter } from "vue-router";
import { useChallengeDockStore } from "../stores/challenge-dock.ts";
import { useChallengeSessionStore } from "../stores/challenge-session.ts";

/** How often every tab with the dock asks about its Challenge Session while it runs. */
export const CHALLENGE_POLL_INTERVAL_MS = 2_000;

/**
 * The dock's poll, while the component that calls it is mounted: every 2 seconds while the
 * Challenge Session runs, which also has the backend check the active Task. Without a session and
 * after the end it asks only once more on each navigation, whenever the tab shows again and when
 * another tab closes the dock, so a tab opened before a start still finds the session. While
 * Challenge Mode is off, as on most instances, it asks only once per page load.
 */
export function useChallengeSessionPolling() {
  const session = useChallengeSessionStore();
  const dock = useChallengeDockStore();
  const router = useRouter();
  // a timeout chain rather than an interval, so a slow answer never overlaps the next question
  let timer: ReturnType<typeof setTimeout> | undefined;
  let asking = false;
  let stopped = false;
  let removeNavigationHook: (() => void) | undefined;

  async function ask(): Promise<void> {
    asking = true;
    try {
      await session.check();
    } finally {
      asking = false;
    }
    if (!stopped && session.isRunning) {
      timer = setTimeout(() => {
        timer = undefined;
        void ask();
      }, CHALLENGE_POLL_INTERVAL_MS);
    }
  }

  function askUnlessAsking(): void {
    if (!stopped && !asking && timer === undefined) {
      void ask();
    }
  }

  function askAgain(): void {
    if (!session.challengeModeOff) {
      askUnlessAsking();
    }
  }

  useEventListener(document, "visibilitychange", () => {
    if (document.visibilityState === "visible") {
      askAgain();
    }
  });

  // another tab's Close: the dock's memory is gone while this tab still shows the session
  watch(
    () => dock.remembersSession,
    (remembers) => {
      if (!remembers && session.progress !== null) {
        askAgain();
      }
    },
  );

  onMounted(() => {
    askUnlessAsking();
    removeNavigationHook = router.afterEach(askAgain);
  });

  onBeforeUnmount(() => {
    stopped = true;
    clearTimeout(timer);
    removeNavigationHook?.();
  });
}
