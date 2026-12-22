import type { AccessCodeDto } from "@open-dpp/dto";
import { computed, type Ref } from "vue";
import { type RouteLocationRaw, useRoute, useRouter } from "vue-router";
import {
  type AccessCodeWithSession,
  makeListedChallengeSession,
} from "../lib/listed-challenge-session.ts";

/**
 * The query that opens a Replay over the Challenge Mode page. A query, not a path: the router
 * shows its page spinner on every path change, which would reload the page behind the dialog.
 */
const REPLAY_QUERY = "replay";

/** The address of the Challenge Mode page with one Challenge Session's Replay open. */
export function replayLocationOf(challengeSessionId: string): RouteLocationRaw {
  return { name: "AdminChallengeModeView", query: { [REPLAY_QUERY]: challengeSessionId } };
}

/** The Replay the address names, so a link or a reload opens it again. */
export function useWatchedReplay(accessCodes: Readonly<Ref<AccessCodeDto[]>>) {
  const route = useRoute();
  const router = useRouter();

  const watchedId = computed(() => {
    const id = route.query[REPLAY_QUERY];
    return typeof id === "string" ? id : null;
  });

  /** The used code whose Replay the address names, while it can be watched. */
  const watched = computed((): AccessCodeWithSession | null => {
    const accessCode = accessCodes.value.find(
      (candidate) => candidate.challengeSession?.id === watchedId.value,
    );
    const session = accessCode?.challengeSession;
    return accessCode && session && makeListedChallengeSession(session).canBeWatched()
      ? { ...accessCode, challengeSession: session }
      : null;
  });

  function addressWithoutReplay(): RouteLocationRaw {
    const { [REPLAY_QUERY]: _watched, ...query } = route.query;
    return { query };
  }

  function close() {
    if (watchedId.value) {
      void router.push(addressWithoutReplay());
    }
  }

  /** A running, deleted or unknown session has nothing to show: its address leads to the page. */
  function leaveUnwatchableAddress() {
    if (watchedId.value && !watched.value) {
      void router.replace(addressWithoutReplay());
    }
  }

  return { watched, close, leaveUnwatchableAddress };
}
