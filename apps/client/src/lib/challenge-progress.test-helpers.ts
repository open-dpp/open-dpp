import type {
  ChallengeProgressDto,
  ChallengeSessionEndReasonDtoType,
  VisibleTaskDto,
} from "@open-dpp/dto";
import { AxiosError } from "axios";

/** How the API client rejects a call the backend answered with this status. */
export function httpError(status: number) {
  return new AxiosError("failed", undefined, undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: {} as never,
    data: {},
  });
}

/** The decided goals of Your first passport (wayfinder #1419). */
export const FIRST_PASSPORT_GOALS = [
  "Start a passport for Nordrad's new e-bike battery.",
  "Record that the new battery is model NR-E36-17 and weighs 2.9 kg.",
  "Make the passport visible to everyone, not only to your organization.",
  "Look at the passport the way a customer sees it after scanning the battery.",
  "Get the file of the code your print shop will put on the battery's label.",
];

/** Task 4 of Your first passport is the one the Participant marks done. */
function completesByOf(number: number) {
  return number === 4 ? "participant" : "condition";
}

export function activeTask(number: number): VisibleTaskDto {
  return {
    id: `task-${number}`,
    goal: { en: FIRST_PASSPORT_GOALS[number - 1]!, de: `Ziel ${number}` },
    completesBy: completesByOf(number),
    state: "active",
  };
}

export function awaitingRating(number: number): VisibleTaskDto {
  return { ...activeTask(number), state: "awaiting-rating" };
}

export function doneTask(
  number: number,
  rating: { score: number | null; comment: string | null } | null,
  alreadyMet = false,
): VisibleTaskDto {
  return { ...activeTask(number), state: "done", alreadyMet, rating };
}

export function givenUpTask(number: number): VisibleTaskDto {
  return { ...activeTask(number), state: "given-up" };
}

export const STARTED_AT = "2026-12-21T09:00:00.000Z";

/** A Your first passport Challenge Session as the backend answers about it. */
export function progressOf(
  tasks: VisibleTaskDto[] = [activeTask(1)],
  overrides: Partial<ChallengeProgressDto> = {},
): ChallengeProgressDto {
  return {
    challengeId: "first-passport",
    title: { en: "Your first passport", de: "Ihr erster Produktpass" },
    brief: { en: "You work at Nordrad Mobility GmbH.", de: "Sie arbeiten bei Nordrad." },
    startedAt: STARTED_AT,
    timeLimitAt: "2026-12-21T12:00:00.000Z",
    end: null,
    replayDeletedAt: null,
    deletionDate: "2027-03-21T09:00:00.000Z",
    taskCount: 5,
    tasks,
    finished: false,
    clockOffsetMs: 0,
    ...overrides,
  };
}

/** The same session after it ended the given way. */
export function endedOf(
  tasks: VisibleTaskDto[],
  reason: ChallengeSessionEndReasonDtoType,
  overrides: Partial<ChallengeProgressDto> = {},
): ChallengeProgressDto {
  return progressOf(tasks, {
    end: { at: "2026-12-21T10:30:00.000Z", reason },
    finished: reason === "finished",
    ...overrides,
  });
}

/** The session after a withdrawal or an admin's delete: no Task left to show. */
export const WITHDRAWN = endedOf([], "withdrawn", { replayDeletedAt: "2026-12-21T10:30:00.000Z" });

/** An answer of the API client. */
export function answer<Data>(data: Data) {
  return { data };
}
