import type { AccessCodeChallengeSessionDto, ChallengeSessionTaskDto } from "@open-dpp/dto";
import { useI18n } from "vue-i18n";
import {
  type ChallengeSessionTaskStatus,
  makeListedChallengeSession,
} from "../lib/listed-challenge-session.ts";

const LABEL_KEYS: Record<ChallengeSessionTaskStatus, string> = {
  done: "challengeMode.admin.tasks.done",
  "already-met": "challengeMode.admin.tasks.alreadyMet",
  "marked-done": "challengeMode.admin.tasks.markedDone",
  "given-up": "challengeMode.admin.tasks.givenUp",
  active: "challengeMode.admin.tasks.active",
  unfinished: "challengeMode.admin.tasks.unfinished",
  "not-reached": "challengeMode.admin.tasks.notReached",
};

/** How the Task icons, the timeline and the rail name a Task of a listed Challenge Session. */
export function useChallengeSessionTaskTexts() {
  const { t, locale } = useI18n();

  /** How a Task stands, such as "Given up". */
  function statusText(status: ChallengeSessionTaskStatus): string {
    return t(LABEL_KEYS[status]);
  }

  /** "Task 2 · Given up". */
  function labelOf(number: number, status: ChallengeSessionTaskStatus): string {
    return `${t("challengeMode.admin.tasks.task", { n: number })} · ${statusText(status)}`;
  }

  /** The label and, on a line of its own, the goal. */
  function tooltipOf(
    session: AccessCodeChallengeSessionDto,
    task: ChallengeSessionTaskDto,
    number: number,
  ): string {
    const listed = makeListedChallengeSession(session);
    return `${labelOf(number, listed.statusOf(task))}\n${listed.goalIn(task, locale.value)}`;
  }

  return { statusText, labelOf, tooltipOf };
}
