import type {
  ChallengeProgressDto,
  DisplayLanguageType,
  LocalizedTextDto,
  VisibleTaskDto,
} from "@open-dpp/dto";

/** How a Challenge Session ended, as the dock tells it apart. */
export type ChallengeSessionEndKind =
  /** Every Task has ended, and no rating is pending. */
  | "finished"
  /** The recording, the name and every outcome were deleted (Withdrawal or an admin's delete). */
  | "withdrawn"
  /** Any other end: sign-out, the time limit, a switch-off. */
  | "ended";

/** What became of a finished Task, as the list of finished Tasks shows it. */
export interface TaskOutcome {
  kind: "done" | "already-done" | "given-up";
  /** The ease the Participant gave, 1 to 5; null if none was given. */
  score: number | null;
}

/** A Task that ended between two answers, as the dock announces it to screen readers. */
export interface TaskEnd {
  kind: TaskOutcome["kind"];
  /** The n-th Task is Task n. */
  number: number;
}

/** A text in the display language, English otherwise. */
export function textIn(text: LocalizedTextDto, language: DisplayLanguageType): string {
  return text[language] ?? text.en ?? "";
}

function isFinished(task: VisibleTaskDto): boolean {
  return task.state === "done" || task.state === "given-up";
}

function isAlreadyMet(task: VisibleTaskDto): boolean {
  return task.state === "done" && task.alreadyMet;
}

/** How a Task that is in `next` but was in `previous` (or hidden there) has ended, if it has. */
function taskEndBetween(
  previous: VisibleTaskDto | undefined,
  next: VisibleTaskDto,
): TaskEnd["kind"] | undefined {
  const wasOpen = previous === undefined || previous.state === "active";
  switch (next.state) {
    case "awaiting-rating":
      return wasOpen ? "done" : undefined;
    case "done":
      if (next.alreadyMet) return previous?.state === "done" ? undefined : "already-done";
      return wasOpen ? "done" : undefined;
    case "given-up":
      return previous?.state === "given-up" ? undefined : "given-up";
    default:
      return undefined;
  }
}

/** The Challenge Session running in this browser, as the backend's progress answer shows it. */
export function makeChallengeProgress(dto: ChallengeProgressDto) {
  const isRunning = () => dto.end === null;
  const numberOf = (task: VisibleTaskDto) => dto.tasks.indexOf(task) + 1;

  /** The Task that holds the Participant: active, or waiting for its rating. None after the end. */
  function currentTask(): VisibleTaskDto | undefined {
    if (!isRunning()) return undefined;
    return dto.tasks.find((task) => task.state === "active" || task.state === "awaiting-rating");
  }

  return {
    titleIn: (language: DisplayLanguageType) => textIn(dto.title, language),
    briefIn: (language: DisplayLanguageType) => textIn(dto.brief, language),
    goalIn: (task: VisibleTaskDto, language: DisplayLanguageType) => textIn(task.goal, language),
    isRunning,
    /** Its start identifies the Challenge Session among the answers this browser gets. */
    sessionKey: () => dto.startedAt,
    isSameSessionAs: (other: ChallengeProgressDto) => other.startedAt === dto.startedAt,
    /** Running, and no Task has ended yet: the dock shows the Brief unfolded. */
    isAtTheStart: () => isRunning() && dto.tasks.every((task) => task.state === "active"),
    /** Undefined while the session runs. */
    endKind(): ChallengeSessionEndKind | undefined {
      if (dto.replayDeletedAt) return "withdrawn";
      if (dto.finished) return "finished";
      return isRunning() ? undefined : "ended";
    },
    currentTask,
    numberOf,
    /** The counter's number: the current Task, else the last one seen; none once deleted. */
    counterNumber(): number | undefined {
      const current = currentTask();
      if (current) return numberOf(current);
      return dto.tasks.length > 0 ? dto.tasks.length : undefined;
    },
    /** The active Task, if it is one the Participant marks done ("I've done this"). */
    taskToMarkDone(): VisibleTaskDto | undefined {
      const current = currentTask();
      return current?.state === "active" && current.completesBy === "participant"
        ? current
        : undefined;
    },
    finishedTasks: () => dto.tasks.filter(isFinished),
    outcomeOf(task: VisibleTaskDto): TaskOutcome | undefined {
      if (task.state === "given-up") return { kind: "given-up", score: null };
      if (task.state !== "done") return undefined;
      return task.alreadyMet
        ? { kind: "already-done", score: null }
        : { kind: "done", score: task.rating?.score ?? null };
    },
    outcomeCounts: () => ({
      done: dto.tasks.filter((task) => task.state === "done").length,
      givenUp: dto.tasks.filter((task) => task.state === "given-up").length,
    }),
    /** Later Tasks stay hidden and are only counted; none are left to follow once deleted. */
    hiddenTaskCount: () => (dto.replayDeletedAt ? 0 : dto.taskCount - dto.tasks.length),
    /**
     * The Tasks that ended in front of the Participant: done, given up, or waiting for their
     * rating. A Task already met when it came up is left out: its goal was never shown.
     */
    shownTaskEndCount: () =>
      dto.tasks.filter((task) => task.state !== "active" && !isAlreadyMet(task)).length,
    /** The Tasks that ended since an earlier answer about the same Challenge Session. */
    taskEndsSince(previous: ChallengeProgressDto | null): TaskEnd[] {
      if (!previous || previous.startedAt !== dto.startedAt) return [];
      return dto.tasks.flatMap((task, index) => {
        const kind = taskEndBetween(previous.tasks[index], task);
        return kind ? [{ kind, number: index + 1 }] : [];
      });
    },
  };
}

export type ChallengeProgress = ReturnType<typeof makeChallengeProgress>;
