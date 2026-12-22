import type {
  AccessCodeChallengeSessionDto,
  AccessCodeDto,
  ReplaySegmentDto,
  ChallengeSessionTaskDto,
} from "@open-dpp/dto";
import type { AccessCodeWithSession } from "./listed-challenge-session.ts";

/** When every listed Challenge Session of the specs starts, in server time. */
export const SESSION_START_MS = Date.parse("2027-03-01T09:00:00.000Z");

/** The ISO time `ms` milliseconds after `SESSION_START_MS`. */
export function afterStart(ms: number): string {
  return new Date(SESSION_START_MS + ms).toISOString();
}

export function sessionTask(
  overrides: Partial<ChallengeSessionTaskDto> = {},
): ChallengeSessionTaskDto {
  return {
    id: "own-access",
    goal: { en: "Get access to open-dpp.", de: "Verschaffen Sie sich Zugang zu open-dpp." },
    outcome: "not-reached",
    cameUpAt: null,
    endedAt: null,
    alreadyMet: false,
    rating: null,
    ...overrides,
  };
}

/** Getting started, ended after 15 minutes: Task 1 done and rated, 2 given up, 3 still active. */
export function listedSession(
  overrides: Partial<AccessCodeChallengeSessionDto> = {},
): AccessCodeChallengeSessionDto {
  return {
    id: "session-1",
    participantName: "Aylin",
    startedAt: afterStart(0),
    end: { at: afterStart(15 * 60_000), reason: "signed-out" },
    deletionDate: "2027-05-30T09:00:00.000Z",
    recorded: true,
    replayDeletion: null,
    tasks: [
      sessionTask({
        id: "own-access",
        outcome: "done",
        cameUpAt: afterStart(0),
        endedAt: afterStart(120_000),
        rating: { outcome: "sent", score: 4, comment: "Quick." },
      }),
      sessionTask({
        id: "email-proof",
        goal: { en: "Prove your email address.", de: "Bestätigen Sie Ihre E-Mail-Adresse." },
        outcome: "given-up",
        cameUpAt: afterStart(150_000),
        endedAt: afterStart(400_000),
      }),
      sessionTask({
        id: "organization",
        goal: { en: "Set up Nordrad.", de: "Richten Sie Nordrad ein." },
        outcome: "active",
        cameUpAt: afterStart(400_000),
      }),
    ],
    clockMoves: [],
    ...overrides,
  };
}

export function replaySegment(overrides: Partial<ReplaySegmentDto> = {}): ReplaySegmentDto {
  return {
    id: "segment-1",
    tabId: "tab-1",
    startedAt: afterStart(10_000),
    endedAt: afterStart(310_000),
    clockDifferenceMs: 0,
    bytes: 200_000,
    batchCount: 12,
    ...overrides,
  };
}

/** A used Access Code of Getting started, with the listed session. */
export function usedAccessCode(
  session: AccessCodeChallengeSessionDto = listedSession(),
  overrides: Partial<Omit<AccessCodeDto, "challengeSession">> = {},
): AccessCodeWithSession {
  return {
    id: `code-of-${session.id}`,
    challengeId: "onboarding",
    hint: "K7MQ",
    issuedAt: "2027-02-28T09:00:00.000Z",
    issuedByName: "Mara L.",
    expiresAt: "2027-03-07T09:00:00.000Z",
    state: "used",
    usedAt: session.startedAt,
    ...overrides,
    challengeSession: session,
  };
}
