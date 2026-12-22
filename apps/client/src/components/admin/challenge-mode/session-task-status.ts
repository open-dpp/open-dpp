import type { ChallengeSessionTaskStatus } from "../../../lib/listed-challenge-session.ts";

/** How a Task's status looks in the Task icons, on the timeline and in the rail. */
export interface ChallengeSessionTaskStatusLook {
  icon: string;
  /** The icon's colour. */
  tone: string;
  /**
   * The section on the timeline: green for done, red for given up, grey for unfinished. The hue is
   * on the fill and the border only; the Task number on it stays ink, since small text in a
   * status colour falls below AA.
   */
  section: string;
}

const DONE_SECTION = "bg-status-success/15 border-status-success/40";
const GIVEN_UP_SECTION = "bg-status-danger/15 border-status-danger/40";
const OPEN_SECTION = "bg-ink-subtle/20 border-ink-subtle/50";

export const CHALLENGE_SESSION_TASK_STATUS_LOOKS: Record<
  ChallengeSessionTaskStatus,
  ChallengeSessionTaskStatusLook
> = {
  done: { icon: "pi pi-check-circle", tone: "text-status-success", section: DONE_SECTION },
  "already-met": { icon: "pi pi-check-circle", tone: "text-status-success", section: DONE_SECTION },
  "marked-done": { icon: "pi pi-flag", tone: "text-status-success", section: DONE_SECTION },
  "given-up": { icon: "pi pi-times-circle", tone: "text-status-danger", section: GIVEN_UP_SECTION },
  active: { icon: "pi pi-arrow-circle-right", tone: "text-ink-muted", section: OPEN_SECTION },
  unfinished: { icon: "pi pi-minus-circle", tone: "text-ink-muted", section: OPEN_SECTION },
  "not-reached": { icon: "pi pi-circle", tone: "text-ink-muted", section: OPEN_SECTION },
};
