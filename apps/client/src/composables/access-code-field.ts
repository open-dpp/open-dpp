import { computed, ref } from "vue";
import { makeTypedAccessCode } from "../lib/access-code.ts";

const TEXTS = "challengeMode.accessCode";

/**
 * An Access Code field wherever a Participant types one: the start page and the withdrawal page.
 * It shows the code as `K7MQ-4XRT` while it is typed, says when it is incomplete, and when the
 * backend said it is not valid, until it is changed.
 */
export function useAccessCodeField(t: (key: string) => string) {
  const typedCode = ref("");
  /** The backend said "This code is not valid" for the code as it still stands. */
  const rejected = ref(false);

  const code = computed({
    get: () => typedCode.value,
    set: (typed: string) => {
      const shown = makeTypedAccessCode(typed).shown();
      if (shown === typedCode.value) return;
      typedCode.value = shown;
      rejected.value = false;
    },
  });
  const isComplete = computed(() => makeTypedAccessCode(typedCode.value).isComplete());

  /** The error to show; one about the format only once the Participant has tried to send it. */
  function errorAfter(attempted: boolean): string | null {
    if (rejected.value) return t(`${TEXTS}.invalid`);
    return attempted && !isComplete.value ? t(`${TEXTS}.format`) : null;
  }

  function reject() {
    rejected.value = true;
  }

  return { code, isComplete, rejected, errorAfter, reject };
}
