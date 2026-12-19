import { randomUUID } from "node:crypto";
import type { Challenge } from "./challenge";
import { ChallengeSession, type ChallengeSessionStartProps } from "./challenge-session";

/** When every Challenge Session the specs start begins. */
export const SESSION_START = new Date("2027-03-01T09:00:00.000Z");

/** The time the given number of minutes after `SESSION_START`. */
export function minutesAfterStart(count: number): Date {
  return new Date(SESSION_START.getTime() + count * 60_000);
}

/** A Challenge Session of the Challenge, started at `SESSION_START` by Mara, kept for 90 days. */
export function startSessionOf(
  challenge: Challenge,
  overrides: Partial<ChallengeSessionStartProps> = {},
): ChallengeSession {
  return ChallengeSession.start({
    challenge,
    participantName: "Mara",
    language: "de",
    consentText: "Mara agrees to the recording.",
    startedAt: SESSION_START,
    retentionDays: 90,
    // unique, as the stored hashes are
    cookieTokenHash: `hash-of-token-${randomUUID()}`,
    ...overrides,
  });
}
