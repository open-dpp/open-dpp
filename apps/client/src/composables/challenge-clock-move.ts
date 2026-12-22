import type { ClockStepDtoType } from "@open-dpp/dto";
import { useAsyncState } from "@vueuse/core";
import { computed, shallowRef } from "vue";
import { useChallengeSessionStore } from "../stores/challenge-session.ts";

/**
 * Moves the Simulated Clock of this browser's Challenge Session by one step. The clock moves only
 * once the backend has answered; until then the step is busy and no second move is taken.
 */
export function useSimulatedClockMove() {
  const session = useChallengeSessionStore();
  const step = shallowRef<ClockStepDtoType | null>(null);
  const { isLoading, execute } = useAsyncState(
    (next: ClockStepDtoType) => session.moveClock(next),
    undefined,
    { immediate: false },
  );
  /** The step being moved by, until the answer is there. */
  const movingStep = computed(() => (isLoading.value ? step.value : null));

  async function move(next: ClockStepDtoType): Promise<void> {
    if (isLoading.value) {
      return;
    }
    step.value = next;
    await execute(0, next);
  }

  return { movingStep, move };
}
