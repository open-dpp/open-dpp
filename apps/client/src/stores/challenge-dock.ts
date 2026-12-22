import type { ChallengeProgressDto } from "@open-dpp/dto";
import { useLocalStorage } from "@vueuse/core";
import { defineStore } from "pinia";
import { computed } from "vue";
import { z } from "zod";
import { CHALLENGE_DOCK_KEY } from "../const.ts";
import { makeChallengeProgress } from "../lib/challenge-progress.ts";

/** What the browser remembers about the dock, for one Challenge Session. */
const DockMemorySchema = z.object({
  /** The session it is about: see `ChallengeProgress.sessionKey`. */
  sessionKey: z.string(),
  expanded: z.boolean(),
  /** How many Tasks had ended in front of the Participant when the dock last looked. */
  shownTaskEnds: z.number().int().min(0),
  ended: z.boolean(),
});
type DockMemory = z.infer<typeof DockMemorySchema>;

/** Storage is outside the app's control: anything that does not parse counts as nothing. */
function readMemory(raw: string): DockMemory | null {
  try {
    const parsed = DockMemorySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Whether the dock's sheet is open. One state for the whole browser, shared by its tabs and kept
 * across page loads: it opens by itself the first time the browser sees a Challenge Session, and
 * again whenever a Task ends in front of the Participant or the session ends. Only the Participant
 * collapses it.
 */
export const useChallengeDockStore = defineStore("challenge-dock", () => {
  const memory = useLocalStorage<DockMemory | null>(CHALLENGE_DOCK_KEY, null, {
    serializer: { read: readMemory, write: (value) => JSON.stringify(value) },
  });
  const expanded = computed(() => memory.value?.expanded ?? false);
  /** False once a tab of this browser has seen it without a session, as after Close. */
  const remembersSession = computed(() => memory.value !== null);

  /** Takes in what the backend said about this browser's Challenge Session. */
  function observe(dto: ChallengeProgressDto | null): void {
    if (!dto) {
      memory.value = null;
      return;
    }
    const progress = makeChallengeProgress(dto);
    const known = memory.value?.sessionKey === progress.sessionKey() ? memory.value : undefined;
    const shownTaskEnds = progress.shownTaskEndCount();
    const ended = !progress.isRunning();
    const opens = !known || shownTaskEnds > known.shownTaskEnds || (ended && !known.ended);
    memory.value = {
      sessionKey: progress.sessionKey(),
      expanded: opens || known.expanded,
      shownTaskEnds: Math.max(shownTaskEnds, known?.shownTaskEnds ?? 0),
      ended,
    };
  }

  function setExpanded(next: boolean): void {
    if (memory.value) {
      memory.value = { ...memory.value, expanded: next };
    }
  }

  return { expanded, remembersSession, observe, setExpanded };
});
